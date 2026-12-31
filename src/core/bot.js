// สมองของบอท: รับ LINE event แล้วคืน array ของข้อความที่จะตอบ (ไม่ผูกกับ LINE API โดยตรง)
import { parseEntries, looksLikeEntry, extractDate } from './parser.js';
import { CATEGORIES, getCategory, guessCategory } from './categories.js';
import { guessAccount, guessProvider, accountTotals, PROVIDER_MAP, ASSET_KINDS } from './accounts.js';
import { todayStr, rangeFor, shiftCycle, timeStr, thaiDate } from './dates.js';
import { money } from './format.js';
import * as ops from './ops.js';
import { retryOnConflict } from './conflict.js';
import * as ui from './flex.js';

// ตัดเครื่องหมายคำพูดที่ครอบทั้งข้อความออก (เช่นพิมพ์ "แดชบอร์ด" ตามที่บอทแนะนำ)
const norm = (s) => s.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

const SUMMARY_WORDS = {
  today: ['สรุป', 'สรุปวันนี้', 'วันนี้', 'ยอดวันนี้', 'today'],
  yesterday: ['สรุปเมื่อวาน', 'เมื่อวาน'],
  week: ['สรุปสัปดาห์', 'สรุปสัปดาห์นี้', 'สัปดาห์นี้', 'อาทิตย์นี้', 'week'],
  month: ['สรุปเดือน', 'สรุปเดือนนี้', 'เดือนนี้', 'ยอดเดือนนี้', 'month', 'คงเหลือ', 'ยอดคงเหลือ'],
  lastmonth: ['สรุปเดือนที่แล้ว', 'เดือนที่แล้ว', 'เดือนก่อน'],
  year: ['สรุปปี', 'สรุปปีนี้', 'ปีนี้', 'สรุปทั้งปี', 'year'],
  lastweek: ['สรุปสัปดาห์ที่แล้ว', 'สัปดาห์ที่แล้ว', 'อาทิตย์ที่แล้ว', 'สรุปอาทิตย์ที่แล้ว'],
};

/**
 * deps:
 *   store: { get(userId) -> user|null, save(user) }
 *   ai?: { readSlip(img, today), parseText(text, today), readStatement(pdf, today) }  (ใช้ Claude ถ้ามี API key)
 *   getImage?: (event) -> { data: base64, bytes?: Uint8Array, mediaType }  (รูป/ไฟล์/เสียงจาก LINE)
 *   transcribe?: (event) -> string  แปลงข้อความเสียงเป็นตัวอักษร
 *   files?: { put(key, bytes, contentType), deletePrefix?(prefix) }  เก็บรูปสลิป/ใบเสร็จเป็นหลักฐาน
 *   store.delete?(id)  ใช้ตอนผู้ใช้สั่งลบบัญชี
 *   getMemberName?: (source) -> string  ชื่อสมาชิกในกลุ่ม
 *   getGroupName?: (groupId) -> string
 *   getProfile?: (userId) -> { name, pictureUrl }
 *   links: { dashboard(userId), export(userId), view?(name), edit?(txId) }  (view/edit = หน้าเฉพาะใน LIFF)
 *   moods?: {idle,calm,ok,dizzy,spin}  รูปนายหัวหมุนตามอารมณ์งบ
 *   iconUrl?: (key) -> string  รูปไอคอนธนาคาร/ประเภทบัญชี (PNG) สำหรับการ์ดในแชท
 *   logoUrl?: string
 *   now?: () => Date
 */
/** จดได้ทีละไม่เกินกี่รายการต่อข้อความ */
const MAX_ITEMS = 50;

export function createBot(deps) {
  const now = () => (deps.now ? deps.now() : new Date());

  // ผลจาก AI/LINE ที่จำไว้ เวลาบันทึกชนกับอีกคำขอแล้วต้องทำใหม่ จะได้ไม่เรียก AI ซ้ำ
  const memo = new Map();
  const objMemo = new WeakMap();
  const keep = (key, fn) => {
    if (!key) return fn();
    if (!memo.has(key)) {
      const p = Promise.resolve().then(fn);
      memo.set(key, p);
      p.catch(() => memo.delete(key));
      if (memo.size > 40) memo.delete(memo.keys().next().value);
    }
    return memo.get(key);
  };
  const keepFor = (obj, tag, fn) => {
    if (!obj || typeof obj !== 'object') return fn();
    let m = objMemo.get(obj);
    if (!m) objMemo.set(obj, (m = {}));
    if (!m[tag]) {
      m[tag] = Promise.resolve().then(fn);
      m[tag].catch(() => delete m[tag]);
    }
    return m[tag];
  };
  const msgKey = (tag, event) => (event?.message?.id ? `${tag}|${event.message.id}` : null);
  const io = {
    parseText: (text, d) => keep(`t|${d}|${text}`, () => deps.ai.parseText(text, d)),
    getImage: (event) => keep(msgKey('img', event), () => deps.getImage(event)),
    readSlip: (img, d) => keepFor(img, 'slip', () => deps.ai.readSlip(img, d)),
    readStatement: (pdf, d) => keepFor(pdf, 'stmt', () => deps.ai.readStatement(pdf, d)),
    transcribe: (event) => keep(msgKey('aud', event), () => deps.transcribe(event)),
  };

  /** โหลดสมุดบัญชี: id ของผู้ใช้ (U...) หรือของกลุ่ม (C.../R...) */
  async function loadUser(userId) {
    let user = await deps.store.get(userId);
    if (!user) {
      let profile = {};
      try {
        if (/^[CR]/.test(userId)) profile = { name: (await deps.getGroupName?.(userId)) || 'กลุ่มหมุนตังค์' };
        else profile = (await deps.getProfile?.(userId)) || {};
      } catch {
        /* ไม่มีโปรไฟล์ก็ไม่เป็นไร */
      }
      user = ops.newUser(userId, profile);
      if (/^[CR]/.test(userId)) user.isGroup = true;
    }
    return ops.normalizeUser(user);
  }

  function ctxFor(user) {
    return {
      logoUrl: deps.logoUrl,
      moods: deps.moods,
      iconUrl: deps.iconUrl,
      oaId: deps.oaId,
      accounts: ops.accountList(user, now()),
      cats: user.settings.customCats || [],
      hiddenCats: user.settings.hiddenCats || [],
      links: {
        dashboard: deps.links?.dashboard?.(user.id),
        export: deps.links?.export?.(user.id),
        view: deps.links?.view,
        edit: deps.links?.edit,
      },
    };
  }

  function recordedInfo(user) {
    const n = now();
    return {
      today: todayStr(n),
      todayExpense: ops.summaryFor(user, 'today', n).expense,
      budget: ops.budgetStatus(user, n),
      streak: ops.streak(user, n),
      catStatus: ops.catStatusMap(user, n),
      cycleStartDay: user.settings.cycleStartDay,
      accounts: ops.accountList(user, n),
      defaultWallet: user.settings.defaultWallet,
      tripNames: Object.fromEntries((user.trips || []).map((t) => [t.id, `${t.emoji} ${t.name}`])),
    };
  }

  /** การ์ด "เก่งมาก! จดมา N วัน" ส่งวันละครั้งเมื่อจดต่อเนื่องตั้งแต่ 2 วัน */
  function streakCard(user, ctx) {
    const n = ops.streak(user, now());
    const today = todayStr(now());
    if (n < 2 || user.settings.lastStreakCard === today) return [];
    user.settings.lastStreakCard = today;
    return [ui.streakMessage(n, ops.tierFor(n), ctx)];
  }

  function afterRecord(user, txs, ctx) {
    const out = [ui.recordedMessage(txs, recordedInfo(user), ctx)];
    const alerts = ops.budgetAlerts(user, now());
    if (alerts.length) out.push(ui.alertMessage(alerts));
    out.push(...backdatedNote(user, txs));
    out.push(...streakCard(user, ctx));
    return out;
  }

  /** จดย้อนหลังก่อนวันตั้งยอด → นับเข้ายอดให้แล้ว บอกไว้เผื่อยอดที่ตั้งรวมไปแล้ว (กดไม่นับได้) */
  function backdatedNote(user, txs) {
    const old = txs.filter((t) => ops.beforeSnapshot(user, t));
    if (!old.length) return [];
    const acc = user.accounts.find((a) => a.id === old[0].wallet);
    return [
      ui.textMsg(
        `📌 จดย้อนหลังแล้ว นับเข้ายอด "${acc.name}" ให้ด้วย\nถ้ายอดที่ตั้งไว้เมื่อ ${thaiDate(acc.since)} รวมเงินก้อนนี้ไปแล้ว แตะ "ไม่นับในยอด" กันนับซ้ำ`,
        ui.quickReplies([
          { label: '🚫 ไม่นับในยอด', data: `action=countout&ids=${old.map((t) => t.id).join(',')}`, displayText: 'ไม่ต้องนับในยอดคงเหลือ (ยอดที่ตั้งรวมแล้ว)' },
          { label: '👌 ถูกแล้ว', text: 'บัญชี' },
        ])
      ),
    ];
  }

  // ---------------- กระเป๋าเงิน: บัญชี / บัตร / โอน ----------------
  const ACCOUNT_WORDS = ['บัญชี', 'บัญชีของฉัน', 'บัญชีทั้งหมด', 'กระเป๋า', 'กระเป๋าเงิน', 'ยอดเงิน', 'เงินในบัญชี', 'ยอดในบัญชี', 'บัตร', 'บัตรเครดิต', 'วงเงิน', 'หนี้', 'หนี้สิน', 'ค้างรับ', 'ความมั่งคั่ง', 'ความมั่งคั่งสุทธิ', 'wallet', 'accounts'];
  const HEALTH_WORDS = ['สุขภาพการเงิน', 'คะแนนการเงิน', 'เช็คสุขภาพการเงิน', 'คะแนนสุขภาพการเงิน', 'health'];
  const AMT = '([\\d,]+(?:\\.\\d+)?)\\s*(k(?![a-z+])|พัน)?'; // k = พัน แต่ไม่ใช่ K ของชื่อ เช่น "K+ PLUS" "KTC"
  const num = (v, k) => Number(String(v).replace(/,/g, '')) * (k ? 1000 : 1);

  /** ตอบ "หนี้บัตรทั้งหมดเท่าไหร่ / เดือนนี้ต้องจ่ายเท่าไหร่" รวมทุกใบ (+หนี้ผ่อน/กู้อื่นถ้าถามหนี้ทั้งหมด) */
  function debtOverview(user, { withLoans = false } = {}) {
    const list = ops.accountList(user, now());
    const cards = list.filter((a) => a.type === 'card' && !a.archived);
    // ผ่อนผ่านบัตรนับรวมในบัตรแล้ว ไม่นับซ้ำ
    const loans = withLoans ? list.filter((a) => a.type === 'loan' && !a.archived && !a.viaCard && a.used > 0) : [];
    if (!cards.length && !loans.length) {
      return ui.textMsg('ยังไม่มีบัตรเครดิตหรือหนี้ที่บันทึกไว้\nเพิ่มบัตรได้ด้วย "เพิ่มบัตร KTC วงเงิน 50000"');
    }
    const today = todayStr(now());
    const d = (x) => thaiDate(x, { year: false });
    const sum = (arr, f) => Math.round(arr.reduce((v, x) => v + (f(x) || 0), 0) * 100) / 100;
    const L = [];
    if (cards.length) {
      const owed = sum(cards, (c) => c.totalUsed ?? c.used);
      const bill = sum(cards, (c) => c.payNow);
      L.push(`💳 หนี้บัตรเครดิตทั้งหมด ${money(owed)} (${cards.length} ใบ)`);
      L.push(`🧾 บิลรอบนี้ที่ต้องจ่าย ${money(bill)}`);
      L.push('');
      for (const c of [...cards].sort((a, b) => (a.cycle?.due || '9') < (b.cycle?.due || '9') ? -1 : 1)) {
        const owe = c.totalUsed ?? c.used;
        if (!(owe > 0) && !(c.payNow > 0)) {
          L.push(`• ${c.name}: ไม่มียอดค้าง ✅`);
          continue;
        }
        let due = '';
        if (c.cycle?.due) {
          const left = Math.round((new Date(c.cycle.due) - new Date(today)) / 86400000);
          due = ` ภายใน ${d(c.cycle.due)}${left >= 0 ? ` (อีก ${left} วัน)` : ' ⚠️ เลยกำหนด'}`;
        }
        L.push(`• ${c.name}: จ่ายบิลนี้ ${money(c.payNow)}${due}`);
        const extra = [];
        if (c.instDue > 0) extra.push(`รวมค่างวดผ่อน ${money(c.instDue)}`);
        if (c.unbilled > 0) extra.push(`รูดหลังตัดรอบ ${money(c.unbilled)} ไปบิลหน้า`);
        extra.push(`ค้างทั้งหมด ${money(owe)}`);
        L.push(`   ${extra.join(' · ')}`);
        if (!c.cycle) L.push(`   ยังไม่ได้ตั้งวันตัดรอบ: "ตั้งบัตร ${c.name} ตัดรอบ 25 จ่าย 10"`);
      }
    }
    if (loans.length) {
      if (L.length) L.push('');
      L.push(`🏦 หนี้ผ่อน/กู้อื่น ${money(sum(loans, (l) => l.used))} · งวดเดือนนี้ ${money(sum(loans, (l) => l.dueThisBill))}`);
      for (const l of loans) L.push(`• ${l.name}: ค้าง ${money(l.used)}${l.dueThisBill > 0 ? ` · งวดนี้ ${money(l.dueThisBill)}` : ''}`);
      if (cards.length) {
        L.push('');
        L.push(`รวมต้องจ่ายเดือนนี้ ${money(sum(cards, (c) => c.payNow) + sum(loans, (l) => l.dueThisBill))}`);
      }
    }
    L.push('', 'ยอดคิดจากรายการที่จดในหมุนตังค์ ถ้าไม่ตรงกับแอปธนาคาร ตั้งยอดได้ เช่น "ยอด KTC 12000"');
    const qr = cards.filter((c) => c.payNow > 0).slice(0, 4).flatMap((c) => [{ label: `💳 จ่ายบัตร ${c.name}`.slice(0, 20), text: `จ่ายบัตร ${c.name}` }]);
    return ui.textMsg(L.join('\n'), ui.quickReplies([...qr, { label: '📋 สรุปบัตร', text: 'สรุปบัตร' }]));
  }

  /** ข้อความสรุปบัตร 1 ใบ: ยอดค้าง บิลที่ต้องจ่าย รอบนี้/บิลล่าสุดรูดไปเท่าไร หมวดไหน รายการล่าสุด */
  function cardSummary(user, c) {
    const today = todayStr(now());
    const d = (s) => thaiDate(s, { year: false });
    const dayBefore = (s) => todayStr(new Date(new Date(`${s}T12:00:00+07:00`).getTime() - 86400000));
    const monthBefore = (s) => {
      const [y, m, dd] = s.split('-').map(Number);
      const last = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
      return `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}-${String(Math.min(dd, last)).padStart(2, '0')}`;
    };
    const period = (from, to) => {
      const txs = user.txs.filter((x) => x.wallet === c.id && x.type === 'expense' && x.date >= from && x.date <= to).sort((p, q) => (p.date < q.date ? 1 : -1));
      return { from, to, txs, spent: Math.round(txs.reduce((v, x) => v + x.amount, 0) * 100) / 100 };
    };
    const detail = (p, title) => {
      const L = ['', `${title} ${d(p.from)} – ${d(p.to)}`, `รูดไป ${money(p.spent)} · ${p.txs.length} รายการ`];
      if (!p.txs.length) return L;
      const byCat = {};
      for (const x of p.txs) byCat[x.categoryId] = (byCat[x.categoryId] || 0) + x.amount;
      for (const [id, v] of Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 5)) {
        const cat = getCategory(id, user);
        L.push(`${cat.emoji} ${cat.name} ${money(v)} (${Math.round((v / p.spent) * 100)}%)`);
      }
      L.push('ล่าสุด:');
      for (const x of p.txs.slice(0, 5)) L.push(`• ${d(x.date)} ${String(x.note).slice(0, 28)} ${money(x.amount)}`);
      if (p.txs.length > 5) L.push(`…และอีก ${p.txs.length - 5} รายการ`);
      return L;
    };
    const L = [`💳 ${c.name}`];
    L.push(`ยอดค้างทั้งหมด ${money(c.totalUsed ?? c.used)}${c.limit ? ` · วงเงินเหลือ ${money(c.available)} (ใช้ไป ${Math.round((c.pctUsed || 0) * 100)}%)` : ''}`);
    if (c.cycle) {
      if (c.cycle.due) {
        const left = Math.round((new Date(c.cycle.due) - new Date(today)) / 86400000);
        L.push(`🧾 บิลที่ต้องจ่าย ${money(c.payNow)} ภายใน ${d(c.cycle.due)}${left >= 0 ? ` (อีก ${left} วัน)` : ''}`);
      }
      const cur = period(c.cycle.from, c.cycle.to);
      const prev = period(monthBefore(c.cycle.from), dayBefore(c.cycle.from));
      L.push(...detail(cur, 'รอบนี้ (บิลหน้า)'));
      if (prev.txs.length) L.push(...detail(prev, 'บิลล่าสุด'));
    } else {
      L.push(...detail(period(today.slice(0, 8) + '01', today), 'เดือนนี้'));
      L.push('', `💡 ตั้งวันตัดรอบให้สรุปตามบิลจริง: "ตั้งบัตร ${c.name} ตัดรอบ 25 จ่าย 10"`);
    }
    return L.join('\n');
  }

  function accountsReply(user, ctx, note) {
    const list = ops.accountList(user, now());
    const out = [ui.accountsMessage(list, accountTotals(list), { ...ctx, accounts: list })];
    return note ? [ui.textMsg(note), ...out] : out;
  }

  /** คำสั่งเกี่ยวกับบัญชี คืน null ถ้าไม่ใช่ (ให้ไปจดรายการตามปกติ) */
  function handleAccounts(user, raw, t, ctx) {
    // ถามยอดหนี้: "หนี้บัตรตอนนี้กี่บาท" "เดือนนี้ต้องจ่ายบัตรเท่าไหร่" "ยอดหนี้ทั้งหมด"
    // (ต้องมาก่อนคำสั่ง "จ่ายบัตร" ไม่งั้น "จ่ายบัตรเท่าไหร่" จะกลายเป็นจ่ายเต็มยอด)
    {
      const asks = /เท่าไหร่|เท่าไร|เท่าไหร|เท่าใด|กี่บาท|กี่ตัง|\?|ไหม|มั้ย|อะไรบ้าง/.test(t);
      const cardWord = /บัตร|credit|card/.test(t);
      // "บิล/ต้องจ่าย" นับเป็นถามหนี้เมื่อพูดถึงบัตร หรือถามรวมๆ ("เดือนนี้ต้องจ่ายเท่าไหร่") ไม่ใช่ "บิลค่าไฟเท่าไหร่"
      const debtWord = /หนี้|ค้างจ่าย|ค้างชำระ|ยอดค้าง|ค้างบัตร|บัตรค้าง/.test(t) || (cardWord && /ค้าง|ต้องจ่าย|ต้องชำระ|บิล/.test(t)) || /^(?:เดือนนี้|รอบนี้)?\s*(?:ฉัน|ผม|เรา)?\s*ต้อง(?:จ่าย|ชำระ)(?:หนี้)?(?:ทั้งหมด|รวม)?\s*(?:เท่าไหร่|เท่าไร|เท่าไหร|กี่บาท)/.test(t);
      const plain = /^(?:ยอด)?(?:หนี้|ค้าง)(?:สิน)?(?:บัตร(?:เครดิต)?)?(?:ทั้งหมด|รวม|ตอนนี้|ของฉัน|ของผม)*$/.test(t) || /^(?:ยอด)?(?:หนี้|ค้าง)บัตร/.test(t);
      if (!/\d{2,}/.test(t) && ((asks && (debtWord || (cardWord && /ยอด|จ่าย|ชำระ/.test(t)))) || plain)) {
        const cards = ops.accountList(user, now()).filter((a) => a.type === 'card' && !a.archived);
        const named = cards.length ? guessAccount(t, cards, { strict: true }) : null;
        if (named) return [ui.textMsg(cardSummary(user, cards.find((c) => c.id === named.id)))];
        return [debtOverview(user, { withLoans: !cardWord })];
      }
    }
    // สรุปบัตร: "สรุปบัตร" (ทุกใบ) / "ยอดบัตร PLATINUM" / "บัตร PLATINUM" / พิมพ์แค่ชื่อบัตร
    {
      const cards = ops.accountList(user, now()).filter((a) => a.type === 'card' && !a.archived);
      const cm = t.match(/^(?:สรุป|ยอด|บิล|เช็ค|เช็ก|ดู)\s*(?:บัตร(?:เครดิต)?)?\s*(.*)$|^บัตร(?:เครดิต)?\s+(.+)$/);
      const all = /^(?:สรุป|ยอด|บิล|เช็ค|เช็ก|ดู)\s*บัตร(?:เครดิต)?(?:ทั้งหมด)?$/.test(t);
      const q = cm ? (cm[1] ?? cm[2] ?? '').trim() : t;
      const hit = q && !/\d{3,}/.test(q) ? guessAccount(q, cards, { strict: true }) : null;
      const exact = hit && !q.replace(new RegExp(hit.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').trim();
      if (all || (hit && (cm || exact) && (cm ? exact || cm[2] : true))) {
        const pick = all ? cards : cards.filter((c) => c.id === hit.id);
        if (!pick.length) return [ui.textMsg('ยังไม่มีบัตรเครดิต เพิ่มก่อนด้วย "เพิ่มบัตร KTC วงเงิน 50000"')];
        return [ui.textMsg(pick.slice(0, 6).map((c) => cardSummary(user, c)).join('\n\n━━━━━━━━━━\n\n').slice(0, 4900), ui.quickReplies(pick.slice(0, 3).map((c) => ({ label: `💳 จ่ายบัตร ${c.name}`.slice(0, 20), text: `จ่ายบัตร ${c.name}` }))))];
      }
    }
    if (ACCOUNT_WORDS.includes(t)) return accountsReply(user, ctx);
    if (HEALTH_WORDS.includes(t)) return [ui.healthMessage(ops.insightsFor(user, now()), ctx)];
    const find = (s, o) => (s ? guessAccount(s, user.accounts, { strict: true, ...o }) : null);
    const accName = (id) => ops.accountName(user, id);
    // วันที่ในข้อความ (เช่น "เมื่อวันที่ 21/11/2569" บรรทัดแรก) ใช้เป็นวันที่ของการโอน/จ่าย และตัดออกก่อนอ่านตัวเลข
    // ไม่งั้นเลข 21 ของวันที่จะถูกอ่านเป็นจำนวนเงิน
    // "งวด 6/10" = งวดที่ 6 จาก 10 ไม่ใช่วันที่ 6 ต.ค.
    const dated = /งวด(?:ที่)?\s*\d+\s*\/\s*\d+/.test(raw) ? { date: null, rest: raw } : extractDate(raw.trim().replace(/\s+/g, ' '), now());
    const xDate = dated.date || undefined;
    const line = (dated.date ? dated.rest.replace(/(?:เมื่อ)?\s*วันที่|เมื่อ(?=\s)/g, ' ') : raw).trim().replace(/\s+/g, ' ');

    // เพิ่มบัญชี / เพิ่มบัตร / เพิ่มวอลเล็ท
    let m = line.match(/^เพิ่ม\s*(บัญชี|บัตรเครดิต|บัตร|วอลเล็ท|วอลเลท|wallet|e-?wallet|อีวอลเล็ท|กระเป๋า|หนี้สิน|หนี้|ค้างรับ|ลูกหนี้)\s*(.*)$/i);
    if (m) {
      const kind = /บัตร/.test(m[1]) ? 'card' : /บัญชี/.test(m[1]) ? 'bank' : /กระเป๋า/.test(m[1]) ? null : /^หนี้/.test(m[1]) ? 'loan' : /ค้างรับ|ลูกหนี้/.test(m[1]) ? 'receivable' : 'ewallet';
      let rest = m[2];
      const pay = rest.match(new RegExp(`(?:ผ่อน|งวดละ|ค่างวด)\\s*${AMT}`, 'i'));
      const rate = rest.match(/ดอก(?:เบี้ย)?\s*([\d.]+)\s*%?/);
      rest = rest.replace(pay?.[0] || '\u0000', ' ').replace(rate?.[0] || '\u0000', ' ');
      const lim = rest.match(new RegExp(`วงเงิน\\s*${AMT}`, 'i'));
      const used = rest.match(new RegExp(`(?:ใช้ไป|ค้าง(?:จ่าย)?|ยอดค้าง)\\s*${AMT}`, 'i'));
      rest = rest.replace(lim?.[0] || '\u0000', ' ').replace(used?.[0] || '\u0000', ' ');
      const bal = rest.match(new RegExp(`(?:ยอด|มี|เหลือ)?\\s*${AMT}\\s*(?:บาท)?\\s*$`, 'i'));
      if (bal) rest = rest.slice(0, bal.index);
      const name = rest.trim();
      const prov = guessProvider(name, kind);
      const type = kind || (prov && PROVIDER_MAP[prov].types[0]) || 'bank';
      if (!name) return [ui.addAccountHelp(type, ctx)];
      if (['loan', 'receivable'].includes(type) && user.accounts.some((x) => !x.archived && x.type === type && x.name === name)) {
        return [ui.textMsg(`มี "${name}" อยู่แล้ว ถ้าจะแก้ยอดพิมพ์ "ยอด ${name} <ยอดใหม่>"`)];
      }
      const a = ops.addAccount(user, {
        type: kind === 'bank' && prov && PROVIDER_MAP[prov].types[0] === 'ewallet' ? 'ewallet' : type,
        name,
        limit: lim ? num(lim[1], lim[2]) : undefined,
        balance: type === 'card' ? (used ? num(used[1], used[2]) : 0) : bal ? num(bal[1], bal[2]) : used ? num(used[1], used[2]) : 0,
        ...(type === 'loan' ? { monthlyPayment: pay ? num(pay[1], pay[2]) : 0, rate: rate ? Number(rate[1]) : 0 } : {}),
      }, now());
      const w = ops.accountList(user, now()).find((x) => x.id === a.id);
      const tip =
        w.type === 'loan'
          ? `จ่ายงวดพิมพ์ "จ่ายหนี้ ${w.name}${w.monthlyPayment ? '' : ' 3000'}"`
          : w.type === 'receivable'
            ? `ได้คืนพิมพ์ "รับคืน ${w.name} <ยอด>"`
            : `จดรายการแล้วใส่ชื่อ "${w.name}" ต่อท้าย เช่น "ข้าว 50 ${w.name}" จะตัดจากบัญชีนี้ให้`;
      return accountsReply(user, ctx, `✅ เพิ่ม ${w.emoji} ${w.name} แล้ว\n${ui.balanceText(w)}\n${tip}`);
    }

    // ตั้งยอด: "ยอด กสิกร 12000"
    m = line.match(new RegExp(`^(?:ตั้งยอด|ยอด|ยอดเงิน|ยอดคงเหลือ)\\s*(.+?)\\s+(-?)${AMT}\\s*(?:บาท)?$`, 'i'));
    if (m) {
      const hit = find(m[1]);
      if (hit) {
        ops.setBalance(user, hit.id, num(m[3], m[4]) * (m[2] ? -1 : 1), now());
        const w = ops.accountList(user, now()).find((x) => x.id === hit.id);
        return accountsReply(user, ctx, `✅ ตั้งยอด ${w.emoji} ${w.name} แล้ว\n${ui.balanceText(w)}`);
      }
      return [ui.textMsg(`ไม่เจอบัญชี "${m[1]}" 🤔 พิมพ์ "บัญชี" เพื่อดูชื่อบัญชีทั้งหมด หรือ "เพิ่มบัญชี ${m[1]} ${m[3]}" เพื่อสร้างใหม่`)];
    }

    // จ่ายบัตร: "จ่ายบัตร ktc 3000 จาก กสิกร" (ไม่ใส่ยอด = จ่ายเต็ม)
    m = line.match(new RegExp(`^(?:จ่ายบัตร(?:เครดิต)?|ชำระบัตร(?:เครดิต)?|โปะบัตร)\\s*(.*?)\\s*(?:${AMT})?\\s*(?:บาท)?\\s*(?:จาก\\s*(.+))?$`, 'i'));
    if (m) {
      const cards = user.accounts.filter((a) => a.type === 'card' && !a.archived);
      const card = (m[1] && cards.find((a) => a.id === find(m[1])?.id)) || (cards.length === 1 ? cards[0] : null);
      if (!card) return [ui.textMsg(cards.length ? `จ่ายบัตรใบไหน? เช่น "จ่ายบัตร ${cards[0].name} 3000"` : 'ยังไม่มีบัตรเครดิต เพิ่มก่อนด้วย "เพิ่มบัตร KTC วงเงิน 20000"')];
      // จ่ายบัตรมักจ่ายจากบัญชีธนาคาร: ใช้บัญชีเริ่มต้นถ้าเป็นธนาคาร ไม่งั้นบัญชีธนาคารแรก
      const def = user.accounts.find((a) => a.id === user.settings.defaultWallet && a.type === 'bank' && !a.archived);
      const from = find(m[4])?.id || def?.id || user.accounts.find((a) => a.type === 'bank' && !a.archived)?.id;
      if (!from || from === card.id) return [ui.textMsg('จ่ายจากบัญชีไหน? เช่น "จ่ายบัตร 3000 จาก กสิกร"')];
      const cur = ops.accountList(user, now()).find((x) => x.id === card.id);
      // ไม่ใส่ยอด = จ่ายเต็มบิล (ยอดรูด + ค่างวดผ่อนรอบนี้)
      const amount = m[2] ? num(m[2], m[3]) : cur.known ? cur.payNow : 0;
      if (!(amount > 0)) return [ui.textMsg(`ใส่ยอดที่จ่ายด้วยนะ เช่น "จ่ายบัตร ${card.name} 3000"`)];
      ops.addTransfer(user, { from, to: card.id, amount, date: xDate }, now());
      const after = ops.accountList(user, now()).find((x) => x.id === card.id);
      const paidInst = Math.round((cur.instOwed - after.instOwed) * 100) / 100;
      const inst = paidInst > 0 ? `\nรวมค่างวดผ่อน ${money(paidInst)} (${cur.installments.map((i) => i.name).join(', ')})` : '';
      return accountsReply(user, ctx, `💳 จ่ายบัตร ${accName(card.id)} ${money(amount)} จาก ${accName(from)} แล้ว${inst}\n${ui.balanceText(after)}\n(ไม่นับเป็นรายจ่ายซ้ำ เพราะตอนรูดจดไปแล้ว)`);
    }

    // กดเงินสด: "กดเงิน 2000 กสิกร"
    m = line.match(new RegExp(`^(?:กดเงิน(?:สด)?|ถอนเงิน(?:สด)?|กด\\s*atm|atm)\\s*(.*?)\\s*${AMT}\\s*(?:บาท)?\\s*(.*)$`, 'i'));
    if (m) {
      const cash = user.accounts.find((a) => a.type === 'cash' && !a.archived);
      const from = find(`${m[1]} ${m[4]}`)?.id || user.accounts.find((a) => a.type === 'bank' && !a.archived)?.id;
      if (cash && from && from !== cash.id) {
        const amount = num(m[2], m[3]);
        ops.addTransfer(user, { from, to: cash.id, amount, note: 'กดเงินสด', date: xDate }, now());
        return accountsReply(user, ctx, `🏧 กดเงินสด ${money(amount)} จาก ${accName(from)} แล้ว`);
      }
    }

    // โอนระหว่างบัญชี: "โอน 500 กสิกร ไป ทรู", "โอนจาก scb ไป กสิกร 2000", "เติมทรู 500"
    m =
      line.match(new RegExp(`^(?:โอน(?:เงิน)?|ย้ายเงิน|เติมเงิน|เติม)\\s*${AMT}\\s*(?:บาท)?\\s*(?:จาก\\s*)?(.+?)\\s*(?:ไป|เข้า|→|->)\\s*(.+)$`, 'i'))?.slice(1, 5) ||
      (() => {
        const x = line.match(new RegExp(`^(?:โอน(?:เงิน)?|ย้ายเงิน|เติมเงิน|เติม)\\s*(?:จาก\\s*)?(.+?)\\s*(?:ไป|เข้า|→|->)\\s*(.+?)\\s+${AMT}\\s*(?:บาท)?$`, 'i'));
        return x ? [x[3], x[4], x[1], x[2]] : null;
      })();
    if (m) {
      const from = find(m[2]);
      const to = find(m[3]);
      if (from && to && from.id !== to.id) {
        const amount = num(m[0], m[1]);
        ops.addTransfer(user, { from: from.id, to: to.id, amount, date: xDate }, now());
        return accountsReply(user, ctx, `🔁 โอน ${money(amount)} จาก ${accName(from.id)} ไป ${accName(to.id)} แล้ว\n(ย้ายเงินระหว่างบัญชี ไม่นับเป็นรายรับรายจ่าย)`);
      }
    }
    // เติม e-Wallet: "เติมทรู 500" / "เติม truemoney 500 จาก กสิกร"
    m = line.match(new RegExp(`^เติม(?:เงิน)?\\s*(.+?)\\s*${AMT}\\s*(?:บาท)?(?:\\s*จาก\\s*(.+))?$`, 'i'));
    if (m) {
      const to = find(m[1]);
      if (to && to.id) {
        const toAcc = user.accounts.find((a) => a.id === to.id);
        if (toAcc.type === 'ewallet') {
          const def = user.accounts.find((a) => a.id === user.settings.defaultWallet && ['bank', 'ewallet'].includes(a.type) && a.id !== to.id);
          const from = find(m[4])?.id || def?.id || user.accounts.find((a) => a.type === 'bank' && !a.archived)?.id;
          if (from && from !== to.id) {
            const amount = num(m[2], m[3]);
            ops.addTransfer(user, { from, to: to.id, amount, date: xDate }, now());
            return accountsReply(user, ctx, `📱 เติม ${accName(to.id)} ${money(amount)} จาก ${accName(from)} แล้ว`);
          }
        }
      }
    }
    // โอน/เติมแบบพิมพ์อิสระ: "โอนเข้า TrueMoney 200", "กสิกร โอน ทรูมันนี่ 200", "เติมเงิน truemoney 200 กสิกร"
    // ต้องมีคำว่าโอน/เติม + ชื่อบัญชีของเราอย่างน้อย 1 บัญชี (ไม่งั้นเป็นรายจ่าย เช่น "โอนค่าห้อง 4500")
    if (/(โอน|เติม|ย้ายเงิน)/.test(line)) {
      const am = line.match(new RegExp(`(?<![\\d.])${AMT}\\s*(?:บาท)?`, 'i'));
      if (am) {
        const amount = num(am[1], am[2]);
        const rest = line.replace(am[0], ' ');
        const verbFill = /เติม/.test(rest);
        // แบ่งเป็นช่วงตามคำบอกทิศทาง แล้วหาชื่อบัญชีในแต่ละช่วง
        const parts = rest.split(/(โอนเงิน|โอน|เติมเงิน|เติม|ย้ายเงิน|จาก|ไปยัง|ไป|เข้า|ให้|→|->)/).map((x) => x.trim()).filter(Boolean);
        const hits = [];
        let role = null;
        for (const part of parts) {
          if (part === 'จาก') role = 'from';
          else if (['ไป', 'ไปยัง', 'เข้า', 'ให้', '→', '->'].includes(part)) role = 'to';
          else if (!/^(โอนเงิน|โอน|เติมเงิน|เติม|ย้ายเงิน)$/.test(part)) {
            let seg = part;
            for (let i = 0; i < 2; i++) {
              const hit = find(seg);
              if (!hit || hits.some((h) => h.id === hit.id)) break;
              hits.push({ id: hit.id, role });
              role = null;
              seg = hit.word ? seg.replace(hit.word, ' ') : '';
            }
          }
        }
        if (hits.length) {
          let from = hits.find((h) => h.role === 'from')?.id;
          let to = hits.find((h) => h.role === 'to')?.id;
          const free = hits.filter((h) => !h.role).map((h) => h.id);
          // ไม่มีคำบอกทิศทาง: "เติม X (จาก) Y" = เข้า X · "A โอน B" = จาก A ไป B
          if (verbFill) {
            if (!to) to = free.shift();
            if (!from) from = free.shift();
          } else if (free.length >= 2 && !from && !to) [from, to] = free;
          else if (!to && from) to = free.shift();
          else if (!from && to) from = free.shift();
          else if (!from && !to && /โอนเข้า|เข้า/.test(line)) to = free.shift();
          // ไม่ได้บอกต้นทาง → บัญชีธนาคารหลัก
          if (to && !from) {
            const def = user.accounts.find((a) => a.id === user.settings.defaultWallet && ['bank', 'ewallet'].includes(a.type) && a.id !== to);
            from = def?.id || user.accounts.find((a) => a.type === 'bank' && !a.archived && a.id !== to)?.id;
          }
          if (from && to && from !== to && amount > 0) {
            ops.addTransfer(user, { from, to, amount, date: xDate }, now());
            return accountsReply(user, ctx, `🔁 โอน ${money(amount)} จาก ${accName(from)} ไป ${accName(to)} แล้ว\n(ย้ายเงินระหว่างบัญชี ไม่นับเป็นรายรับรายจ่าย)`);
          }
        }
      }
    }
    // ตั้งค่าบัตร: "ตั้งบัตร express ตัดรอบ 18 จ่าย 1 งบ 5000 วงเงิน 40000"
    m = line.match(/^ตั้งบัตร\s*(.+?)\s+((?:(?:ตัดรอบ(?:วันที่)?|จ่าย(?:วันที่)?|ชำระ(?:วันที่)?|งบ(?:รูด)?|วงเงิน)\s*[\d,.]+\s*)+)$/);
    if (m) {
      const hit = find(m[1], { types: ['card'] });
      if (!hit) return [ui.textMsg(`ไม่เจอบัตร "${m[1]}" พิมพ์ "บัตร" เพื่อดูชื่อบัตรทั้งหมด`)];
      const get = (re) => (m[2].match(re) ? Number(m[2].match(re)[1].replace(/,/g, '')) : undefined);
      const patch = { statementDay: get(/ตัดรอบ(?:วันที่)?\s*([\d]+)/), dueDay: get(/(?:จ่าย|ชำระ)(?:วันที่)?\s*([\d]+)/), cycleBudget: get(/งบ(?:รูด)?\s*([\d,.]+)/), limit: get(/วงเงิน\s*([\d,.]+)/) };
      ops.updateAccount(user, hit.id, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)), now());
      const w = ops.accountList(user, now()).find((x) => x.id === hit.id);
      return accountsReply(user, ctx, `✅ ตั้งค่าบัตร ${w.name} แล้ว${w.cycle ? `\nรอบบัตร ${w.cycle.from} ถึง ${w.cycle.to}${w.cycle.due ? ` · จ่ายบิลภายใน ${w.cycle.due}` : ''}` : ''}${w.perDay != null ? `\nงบรูดรอบนี้เหลือ ${money(w.budgetLeft)} · วันละ ~${money(w.perDay)}` : ''}`);
    }

    // ผ่อนสินค้าผ่านบัตร: "เพิ่มผ่อน iPhone 15 580.56 งวด 12/36 บัตร express" / "เพิ่มผ่อน ทีวี 1000 10 เดือน บัตร ktc"
    m = line.match(new RegExp(`^เพิ่มผ่อน(?:สินค้า)?\\s*(.+?)\\s+${AMT}\\s*(?:บาท)?(?:\\s*(?:ต่อเดือน|/เดือน))?\\s*(?:งวด(?:ที่)?\\s*(\\d+)\\s*/\\s*(\\d+)|(\\d+)\\s*(?:งวด|เดือน))(?:\\s*(?:บัตร|ผ่าน(?:บัตร)?)\\s*(.+?))?(\\s*จ่ายแล้ว)?$`, 'i'));
    if (m) {
      const cards = user.accounts.filter((a) => a.type === 'card' && !a.archived);
      const hit = m[7] && find(m[7], { types: ['card'] });
      const card = (hit && cards.find((c) => c.id === hit.id)) || (!m[7] && cards.length === 1 ? cards[0] : null);
      if (!card && m[7]) return [ui.textMsg(`ไม่เจอบัตร "${m[7]}" พิมพ์ "บัตร" เพื่อดูชื่อบัตรทั้งหมด`)];
      const monthly = num(m[2], m[3]);
      const total = Number(m[5] || m[6]);
      // บิลขึ้น "12/36" = งวดที่ 12 อยู่ในบิลที่ยังไม่จ่าย → จ่ายไปแล้ว 11 (ใส่ "จ่ายแล้ว" ถ้าจ่ายบิลนั้นแล้ว)
      const paid = m[4] ? Number(m[4]) - (m[8] ? 0 : 1) : 0;
      const a = ops.addAccount(user, { type: 'loan', name: m[1].trim(), monthlyPayment: monthly, installments: total, paidInstallments: paid, viaCard: card?.id || null }, now());
      const w = ops.accountList(user, now()).find((x) => x.id === a.id);
      return accountsReply(
        user,
        ctx,
        `📱 เพิ่มผ่อน ${w.name} แล้ว\nงวดละ ${money(monthly)} · จ่ายแล้ว ${w.paidInstallments}/${total} งวด · คงเหลือ ${money(w.used)}${card ? `\nผ่อนผ่านบัตร ${card.name}: กันวงเงินบัตรไว้ให้ และตอนพิมพ์ "จ่ายบัตร ${card.name}" จะตัดค่างวดให้เอง` : ''}`
      );
    }

    // หนี้สิน / ค้างรับ
    // บัญชีที่เงินเข้า/ออก: ที่พิมพ์มา > บัญชีเริ่มต้น (preferBank = จ่ายหนี้มักจ่ายจากธนาคาร)
    const spendFrom = (text, preferBank = false) => {
      const hit = find(text, { types: ['cash', 'bank', 'ewallet'] });
      if (hit) return hit.id;
      const live = user.accounts.filter((a) => !a.archived);
      const def = live.find((a) => a.id === user.settings.defaultWallet && (preferBank ? ['bank', 'ewallet'] : ['cash', 'bank', 'ewallet']).includes(a.type));
      return def?.id || live.find((a) => a.type === 'bank')?.id || live.find((a) => a.type === 'cash')?.id;
    };
    const namedOf = (type, name) => find(name, { types: [type] }) || (user.accounts.find((a) => !a.archived && a.type === type && a.name === name.trim()) ? { id: user.accounts.find((a) => !a.archived && a.type === type && a.name === name.trim()).id } : null);
    // ยืมเงิน: "ยืม แม่ 5000 เข้า กสิกร" → หนี้ "แม่" เพิ่ม, เงินเข้าบัญชี
    m = line.match(new RegExp(`^ยืม(?:เงิน)?\\s*(.+?)\\s*${AMT}\\s*(?:บาท)?(?:\\s*(?:เข้า|ใส่)\\s*(.+))?$`, 'i'));
    if (m) {
      const name = m[1].replace(/^จาก\s*/, '').trim();
      const amount = num(m[2], m[3]);
      const to = spendFrom(m[4]);
      let loan = namedOf('loan', name);
      if (!loan) loan = ops.addAccount(user, { type: 'loan', name, balance: 0, principal: amount }, now());
      ops.addTransfer(user, { from: loan.id, to, amount, date: xDate }, now());
      return accountsReply(user, ctx, `🧾 ยืม ${accName(loan.id)} ${money(amount)} เข้า ${accName(to)} แล้ว\nคืนเมื่อไรพิมพ์ "จ่ายหนี้ ${accName(loan.id)} ${amount}"`);
    }
    // จ่ายหนี้: "จ่ายหนี้ ผ่อนรถ 6500 จาก กสิกร" (ไม่ใส่ยอด = ค่างวด)
    m = line.match(new RegExp(`^(?:จ่ายหนี้|ชำระหนี้|คืนเงิน|คืนหนี้|ผ่อน|จ่ายงวด)\\s*(.+?)\\s*(?:${AMT})?\\s*(?:บาท)?(?:\\s*จาก\\s*(.+))?$`, 'i'));
    if (m) {
      // ชื่อหนี้อาจขึ้นต้นด้วยคำสั่งเอง เช่น หนี้ชื่อ "ผ่อนบ้าน" + พิมพ์ "ผ่อนบ้าน 8000"
      const loan = namedOf('loan', m[1]) || find(line.replace(/จาก.*$/, ''), { types: ['loan'] });
      if (loan) {
        const acc = user.accounts.find((a) => a.id === loan.id);
        const amount = m[2] ? num(m[2], m[3]) : acc.monthlyPayment || 0;
        if (!(amount > 0)) return [ui.textMsg(`ใส่ยอดที่จ่ายด้วยนะ เช่น "จ่ายหนี้ ${acc.name} 3000"`)];
        const from = spendFrom(m[4], true);
        ops.addTransfer(user, { from, to: loan.id, amount, date: xDate }, now());
        const w = ops.accountList(user, now()).find((x) => x.id === loan.id);
        return accountsReply(user, ctx, `✅ จ่ายหนี้ ${w.name} ${money(amount)} จาก ${accName(from)} แล้ว\nคงเหลือ ${money(w.used)}${w.monthsLeft ? ` · อีก ${w.monthsLeft} งวด` : w.used <= 0 ? ' 🎉 ปลดหนี้แล้ว!' : ''}`);
      }
    }
    // ให้ยืม: "ให้ยืม ต้น 500" / "ให้ ต้น ยืม 500"
    m = line.match(new RegExp(`^ให้ยืม(?:เงิน)?\\s*(.+?)\\s*${AMT}\\s*(?:บาท)?(?:\\s*จาก\\s*(.+))?$`, 'i')) || line.match(new RegExp(`^ให้\\s*(.+?)\\s*ยืม(?:เงิน)?\\s*${AMT}\\s*(?:บาท)?(?:\\s*จาก\\s*(.+))?$`, 'i'));
    if (m) {
      const name = m[1].trim();
      const amount = num(m[2], m[3]);
      const from = spendFrom(m[4]);
      let rec = namedOf('receivable', name);
      if (!rec) rec = ops.addAccount(user, { type: 'receivable', name, balance: 0 }, now());
      ops.addTransfer(user, { from, to: rec.id, amount, date: xDate }, now());
      return accountsReply(user, ctx, `🤝 ให้ ${accName(rec.id)} ยืม ${money(amount)} จาก ${accName(from)} แล้ว\nได้คืนเมื่อไรพิมพ์ "รับคืน ${accName(rec.id)} ${amount}"`);
    }
    // ได้เงินคืน: "รับคืน ต้น 500 เข้า กสิกร" / "ต้น คืน 500"
    m = line.match(new RegExp(`^(?:รับคืน|ได้คืน|ได้เงินคืน)\\s*(?:จาก\\s*)?(.+?)\\s*${AMT}\\s*(?:บาท)?(?:\\s*เข้า\\s*(.+))?$`, 'i')) || line.match(new RegExp(`^(.+?)\\s*คืน(?:เงิน)?\\s*${AMT}\\s*(?:บาท)?(?:\\s*เข้า\\s*(.+))?$`, 'i'));
    if (m) {
      const rec = namedOf('receivable', m[1]);
      if (rec) {
        const amount = num(m[2], m[3]);
        const to = spendFrom(m[4]);
        ops.addTransfer(user, { from: rec.id, to, amount, date: xDate }, now());
        const w = ops.accountList(user, now()).find((x) => x.id === rec.id);
        return accountsReply(user, ctx, `💚 ${w.name} คืน ${money(amount)} เข้า ${accName(to)} แล้ว${w.balance > 0 ? `\nยังค้างอีก ${money(w.balance)}` : '\nคืนครบแล้ว 🎉'}`);
      }
    }
    return handleInvest(user, line, t, ctx, { xDate, spendFrom, find });
  }

  // ---------------- ทอง / ลงทุน ----------------
  // ซื้อทอง = โอนเงินเข้าบัญชีทอง (ไม่ใช่รายจ่าย) · ขาย = โอนออก (ขายได้มากกว่าทุน → ส่วนเกินเป็นรายรับ "ลงทุน")
  // ทองหยอด/ทองม้วน/ฝอยทอง (ขนม) ไม่เข้าเงื่อนไข เพราะต้องตามด้วยตัวเลขทันที
  const ASSET_RE = '(ทอง(?:คำ)?(?:แท่ง|รูปพรรณ)?|กองทุน|หุ้น|คริปโต|crypto)';
  const assetOf = (w) => (/ทอง/.test(w) ? 'gold' : /กองทุน/.test(w) ? 'fund' : /หุ้น/.test(w) ? 'stock' : 'crypto');
  const INVEST_WORDS = ['ทอง', 'ทองของฉัน', 'ทองคำ', 'ลงทุน', 'การลงทุน', 'พอร์ต', 'พอร์ตลงทุน', 'ออมทอง'];

  function investReply(user, ctx, note) {
    const list = ops.accountList(user, now());
    const out = [ui.investMessage(list, accountTotals(list), { ...ctx, accounts: list })];
    return note ? [ui.textMsg(note), ...out] : out;
  }

  function investAccount(user, kind, create) {
    const live = user.accounts.filter((a) => !a.archived && a.type === 'invest');
    const hit = live.find((a) => (a.asset || 'gold') === kind) || (live.length === 1 && !create ? live[0] : null);
    if (hit || !create) return hit;
    return ops.addAccount(user, { type: 'invest', asset: kind, name: ASSET_KINDS[kind].name, balance: 0 }, now());
  }

  function handleInvest(user, line, t, ctx, { xDate, spendFrom, find }) {
    if (INVEST_WORDS.includes(t)) return investReply(user, ctx);
    const AMT = '([\\d,]+(?:\\.\\d+)?)\\s*(k(?![a-z+])|พัน)?';
    const num = (v, k) => Number(String(v).replace(/,/g, '')) * (k ? 1000 : 1);
    // ซื้อ: "ซื้อทอง 7000", "ออมทอง 1000 กสิกร", "ทอง 7000 จาก SCB"
    let m = line.match(new RegExp(`^(?:ซื้อ|ออม|เก็บ|ลงทุน)?\\s*${ASSET_RE}\\s*${AMT}\\s*(?:บาท)?(?:\\s*(?:จาก|ด้วย|ผ่าน)?\\s*(.+))?$`, 'i'));
    if (m && (/^(ซื้อ|ออม|เก็บ|ลงทุน)/.test(line) || /^ทอง/.test(line))) {
      const amount = num(m[2], m[3]);
      if (!(amount > 0)) return null;
      const kind = assetOf(m[1]);
      const fromName = m[4]?.trim();
      // ชื่อที่ต่อท้ายต้องเป็นบัญชีจริง ไม่งั้นไม่ใช่คำสั่งนี้ (เช่น "ทอง 50 ร้านขนม")
      if (fromName && !find(fromName, { types: ['cash', 'bank', 'ewallet', 'card'] })) return null;
      const from = fromName ? find(fromName, { types: ['cash', 'bank', 'ewallet', 'card'] }).id : spendFrom('', true);
      const acc = investAccount(user, kind, true);
      ops.addTransfer(user, { from, to: acc.id, amount, date: xDate }, now());
      const w = ops.accountList(user, now()).find((x) => x.id === acc.id);
      return investReply(user, ctx, `${w.emoji} ซื้อ${w.name} ${money(amount)} จาก ${ops.accountName(user, from)} แล้ว\nไม่นับเป็นรายจ่าย เงินย้ายไปอยู่ในทอง ยังเป็นทรัพย์สินของเรา\nต้นทุนรวม ${money(w.balance)}`);
    }
    // ขาย: "ขายทอง 8000 เข้า กสิกร" · "ขายทองหมด 15000"
    m = line.match(new RegExp(`^ขาย\\s*${ASSET_RE}\\s*(หมด|ทั้งหมด)?\\s*(?:${AMT})?\\s*(?:บาท)?(?:\\s*(?:เข้า|ใส่)?\\s*(.+))?$`, 'i'));
    if (m) {
      const acc = investAccount(user, assetOf(m[1]), false);
      if (!acc) return [ui.textMsg(`ยังไม่มีบัญชี${ASSET_KINDS[assetOf(m[1])].name} ซื้อก่อนด้วย "ซื้อ${ASSET_KINDS[assetOf(m[1])].name} 7000"`)];
      if (!m[3]) return [ui.textMsg(`ขายได้เท่าไร? เช่น "ขาย${acc.name} 8000 เข้า กสิกร"\nขายหมดทั้งก้อนพิมพ์ "ขาย${acc.name}หมด 15000"`)];
      const amount = num(m[3], m[4]);
      const to = spendFrom(m[5], true);
      const cur = ops.accountList(user, now()).find((x) => x.id === acc.id);
      const all = !!m[2];
      const cost = Math.max(0, cur.balance);
      const back = Math.min(amount, cost);
      if (back > 0) ops.addTransfer(user, { from: acc.id, to, amount: back, date: xDate, note: `ขาย${cur.name}` }, now());
      const profit = Math.round((amount - back) * 100) / 100;
      if (profit > 0) ops.addTx(user, { type: 'income', amount: profit, categoryId: 'invest', note: `กำไรขาย${cur.name}`, wallet: to, date: xDate }, 'chat');
      // ขายหมดแต่ได้น้อยกว่าทุน → ทุนที่เหลือคือส่วนที่ขาดทุน (ปิดยอดเป็น 0)
      if (all && amount < cost) ops.setBalance(user, acc.id, 0, now());
      const real = user.accounts.find((a) => a.id === acc.id);
      if (real.value != null) ops.updateAccount(user, acc.id, { value: all ? '' : Math.max(0, real.value - amount) });
      const left = ops.accountList(user, now()).find((x) => x.id === acc.id);
      const res = profit > 0 ? `กำไร ${money(profit)} (บันทึกเป็นรายรับหมวดลงทุน)` : all && amount < cost ? `ขาดทุน ${money(cost - amount)}` : `ต้นทุนเหลือ ${money(left.balance)}`;
      return investReply(user, ctx, `💰 ขาย${cur.name} ${money(amount)} เข้า ${ops.accountName(user, to)} แล้ว\n${res}`);
    }
    // มูลค่าตอนนี้: "มูลค่าทอง 15000" / "ทองตอนนี้ 15000"
    m = line.match(new RegExp(`^(?:มูลค่า|อัปเดต|อัพเดท)?\\s*${ASSET_RE}\\s*(?:ตอนนี้|มีค่า|มูลค่า)\\s*${AMT}\\s*(?:บาท)?$`, 'i')) || line.match(new RegExp(`^มูลค่า\\s*${ASSET_RE}\\s*${AMT}\\s*(?:บาท)?$`, 'i'));
    if (m) {
      const acc = investAccount(user, assetOf(m[1]), false);
      if (!acc) return [ui.textMsg(`ยังไม่มีบัญชี${ASSET_KINDS[assetOf(m[1])].name} ซื้อก่อนด้วย "ซื้อ${ASSET_KINDS[assetOf(m[1])].name} 7000"`)];
      ops.updateAccount(user, acc.id, { value: num(m[2], m[3]) });
      const w = ops.accountList(user, now()).find((x) => x.id === acc.id);
      return investReply(user, ctx, `📈 อัปเดตมูลค่า${w.name}เป็น ${money(w.worth)} แล้ว\n${w.gain >= 0 ? 'กำไร' : 'ขาดทุน'} ${money(Math.abs(w.gain))} จากต้นทุน ${money(w.balance)}`);
    }
    if (/^มูลค่า\s*ทอง$|^ขายทอง$/.test(t)) {
      return [ui.textMsg(t.startsWith('ขาย') ? 'ขายได้เท่าไร? เช่น "ขายทอง 8000 เข้า กสิกร"' : 'ทองที่มีตอนนี้ขายได้เท่าไร? เช่น "มูลค่าทอง 15000"\n(ดูราคารับซื้อจากร้านทองหรือแอปออมทอง แล้วคูณน้ำหนักที่มี)')];
    }
    return null;
  }

  // ---------------- text commands ----------------
  async function handleText(user, raw, sess = {}) {
    const ctx = ctxFor(user);
    const t = norm(raw);
    const by = sess.by ? { by: sess.by } : {};

    if (['ตั้งค่า', 'ตั้งค่าเริ่มต้น', 'setup', 'ติดตั้ง', 'ติดตั้งครั้งแรก'].includes(t)) return [ctx.links.view ? ui.onboardMessage(ctx) : ui.setupMessage('cycle', user)];
    if (['ตั้งค่าในแชท', 'ตั้งค่าแชท'].includes(t)) return [ui.setupMessage('cycle', user)];
    if (['pro', 'โปร', 'หมุนตังค์ pro'].includes(t)) return [ui.proMessage(ctx)];

    // ---------- ทริป ----------
    let tm = raw.trim().match(/^(?:เริ่ม)?ทริป(?:ใหม่)?\s+(?!ทั้งหมด)(.+?)(?:\s+งบ\s*([\d,]+(?:\.\d+)?)\s*(k|K|พัน|หมื่น)?)?$/);
    if (tm && /^(เริ่มทริป|ทริปใหม่)/.test(raw.trim())) {
      const budget = tm[2] ? Number(tm[2].replace(/,/g, '')) * (tm[3] === 'หมื่น' ? 10000 : tm[3] ? 1000 : 1) : 0;
      const trip = ops.addTrip(user, { name: tm[1], budget }, now());
      return [ui.tripMessage(ops.tripSummary(user, trip.id, now()), ctx, { started: true })];
    }
    if (['จบทริป', 'ปิดทริป', 'กลับบ้านแล้ว', 'เที่ยวเสร็จแล้ว'].includes(t)) {
      const a = ops.activeTrip(user, now());
      if (!a) return [ui.textMsg('ตอนนี้ไม่มีทริปที่กำลังเที่ยวอยู่ เริ่มทริปได้โดยพิมพ์ "เริ่มทริป เชียงใหม่"')];
      ops.updateTrip(user, a.id, { end: 'today' }, now());
      return [ui.tripMessage(ops.tripSummary(user, a.id, now()), ctx, { ended: true })];
    }
    if (['ทริปทั้งหมด', 'ทริปของฉัน', 'trips'].includes(t)) return [ui.tripsMessage(ops.tripList(user, now()), ctx)];
    tm = raw.trim().match(/^(?:สรุป)?ทริป(?:\s+(.+))?$/);
    if (tm) {
      const trip = tm[1] ? ops.findTrip(user, tm[1]) : ops.activeTrip(user, now()) || ops.tripList(user, now())[0];
      if (!trip) return [ui.textMsg(tm[1] ? `ไม่เจอทริป "${tm[1]}" พิมพ์ "ทริปทั้งหมด" เพื่อดูรายชื่อ` : 'ยังไม่มีทริปเลย 🧳\nพิมพ์ "เริ่มทริป เชียงใหม่" ก่อนไปเที่ยว รายจ่ายระหว่างทริปจะแยกเป็น "ค่าทริป" ให้เอง\nหรือใส่ #ชื่อทริป ท้ายรายการ เช่น "ค่าโรงแรม 1200 #เชียงใหม่"')];
      return [ui.tripMessage(ops.tripSummary(user, trip.id, now()), ctx)];
    }
    if (['เชิญเพื่อน', 'ชวนเพื่อน', 'แชร์', 'invite'].includes(t)) return [ui.inviteMessage(ctx)];
    if (['วิธีใช้กลุ่ม', 'ใช้ในกลุ่ม', 'จดในกลุ่ม'].includes(t)) return [ui.groupWelcomeMessage(ctx)];
    if (['จด', 'จดรายการ', 'จดรายรับรายจ่าย', 'บันทึก'].includes(t)) return [ui.recordPromptMessage()];
    if (['ลบข้อมูล', 'ลบข้อมูลทั้งหมด', 'ล้างข้อมูล', 'ลบบัญชี', 'ลบทั้งหมด', 'delete my data'].includes(t)) {
      if (sess.isGroup) return [ui.textMsg('การลบข้อมูลของกลุ่มทำได้จากแดชบอร์ดของกลุ่ม (หน้า ตั้งค่า) เพื่อกันการกดพลาดในแชทกลุ่มนะ')];
      return [ui.wipeConfirmMessage(user.txs.length, Date.now())];
    }
    if (['วิเคราะห์', 'analysis'].includes(t)) {
      const link = ctx.links.view ? ctx.links.view('analysis') : ctx.links.dashboard;
      return [ui.textMsg(link ? `🔍 ดูการวิเคราะห์การใช้เงินของคุณ\n${link}` : 'ยังไม่ได้ตั้งค่าแดชบอร์ด')];
    }
    let m = t.match(/^(?:รอบบัญชี|รอบงบ|เริ่มงบ(?:วันที่)?|วันเงินเดือนออก|เงินเดือนออก(?:วันที่)?)\s*(?:วันที่)?\s*(\d{1,2})?$/);
    if (m) {
      if (!m[1]) return [ui.setupMessage('cycle', user)];
      user.settings.cycleStartDay = Math.min(31, Math.max(1, Number(m[1])));
      const c = rangeFor('month', now(), user.settings.cycleStartDay);
      return [ui.textMsg(`📅 ตั้งรอบบัญชีเริ่มทุกวันที่ ${user.settings.cycleStartDay} แล้ว\nรอบนี้: ${c.label}\nสรุปเดือน งบ และรายงานประจำเดือนจะนับตามรอบนี้`)];
    }
    if (['ปิดรายงาน', 'ปิดรายงานประจำเดือน'].includes(t)) {
      user.settings.monthlyReport = false;
      return [ui.textMsg('ปิดรายงานสรุปประจำเดือนอัตโนมัติแล้ว')];
    }
    if (['เปิดรายงาน', 'เปิดรายงานประจำเดือน', 'รายงานประจำเดือน'].includes(t)) {
      user.settings.monthlyReport = true;
      return [ui.textMsg(`📬 เปิดรายงานประจำเดือนแล้ว จะส่งสรุปให้ทุกวันที่ ${user.settings.cycleStartDay} เวลา 09:00 น.`)];
    }

    if (['ช่วยเหลือ', 'วิธีใช้', 'help', '?', 'เมนู', 'menu', 'คู่มือ'].includes(t)) return [ui.helpMessage(ctx)];
    if (['สวัสดี', 'หวัดดี', 'hello', 'hi', 'เริ่ม', 'start'].includes(t)) return [ui.welcomeMessage(user.name, ctx)];

    const acctOut = handleAccounts(user, raw, t, ctx);
    if (acctOut) return acctOut;

    for (const [range, words] of Object.entries(SUMMARY_WORDS)) {
      if (words.includes(t)) {
        const s = ops.summaryFor(user, range, now());
        return [ui.summaryMessage(s, ctx, { budget: range === 'month' ? ops.budgetStatus(user, now()) : null })];
      }
    }

    if (['วันนี้ไม่ได้ใช้เงิน', 'ไม่ได้ใช้เงิน', 'no spend'].includes(t)) {
      return [ui.textMsg('สุดยอด! วันนี้เป็น No-Spend Day 🏆 เงินไม่หมุนออกเลย เก่งมาก')];
    }

    if (['รายการ', 'ล่าสุด', 'รายการล่าสุด', 'ประวัติ', 'history'].includes(t)) {
      const txs = [...user.txs].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 10);
      return [ui.listMessage(txs, ctx)];
    }

    if (['ลบ', 'ยกเลิก', 'undo', 'ลบล่าสุด', 'ลบรายการล่าสุด'].includes(t)) {
      const last = ops.lastTx(user);
      if (!last) return [ui.textMsg('ยังไม่มีรายการให้ลบเลย 🙂')];
      ops.deleteTx(user, last.id);
      return [ui.textMsg(`ลบ "${last.note}" ${money(last.amount)} แล้ว 🗑`)];
    }

    if (['แดชบอร์ด', 'dashboard', 'เว็บ', 'แอป', 'app', 'กราฟ'].includes(t)) {
      return ctx.links.dashboard
        ? [ui.textMsg(`📱 เปิดแดชบอร์ดของคุณได้ที่นี่\n${ctx.links.dashboard}`)]
        : [ui.textMsg('ยังไม่ได้ตั้งค่า BASE_URL ของแดชบอร์ด')];
    }

    if (['ส่งออก', 'export', 'excel', 'csv', 'ดาวน์โหลด'].includes(t)) {
      return ctx.links.export
        ? [ui.textMsg(`📥 ดาวน์โหลดรายการทั้งหมด (${user.txs.length} รายการ) เป็นไฟล์ CSV เปิดด้วย Excel / Google Sheets ได้เลย\n${ctx.links.export}`)]
        : [ui.textMsg('ยังไม่ได้ตั้งค่า BASE_URL สำหรับดาวน์โหลด')];
    }

    if (['หมวด', 'หมวดหมู่', 'category'].includes(t)) return [ui.categoriesMessage(ctx)];

    // งบ / งบ 15000 / งบ อาหาร 5000 / ลบงบ
    if (t === 'ลบงบ' || t === 'ยกเลิกงบ') {
      user.settings.monthlyBudget = 0;
      user.settings.catBudgets = {};
      return [ui.textMsg('ลบงบประมาณทั้งหมดแล้ว')];
    }
    m = t.match(/^งบ(?:ประมาณ)?\s*(.*)$/);
    if (m) {
      const arg = m[1].trim();
      if (!arg) return [ui.budgetMessage(ops.budgetStatus(user, now()), ctx)];
      const mm = arg.match(/^(.*?)\s*([\d,]+(?:\.\d+)?)\s*(k|พัน)?$/i);
      if (!mm) return [ui.textMsg('พิมพ์แบบนี้นะ: "งบ 15000" หรือ "งบ อาหาร 5000"')];
      let amount = Number(mm[2].replace(/,/g, ''));
      if (mm[3]) amount *= 1000;
      const catName = mm[1].trim();
      if (!catName) {
        user.settings.monthlyBudget = amount;
        clearAlerts(user, 'total');
      } else {
        const cat = findCategoryByName(catName, user);
        if (!cat || cat.type !== 'expense') return [ui.textMsg(`ไม่รู้จักหมวด "${catName}" ลองพิมพ์ "หมวด" เพื่อดูรายชื่อ`)];
        if (amount) user.settings.catBudgets[cat.id] = amount;
        else delete user.settings.catBudgets[cat.id];
        clearAlerts(user, cat.id);
      }
      return [ui.budgetMessage(ops.budgetStatus(user, now()), ctx)];
    }

    // เตือน 21:00 / ปิดเตือน
    if (['ปิดเตือน', 'ยกเลิกเตือน', 'ไม่ต้องเตือน'].includes(t)) {
      user.settings.reminder = null;
      return [ui.textMsg('ปิดการเตือนจดรายจ่ายแล้ว 🔕')];
    }
    m = t.match(/^เตือน\s*(\d{1,2})(?:[:.](\d{2}))?\s*(น\.?)?$/);
    if (m) {
      const hh = Math.min(23, Number(m[1]));
      const mi = Math.min(59, Number(m[2] || 0));
      user.settings.reminder = `${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
      return [ui.textMsg(`⏰ ตั้งเตือนทุกวันเวลา ${user.settings.reminder} น. แล้ว\nถ้าวันไหนยังไม่ได้จด นายหัวหมุนจะทักไปเตือนนะ`)];
    }
    if (t === 'เตือน') {
      return [
        ui.textMsg(
          user.settings.reminder ? `ตอนนี้เตือนทุกวันเวลา ${user.settings.reminder} น.\nพิมพ์ "ปิดเตือน" เพื่อยกเลิก` : 'ยังไม่ได้ตั้งเตือน พิมพ์ "เตือน 21:00" เพื่อให้ช่วยเตือนจดทุกวัน',
          ui.quickReplies([
            { label: '⏰ 20:00', text: 'เตือน 20:00' },
            { label: '⏰ 21:00', text: 'เตือน 21:00' },
            { label: '⏰ 22:00', text: 'เตือน 22:00' },
            { label: '🔕 ปิดเตือน', text: 'ปิดเตือน' },
          ])
        ),
      ];
    }

    // หาร 900 3
    m = t.match(/^หาร\s*([\d,]+(?:\.\d+)?)\s*(?:บาท)?\s*(\d+)\s*(?:คน)?$/);
    if (m) {
      const total = Number(m[1].replace(/,/g, ''));
      const people = Math.max(1, Number(m[2]));
      const each = Math.ceil((total / people) * 100) / 100;
      return [
        ui.textMsg(`🧮 ${money(total)} หาร ${people} คน = คนละ ${money(each)}`, ui.quickReplies([{ label: `จดส่วนของฉัน ${money(each)}`, text: `หารบิล ${each}` }])),
      ];
    }

    // เป้าหมายการออม
    if (['เป้า', 'เป้าหมาย', 'กระปุก', 'goal'].includes(t)) return [ui.goalsMessage(user.goals, ctx)];
    // ---------- เงินออม (บัญชีธนาคารที่ใช้เก็บเงิน) ----------
    if (['เงินออม', 'ออม', 'บัญชีออม', 'เงินเก็บ', 'savings'].includes(t)) {
      const list = ops.savingsList(user, now());
      return list.length ? [ui.savingsMessage(list, ctx)] : [ui.textMsg('ยังไม่มีบัญชีเงินออม 🐷\nตั้งบัญชีไหนเป็นเงินออมก็ได้ เช่น\n"ตั้งออม SCB เป้า 30000 ค่าเทอม"\n"ตั้งออม กสิกรเงินเก็บ" (ไม่ตั้งเป้าก็ได้)\nหรือในแอป: กระเป๋า › แตะบัญชี › ติ๊ก "บัญชีเงินออม"')];
    }
    // "ภายใน 31/5/2570" / "ก่อน 31 พ.ค. 70" = วันที่ต้องมีเงินครบเป้า
    let goalDate;
    let saveLine = raw.trim();
    if (/^ตั้ง(?:บัญชี)?(?:เงิน)?ออม/.test(saveLine)) {
      const dm = saveLine.match(/\s(?:ภายใน|ก่อน|ถึง)(?:วันที่)?\s*(\d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?|\s*[ก-๙.]+\.?(?:\s*\d{2,4})?))/);
      if (dm) {
        goalDate = extractDate(dm[1], now()).date || undefined;
        // ไม่ระบุปีแล้ววันที่ผ่านไปแล้ว = ปีหน้า (extractDate ถือเป็นปีที่แล้ว)
        if (goalDate && goalDate < todayStr(now()) && !/\d{1,2}\/\d{1,2}\/\d|\s\d{2,4}$/.test(dm[1])) goalDate = `${Number(goalDate.slice(0, 4)) + 1}${goalDate.slice(4)}`;
        saveLine = saveLine.replace(dm[0], ' ').replace(/\s+/g, ' ').trim();
      }
    }
    let sm = saveLine.match(/^ตั้ง(?:บัญชี)?(?:เงิน)?ออม\s+(.+?)(?:\s+เป้า(?:หมาย)?\s*([\d,]+(?:\.\d+)?)\s*(k|K|พัน|หมื่น)?)?(?:\s+(?:เพื่อ|ไว้|สำหรับ)?\s*(.+))?$/);
    if (sm) {
      // ชื่อบัญชีอาจมีหลายคำ: ลองทั้งก้อนก่อน ไม่เจอค่อยใช้คำแรก ที่เหลือเป็น "ออมเพื่อ"
      let acc = guessAccount(sm[1], user.accounts, { strict: true, types: ['bank', 'ewallet', 'cash'] });
      let purpose = sm[4];
      if (!acc) {
        const [first, ...restW] = sm[1].split(' ');
        acc = guessAccount(first, user.accounts, { strict: true, types: ['bank', 'ewallet', 'cash'] });
        if (acc && restW.length && !purpose) purpose = restW.join(' ');
      }
      if (!acc) return [ui.textMsg(`ไม่เจอบัญชี "${sm[1]}" พิมพ์ "บัญชี" เพื่อดูชื่อบัญชีทั้งหมด`)];
      const goal = sm[2] ? Number(sm[2].replace(/,/g, '')) * (sm[3] === 'หมื่น' ? 10000 : sm[3] ? 1000 : 1) : undefined;
      ops.updateAccount(user, acc.id, { isSavings: true, ...(goal ? { goal } : {}), ...(purpose ? { purpose } : {}), ...(goalDate ? { goalDate } : {}) }, now());
      return [ui.savingsMessage([ops.savingsInfo(user, acc.id, now())], ctx)];
    }
    sm = raw.trim().match(/^ยกเลิก(?:บัญชี)?(?:เงิน)?ออม\s+(.+)$/);
    if (sm) {
      const acc = guessAccount(sm[1], user.accounts, { strict: true });
      if (!acc) return [ui.textMsg(`ไม่เจอบัญชี "${sm[1]}"`)];
      ops.updateAccount(user, acc.id, { isSavings: false }, now());
      return [ui.textMsg(`เลิกนับ ${ops.accountName(user, acc.id)} เป็นบัญชีเงินออมแล้ว (ยอดและรายการยังอยู่ครบ)`)];
    }
    m = raw.trim().match(/^เป้า(?:หมาย)?\s+(.+?)\s+([\d,]+(?:\.\d+)?)\s*(k|พัน)?$/i);
    if (m) {
      let target = Number(m[2].replace(/,/g, ''));
      if (m[3]) target *= 1000;
      ops.addGoal(user, { name: m[1], target });
      return [ui.goalsMessage(user.goals, ctx)];
    }
    m = raw.trim().match(/^(ออม|ถอน)\s+(.+?)\s+([\d,]+(?:\.\d+)?)$/);
    if (m) {
      const goal = ops.findGoal(user, m[2]);
      if (!goal) return [ui.textMsg(`ไม่เจอเป้าหมาย "${m[2]}" สร้างก่อนด้วย "เป้า ${m[2]} 10000"`)];
      const amt = Number(m[3].replace(/,/g, '')) * (m[1] === 'ถอน' ? -1 : 1);
      ops.depositGoal(user, goal.id, amt);
      const done = goal.saved >= goal.target;
      return [ui.goalsMessage(user.goals, ctx), ...(done ? [ui.textMsg(`🎉 เป้าหมาย "${goal.name}" สำเร็จแล้ว! หมุนเงินเก่งสุดๆ`)] : [])];
    }
    m = raw.trim().match(/^ลบเป้า(?:หมาย)?\s+(.+)$/);
    if (m) {
      const goal = ops.findGoal(user, m[1]);
      if (!goal) return [ui.textMsg('ไม่เจอเป้าหมายนี้')];
      ops.deleteGoal(user, goal.id);
      return [ui.textMsg(`ลบเป้าหมาย "${goal.name}" แล้ว`)];
    }

    // รายการประจำ
    if (['ประจำ', 'รายการประจำ', 'บิลประจำ'].includes(t)) return [ui.recurringMessage(user.recurring, ctx)];
    m = raw.trim().match(/^ประจำ\s+(.+?)\s+([\d,]+(?:\.\d+)?)\s*(?:บาท)?\s*(?:ทุก)?\s*(?:วันที่)?\s*(\d{1,2})?$/);
    if (m) {
      const note = m[1].replace(/^\+/, '').trim();
      const isIncome = /^\+/.test(m[1]) || guessCategory(note, user.settings.customKeywords, user)?.type === 'income';
      const guess = guessCategory(note, user.settings.customKeywords, user);
      const type = isIncome ? 'income' : 'expense';
      const day = Number(m[3] || todayStr(now()).slice(8, 10));
      const r = ops.addRecurring(user, {
        note,
        amount: Number(m[2].replace(/,/g, '')),
        type,
        categoryId: guess?.type === type ? guess.id : undefined,
        day,
        wallet: guessAccount(note, user.accounts, { strict: true })?.id || 'bank',
      });
      return [ui.textMsg(`🔁 ตั้ง "${r.note}" ${money(r.amount)} ทุกวันที่ ${r.day} แล้ว ระบบจะบันทึกให้อัตโนมัติ`), ui.recurringMessage(user.recurring, ctx)];
    }
    m = t.match(/^ลบประจำ\s*(\d+)$/);
    if (m) {
      const r = user.recurring[Number(m[1]) - 1];
      if (!r) return [ui.textMsg('ไม่เจอรายการประจำลำดับนี้')];
      ops.deleteRecurring(user, r.id);
      return [ui.textMsg(`ลบรายการประจำ "${r.note}" แล้ว`), ui.recurringMessage(user.recurring, ctx)];
    }

    // ---------- จดรายการ ----------
    // ในกลุ่ม: จดเฉพาะข้อความที่หน้าตาเหมือนรายการเงิน หรือขึ้นต้นด้วย "จด" กันบอทจดข้อความคุยเล่น
    let text = raw;
    if (sess.isGroup) {
      const forced = /^จด\s+/.test(raw.trim());
      text = raw.trim().replace(/^จด\s+/, '');
      if (!forced && !looksLikeGroupEntry(text)) return [];
    }
    // "#เชียงใหม่" = ติดป้ายทริปนี้ (ไม่มีทริปชื่อนี้ → สร้างให้)
    const tag = text.match(/#([^\s#]+)/);
    let tripTag = {};
    if (tag) {
      text = text.replace(tag[0], ' ').trim();
      let t = ops.findTrip(user, tag[1]);
      // สร้างเป็นทริปที่จบแล้ว = แค่ป้าย ไม่ไปติดป้ายรายการอื่นอัตโนมัติ
      if (!t) t = ops.addTrip(user, { name: tag[1], end: todayStr(now()) }, now());
      tripTag = { trip: t.id };
    }
    // วันที่ที่ส่งมาแยกข้อความก่อนหน้า (ภายใน 15 นาที) ใช้กับข้อความนี้
    const nd = user.nextDate;
    const startDate = nd && now().getTime() - nd.at < 15 * 60 * 1000 ? nd.date : null;
    const parsed = parseEntries(text.replace(/^หารบิล/, 'หารบิล '), {
      now: now(),
      startDate,
      customKeywords: user.settings.customKeywords,
      defaultWallet: user.settings.defaultWallet,
      incomeWallet: ops.incomeWallet(user),
      accounts: user.accounts,
      // พูดกลางๆ เช่น "บัตร" → บัตรที่ใช้ล่าสุด
      prefer: [...user.txs].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).map((t) => t.wallet),
      user,
    });
    // ส่งมาแค่วันที่ (หรือข้อความจบด้วยบรรทัดวันที่) → จำไว้ รายการในข้อความถัดไปจะลงวันนั้น
    if (parsed.trailingDate) user.nextDate = { date: parsed.trailingDate, at: now().getTime() };
    else if (parsed.items.length || nd) delete user.nextDate;
    if (!parsed.items.length && parsed.trailingDate && !parsed.unparsed.length) {
      return [ui.textMsg(`📅 รับวันที่ ${thaiDate(parsed.trailingDate)} แล้ว\nส่งรายการต่อได้เลย เช่น "89 บาท อาหาร" จะลงเป็นวันที่นี้ให้`)];
    }
    // ประโยคยาว/กำกวมให้ AI ช่วยอ่าน (ถ้าตั้งค่า API key ไว้)
    // วางหลายบรรทัด (แบบรายการ วันที่ ยอด บัญชี ชื่อ) อ่านเองแม่นกว่า ไม่ต้องส่ง AI
    const complex = text.length > 25 && !text.trim().includes('\n') && /(แล้ว|กับ|และ|ไป|มา|อีก)/.test(text);
    if (deps.ai && (complex || (!parsed.items.length && looksLikeEntry(text)) || parsed.unparsed.length)) {
      try {
        const aiItems = await io.parseText(text, todayStr(now()));
        if (aiItems?.length) {
          // ชื่อบัญชีที่พิมพ์มา (เช่น "กสิกร") ชนะประเภทที่ AI เดา (cash/bank/card)
          const named = guessAccount(text, user.accounts, { strict: true })?.id;
          const txs = aiItems.map((it) => ops.addTx(user, { ...it, ...by, ...tripTag, wallet: named || (it.type === 'income' && it.wallet !== 'cash' ? ops.incomeWallet(user) : it.wallet || user.settings.defaultWallet) }, 'ai'));
          return afterRecord(user, txs, ctx);
        }
      } catch (e) {
        console.error('AI parse failed:', e.message);
      }
    }
    if (parsed.items.length) {
      // จดทีละไม่เกิน 50 รายการต่อข้อความ (กันข้อความตอบกลับใหญ่เกินที่ LINE รับ)
      const over = parsed.items.length - MAX_ITEMS;
      if (over > 0) parsed.items = parsed.items.slice(0, MAX_ITEMS);
      const batch = parsed.items.length > 1 ? { batch: ops.newId('b') } : {};
      // บรรทัดที่เป็นการโอนระหว่างบัญชีของเรา (เช่น "Plus ทรูมันนี่ 100") → บันทึกเป็นการโอน
      const moves = parsed.items.filter((it) => it.transfer);
      for (const x of moves) ops.addTransfer(user, { from: x.from, to: x.to, amount: x.amount, date: x.date }, now());
      const moveText = moves.length
        ? ui.textMsg(`🔁 บันทึกการโอน ${moves.length} รายการ (ไม่นับเป็นรายจ่าย)\n${moves.map((x) => `• ${thaiDate(x.date, { year: false })} ${ops.accountName(user, x.from)} → ${ops.accountName(user, x.to)} ${money(x.amount)}`).join('\n')}`)
        : null;
      const overText = over > 0 ? ui.textMsg(`✋ จดได้ทีละไม่เกิน ${MAX_ITEMS} รายการต่อข้อความ บันทึก ${MAX_ITEMS} รายการแรกให้แล้ว อีก ${over} รายการที่เหลือส่งมาใหม่อีกข้อความนะ`) : null;
      const plain = parsed.items.filter((it) => !it.transfer);
      if (!plain.length) return [moveText, overText].filter(Boolean);
      const txs = plain.map((it) => ops.addTx(user, { ...it, ...by, ...tripTag, ...batch }, 'chat'));
      const out = afterRecord(user, txs, ctx);
      if (moveText) out.splice(1, 0, moveText);
      if (overText) out.splice(1, 0, overText);
      return out;
    }

    if (sess.isGroup) return [];
    return [
      ui.textMsg(
        'หัวหมุนนิดนึง 😵‍💫 ไม่เข้าใจข้อความนี้\nลองพิมพ์แบบ "ข้าว 50" หรือ "+เงินเดือน 25000" ได้เลย หรือส่งรูปสลิปมาก็ได้นะ',
        ui.quickReplies([
          { label: '📖 วิธีใช้', text: 'วิธีใช้' },
          { label: '📊 สรุปวันนี้', text: 'สรุปวันนี้' },
          { label: '🎯 งบ', text: 'งบ' },
        ])
      ),
    ];
  }

  function clearAlerts(user, key) {
    for (const k of Object.keys(user.alerts)) if (k.includes(`:${key}:`)) delete user.alerts[k];
  }

  function findCategoryByName(name, user) {
    const q = name.toLowerCase();
    const all = [...CATEGORIES, ...(user.settings.customCats || [])];
    return (
      all.find((c) => c.name.toLowerCase() === q || c.id === q) ||
      all.find((c) => c.name.toLowerCase().includes(q)) ||
      (guessCategory(q, user.settings.customKeywords, user) && getCategory(guessCategory(q, user.settings.customKeywords, user).id, user))
    );
  }

  // ---------------- images (slips/receipts) ----------------
  /** เก็บรูปเป็นหลักฐานแนบกับรายการ (ถ้ามีที่เก็บไฟล์) */
  async function attach(user, tx, img) {
    if (!deps.files || !img?.bytes) return false;
    const ext = (img.mediaType || '').includes('png') ? 'png' : 'jpg';
    const key = `${user.id.replace(/[^\w-]/g, '_')}/${tx.id}.${ext}`;
    await deps.files.put(key, img.bytes, img.mediaType || 'image/jpeg');
    tx.attachment = key;
    return true;
  }

  /** รายการล่าสุดที่จดภายใน 15 นาทีและยังไม่มีรูปแนบ */
  function recentTxForAttach(user) {
    const last = ops.lastTx(user);
    if (!last || last.attachment) return null;
    return Date.now() - new Date(last.createdAt).getTime() < 15 * 60 * 1000 ? last : null;
  }

  /** สลิปนี้จ่ายจากบัญชีไหนของเรา: ชื่อบัญชีตรง → ธนาคาร/แอปเดียวกัน → บัญชีตั้งต้น */
  function slipWallet(user, slip) {
    const byName = guessAccount(slip.bank || '', user.accounts, { strict: true })?.id;
    if (byName) return byName;
    const provider = guessProvider(slip.bank || '');
    const same = provider && user.accounts.filter((a) => !a.archived && (a.provider || guessProvider(a.name, a.type)) === provider && ['bank', 'ewallet', 'card'].includes(a.type));
    if (same?.length) {
      // หลายบัญชีธนาคารเดียวกัน: เลือกบัญชีตั้งต้นถ้าอยู่ในนั้น ไม่งั้นบัญชีที่ใช้ล่าสุด
      const def = same.find((a) => a.id === user.settings.defaultWallet);
      if (def) return def.id;
      const recent = [...user.txs].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).find((t) => same.some((a) => a.id === t.wallet));
      return recent ? recent.wallet : same[0].id;
    }
    return slip.kind === 'receipt' && !slip.bank ? 'cash' : 'bank';
  }

  async function handleImage(user, event, sess = {}) {
    const ctx = ctxFor(user);
    let img = null;
    try {
      img = deps.getImage ? await io.getImage(event) : null;
    } catch (e) {
      console.error('get image failed:', e.message);
      if (sess.isGroup) return [];
      return [ui.textMsg('โหลดรูปจาก LINE ไม่สำเร็จ 😵‍💫 ลองส่งรูปใหม่อีกครั้งนะ\nหรือพิมพ์ยอดเองได้เลย เช่น "ค่าอาหาร 250"')];
    }
    let slip = null;
    if (deps.ai && img) {
      try {
        slip = await io.readSlip(img, todayStr(now()));
      } catch (e) {
        // AI ล่ม / โควตาฟรีวันนี้หมด / รูปใหญ่เกิน → บอกผู้ใช้ ไม่เงียบหายไป
        console.error('read slip failed:', e.message);
        const recent = recentTxForAttach(user);
        if (recent && (await attach(user, recent, img))) {
          return [ui.textMsg(`📎 แนบรูปเป็นหลักฐานให้ "${recent.note}" ${money(recent.amount)} แล้ว ดูได้ในแดชบอร์ด`)];
        }
        if (sess.isGroup) return [];
        return [ui.textMsg('ตอนนี้ระบบอ่านสลิปไม่ว่าง 😵‍💫 (AI ทำงานไม่สำเร็จ หรือโควตาอ่านรูปฟรีของวันนี้หมด)\nลองส่งสลิปใหม่อีกครั้งในอีกสักพัก หรือพิมพ์ยอดเองได้เลย เช่น "โอนค่าห้อง 4500"')];
      }
    }
    if (!slip || !slip.isSlip || !(slip.amount > 0)) {
      // ไม่ใช่สลิป: แนบเป็นหลักฐานให้รายการล่าสุดแทน
      const recent = recentTxForAttach(user);
      if (recent && (await attach(user, recent, img))) {
        return [ui.textMsg(`📎 แนบรูปเป็นหลักฐานให้ "${recent.note}" ${money(recent.amount)} แล้ว ดูได้ในแดชบอร์ด`)];
      }
      if (sess.isGroup) return [];
      if (!deps.ai) {
        return [ui.textMsg('ระบบอ่านสลิปด้วย AI ยังไม่เปิดใช้งาน\nพิมพ์ยอดแทนได้เลย เช่น "โอนค่าห้อง 4500"\n(ถ้าจดรายการก่อนแล้วส่งรูปตามภายใน 15 นาที จะแนบรูปเป็นหลักฐานให้)')];
      }
      return [ui.textMsg('อ่านรูปนี้ไม่ออก 😵‍💫 ต้องเป็นสลิปโอนเงินหรือใบเสร็จที่เห็นยอดชัดๆ นะ\nหรือพิมพ์ยอดเองได้เลย เช่น "ค่าอาหาร 250"')];
    }
    if (ops.isDuplicateSlip(user, slip.ref)) {
      return [ui.textMsg(`สลิปนี้เคยบันทึกไปแล้วนะ (${money(slip.amount)}) ไม่บันทึกซ้ำให้ ✋`)];
    }
    const counterpart = slip.direction === 'income' ? slip.sender : slip.receiver;
    const tx = ops.addTx(
      user,
      {
        type: slip.direction === 'income' ? 'income' : 'expense',
        amount: slip.amount,
        categoryId: slip.categoryId,
        note: slip.note || (counterpart ? `${slip.direction === 'income' ? 'รับจาก' : 'โอนให้'} ${counterpart}` : 'สลิป'),
        // วันที่บนสลิปอ่านเพี้ยนเป็นอนาคต → ใช้วันนี้
        date: slip.date && slip.date <= todayStr(new Date(now().getTime() + 86400000)) ? slip.date : todayStr(now()),
        wallet: slipWallet(user, slip),
        ref: slip.ref,
        meta: { bank: slip.bank, receiver: slip.receiver, sender: slip.sender, time: slip.time },
        ...(sess.by ? { by: sess.by } : {}),
      },
      'slip'
    );
    ops.rememberSlip(user, slip.ref);
    await attach(user, tx, img).catch((e) => console.error('attach failed', e.message));
    const out = [ui.slipMessage(tx, slip, recordedInfo(user), ctx)];
    const alerts = ops.budgetAlerts(user, now());
    if (alerts.length) out.push(ui.alertMessage(alerts));
    out.push(...backdatedNote(user, [tx]));
    out.push(...streakCard(user, ctx));
    return out;
  }

  // ---------------- voice ----------------
  async function handleAudio(user, event, sess) {
    if (!deps.transcribe) {
      return sess.isGroup ? [] : [ui.textMsg('ตอนนี้ยังฟังเสียงไม่ได้ 🙉 พิมพ์ข้อความหรือส่งรูปสลิปมาแทนนะ')];
    }
    const heard = String((await io.transcribe(event)) || '').trim();
    if (!heard) return sess.isGroup ? [] : [ui.textMsg('ฟังไม่ค่อยชัดเลย 🙉 ลองพูดใหม่อีกครั้ง หรือพิมพ์มาแทนนะ')];
    const out = await handleText(user, heard, sess);
    if (!out.length) return [];
    return [ui.textMsg(`🎤 ได้ยินว่า: "${heard}"`), ...out].slice(0, 5);
  }

  // ---------------- PDF statement ----------------
  async function handleFile(user, event, sess) {
    const name = event.message.fileName || '';
    if (!/\.pdf$/i.test(name)) return sess.isGroup ? [] : [ui.textMsg('ตอนนี้รับไฟล์ PDF Statement ธนาคารเท่านั้นนะ 📄')];
    if (!deps.ai?.readStatement) return [ui.textMsg('การนำเข้า PDF Statement ต้องใช้ AI ของ Claude (ตั้งค่า ANTHROPIC_API_KEY)\nAI ฟรีอ่านได้เฉพาะรูปสลิป/ใบเสร็จนะ')];
    if (event.message.fileSize > 15 * 1024 * 1024) return [ui.textMsg('ไฟล์ใหญ่เกินไป (เกิน 15MB) ลองส่งทีละเดือนนะ')];
    const pdf = await io.getImage(event);
    const items = await io.readStatement(pdf, todayStr(now()));
    if (!items?.length) {
      return [ui.textMsg('อ่าน PDF นี้ไม่ออก 😵‍💫 ถ้าไฟล์มีรหัสผ่าน (Statement ธนาคารส่วนใหญ่ล็อกด้วยวันเกิด) ให้ปลดล็อกก่อนส่งนะ')];
    }
    const batch = ops.newId('b');
    // รายการจาก statement ที่เก่ากว่าวันตั้งยอด = อยู่ในยอดธนาคารแล้ว ไม่นับซ้ำ
    const txs = items.map((it) => {
      const wallet = it.wallet || 'bank';
      const acc = user.accounts.find((a) => a.id === wallet);
      return ops.addTx(user, { ...it, wallet, batch, countOut: !!(acc?.since && it.date < acc.since), ...(sess.by ? { by: sess.by } : {}) }, 'pdf');
    });
    return [ui.importedMessage(txs, batch, name, ctxFor(user))];
  }
  // ---------------- postback ----------------
  async function handlePostback(user, data) {
    const ctx = ctxFor(user);
    const p = Object.fromEntries(new URLSearchParams(data));
    switch (p.action) {
      case 'del': {
        const tx = ops.deleteTx(user, p.id);
        return [ui.textMsg(tx ? `ลบ "${tx.note}" ${money(tx.amount)} แล้ว 🗑` : 'รายการนี้ถูกลบไปแล้ว')];
      }
      case 'undo': {
        const removed = (p.ids || '').split(',').map((id) => ops.deleteTx(user, id)).filter(Boolean);
        return [ui.textMsg(removed.length ? `ยกเลิก ${removed.length} รายการแล้ว 🗑` : 'รายการถูกลบไปแล้ว')];
      }
      case 'cat': {
        const tx = user.txs.find((x) => x.id === p.id);
        if (!tx) return [ui.textMsg('ไม่เจอรายการนี้แล้ว')];
        const cat = getCategory(p.c, user);
        ops.updateTx(user, tx.id, { categoryId: cat.id, type: cat.type });
        if (tx.source !== 'slip') ops.learnKeyword(user, tx.note, cat.id);
        return [ui.textMsg(`ย้าย "${tx.note}" ไปหมวด ${cat.emoji} ${cat.name} แล้ว${tx.source !== 'slip' ? '\n(จำไว้แล้ว ครั้งหน้าจัดหมวดให้อัตโนมัติ)' : ''}`)];
      }
      case 'wipe': {
        // ยืนยันได้ภายใน 10 นาทีหลังขอ กันกดปุ่มเก่าย้อนหลัง
        if (!p.t || Date.now() - Number(p.t) > 10 * 60 * 1000) return [ui.textMsg('ปุ่มนี้หมดอายุแล้ว พิมพ์ "ลบข้อมูล" ใหม่อีกครั้งนะ')];
        if (p.mode === 'all') {
          user._wipe = 'all';
          return [ui.textMsg('🗑 ลบบัญชีและข้อมูลทั้งหมดแล้ว รวมรูปสลิปที่แนบไว้\nถ้าพิมพ์จดอะไรอีก ระบบจะเริ่มสมุดบัญชีเล่มใหม่ให้ หรือบล็อกบัญชีนี้ได้เลยถ้าไม่ใช้แล้ว')];
        }
        const n = ops.clearData(user);
        user._wipe = 'files';
        return [ui.textMsg(`🧹 ล้างรายการแล้ว ${n} รายการ (รวมเป้าหมายและรายการประจำ)\nการตั้งค่า งบ รอบบัญชี และเวลาเตือนยังอยู่เหมือนเดิม`)];
      }
      case 'wallet': {
        const tx = user.txs.find((x) => x.id === p.id);
        if (!tx) return [ui.textMsg('ไม่เจอรายการนี้แล้ว')];
        const acc = user.accounts.find((a) => a.id === p.w && !a.archived);
        if (!acc) return [ui.textMsg('ไม่พบบัญชีนี้แล้ว พิมพ์ "บัญชี" เพื่อดูบัญชีทั้งหมด')];
        ops.updateTx(user, tx.id, { wallet: acc.id });
        const w = ops.accountList(user, now()).find((a) => a.id === acc.id);
        return [ui.textMsg(`เปลี่ยน "${tx.note}" เป็น ${w.emoji} ${w.name} แล้ว\n${ui.balanceText(w)}`)];
      }
      case 'untrip': {
        const ids = (p.ids || '').split(',');
        const txs = user.txs.filter((x) => ids.includes(x.id));
        for (const x of txs) ops.updateTx(user, x.id, { trip: '' });
        return [ui.textMsg(txs.length ? `เอา ${txs.length} รายการออกจากทริปแล้ว นับเป็นรายจ่ายประจำวัน` : 'ไม่เจอรายการนี้แล้ว')];
      }
      case 'countin':
      case 'countout': {
        const ids = (p.ids || '').split(',');
        const txs = user.txs.filter((t) => ids.includes(t.id));
        if (!txs.length) return [ui.textMsg('ไม่เจอรายการนี้แล้ว')];
        const on = p.action === 'countin';
        for (const t of txs) ops.updateTx(user, t.id, { countIn: on, countOut: !on });
        const w = ops.accountList(user, now()).find((a) => a.id === txs[0].wallet);
        return [ui.textMsg(`${on ? 'นับรายการย้อนหลังเข้ายอด' : 'ไม่นับรายการนี้ในยอด'} ${w.name} แล้ว\n${ui.balanceText(w)}`)];
      }
      case 'wallets': {
        const tx = user.txs.find((x) => x.id === p.id);
        if (!tx) return [ui.textMsg('ไม่เจอรายการนี้แล้ว')];
        return [ui.walletPickMessage(tx, ops.accountList(user, now()))];
      }
      case 'edit': {
        const tx = user.txs.find((x) => x.id === p.id);
        return tx ? [ui.editMenuMessage(tx, ctxFor(user))] : [ui.textMsg('ไม่เจอรายการนี้แล้ว')];
      }
      case 'flip': {
        const tx = user.txs.find((x) => x.id === p.id);
        if (!tx) return [ui.textMsg('ไม่เจอรายการนี้แล้ว')];
        const type = tx.type === 'income' ? 'expense' : 'income';
        ops.updateTx(user, tx.id, { type, categoryId: type === 'income' ? 'other_income' : 'other' });
        return [ui.textMsg(`เปลี่ยน "${tx.note}" เป็น${type === 'income' ? 'รายรับ' : 'รายจ่าย'}แล้ว`)];
      }
      case 'undobatch': {
        const ids = user.txs.filter((t) => t.batch === p.b).map((t) => t.id);
        ids.forEach((id) => ops.deleteTx(user, id));
        return [ui.textMsg(ids.length ? `ยกเลิกการนำเข้า ${ids.length} รายการแล้ว 🗑` : 'รายการชุดนี้ถูกลบไปแล้ว')];
      }
      case 'setup': {
        if (p.step === 'cycle') {
          user.settings.cycleStartDay = Math.min(31, Math.max(1, Number(p.v) || 1));
          return [ui.setupMessage('budget', user)];
        }
        if (p.step === 'budget') {
          user.settings.monthlyBudget = Math.max(0, Number(p.v) || 0);
          return [ui.setupMessage('reminder', user)];
        }
        if (p.step === 'reminder') {
          user.settings.reminder = /^\d{2}:\d{2}$/.test(p.v) ? p.v : null;
          user.settings.onboarded = true;
          return [ui.setupMessage('done', user)];
        }
        return [];
      }
      case 'summary': {
        const s = ops.summaryFor(user, p.range || 'today', now());
        return [ui.summaryMessage(s, ctx, { budget: p.range === 'month' ? ops.budgetStatus(user, now()) : null })];
      }
      default:
        return [];
    }
  }

  /**
   * จุดเข้าหลัก: คืน { userId, messages } — ในกลุ่ม userId คือ id ของกลุ่ม (สมุดบัญชีร่วม)
   * ถ้าบันทึกชนกับคำขออื่นที่แก้สมุดเล่มเดียวกันพร้อมกัน (เช่นส่งสลิปหลายรูปพร้อมกัน) โหลดใหม่แล้วทำซ้ำ
   */
  function handleEvent(event) {
    return retryOnConflict(() => handleOnce(event));
  }

  async function handleOnce(event) {
    const src = event.source || {};
    const ledgerId = src.groupId || src.roomId || src.userId;
    if (!ledgerId) return { userId: null, messages: [] };
    const isGroup = !!(src.groupId || src.roomId);
    const user = await loadUser(ledgerId);
    const sess = { isGroup };
    if (isGroup && src.userId) {
      user.members ||= {};
      if (!user.members[src.userId]) {
        try {
          user.members[src.userId] = (await deps.getMemberName?.(src)) || 'สมาชิก';
        } catch {
          user.members[src.userId] = 'สมาชิก';
        }
      }
      sess.by = user.members[src.userId];
    }
    let messages = [];
    try {
      if (event.type === 'follow') {
        const ctx = ctxFor(user);
        const setup = ctx.links.view ? ui.onboardMessage(ctx) : ui.setupMessage('cycle', user);
        messages = [ui.welcomeMessage(user.name, ctx), ...(user.settings.onboarded ? [] : [setup])];
      } else if (event.type === 'join') {
        messages = [ui.groupWelcomeMessage(ctxFor(user))];
      } else if (event.type === 'postback') {
        messages = await handlePostback(user, event.postback?.data || '');
      } else if (event.type === 'message') {
        const m = event.message;
        if (m.type === 'text') messages = await handleText(user, m.text, sess);
        else if (m.type === 'image') messages = await handleImage(user, event, sess);
        else if (m.type === 'audio') messages = await handleAudio(user, event, sess);
        else if (m.type === 'file') messages = await handleFile(user, event, sess);
        else if (m.type === 'sticker' && !isGroup) messages = [ui.textMsg('น่ารักกก 😆 พิมพ์ "ข้าว 50" เพื่อจดรายจ่าย หรือ "สรุป" ดูยอดวันนี้ได้เลย')];
      }
    } catch (e) {
      console.error('handleEvent error', e);
      messages = [ui.textMsg('ขอโทษที เกิดข้อผิดพลาดนิดหน่อย ลองใหม่อีกครั้งนะ 🙏')];
    }
    if (user._wipe) {
      const mode = user._wipe;
      delete user._wipe;
      await deps.files?.deletePrefix?.(ops.filesPrefix(user.id)).catch((e) => console.error('delete files failed', e.message));
      if (mode === 'all' && deps.store.delete) {
        await deps.store.delete(user.id);
        await deps.unlinkMenu?.(user.id).catch(() => {}); // กลับไปเห็นเมนูฉบับเริ่มต้น
        return { userId: ledgerId, messages };
      }
    }
    // ผู้ใช้ใหม่เห็นริชเมนูฉบับเริ่มต้น พอตั้งค่าเสร็จ/เริ่มจด → เปลี่ยนเป็นฉบับใช้งาน
    if (deps.linkMenu && ops.readyForMainMenu(user)) await deps.linkMenu(user).catch(() => false);
    await deps.store.save(user);
    return { userId: ledgerId, messages: messages.slice(0, 5) };
  }

  return { handleEvent, loadUser };
}

/** ข้อความเตือนรายวัน (ใช้กับ scheduler) */
export function reminderMessage(user, now = new Date()) {
  const s = ops.summaryFor(user, 'today', now);
  const text = s.count
    ? `⏰ สรุปก่อนนอน: วันนี้จ่ายไป ${money(s.expense)} (${s.count} รายการ)\nมีอะไรลืมจดอีกไหม? พิมพ์มาได้เลย`
    : '⏰ วันนี้ยังไม่ได้จดอะไรเลยนะ ใช้เงินไปกับอะไรบ้าง? พิมพ์มาได้เลย เช่น "ข้าว 50"';
  return ui.textMsg(
    text,
    ui.quickReplies([
      { label: '📊 สรุปวันนี้', text: 'สรุปวันนี้' },
      { label: '🙅 วันนี้ไม่ได้ใช้เงิน', text: 'วันนี้ไม่ได้ใช้เงิน' },
    ])
  );
}

/** ข้อความในกลุ่มที่ "หน้าตาเหมือนรายการเงิน" เช่น "ข้าว 50", "+ค่าขนม 100", "50 ค่ารถ" (ทุกบรรทัด) */
export function looksLikeGroupEntry(text) {
  const lines = String(text).split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length || lines.length > 10) return false;
  const AMT = '[\\d,]+(?:\\.\\d{1,2})?\\s*(?:[kK](?![a-zA-Z+])|บาท|บ\\.|฿)?';
  const a = new RegExp(`^[+\\-]?\\s*[^\\d\\n]{1,40}?\\s*${AMT}$`);
  const b = new RegExp(`^${AMT}\\s+[^\\d\\n]{1,40}$`);
  return lines.every((l) => (a.test(l) || b.test(l)) && !notMoney(l));
}

// ตัวเลขที่ไม่ใช่เงิน (คุยกันในกลุ่ม เช่น "ห้อง 302" "ซอย 15" "น้ำหนัก 65") — แต่ "ค่าห้อง 4500" ยังจด
const NOT_MONEY = /(?<!ค่า)(ห้อง|ชั้น|เกรด|เลขที่|ซอย|หมู่|น้ำหนัก|ส่วนสูง|อายุ|เบอร์|โทร|รหัส|คะแนน|ข้อที่|หน้าที่|ไซส์|size|องศา|กิโลเมตร|กม\.?|ครั้งที่|รอบที่|ที่นั่ง|โต๊ะ|ชานชาลา|ประตู|เลขบัญชี|otp|ปีที่|ตึก|อาคาร)/i;
const notMoney = (line) => !/(บาท|บ\.|฿)/.test(line) && NOT_MONEY.test(line);

/** ถึงเวลาส่งรายงานประจำรอบหรือยัง (วันแรกของรอบ หลัง 09:00 และยังไม่เคยส่งรอบนี้) */
export function monthlyReportDue(user, now = new Date()) {
  if (!user.settings.monthlyReport || !user.txs.length) return null;
  const cur = rangeFor('month', now, user.settings.cycleStartDay);
  if (todayStr(now) !== cur.from || timeStr(now) < '09:00' || user.settings.lastReport === cur.from) return null;
  return shiftCycle(cur, -1, user.settings.cycleStartDay);
}

/** รายงานสรุปรอบที่แล้ว (ใช้กับ scheduler) */
export function monthlyReportMessages(user, cycle, ctx) {
  const txs = ops.txInRange(user, cycle.from, cycle.to);
  const s = { range: { ...cycle, label: `รอบ ${cycle.label}` }, txs, ...ops.summarize(txs) };
  return [ui.textMsg(`📬 รายงานประจำเดือนมาแล้ว! รอบ ${cycle.label}\nใช้ไป ${money(s.expense)} · รับ ${money(s.income)} · คงเหลือ ${money(s.net, { sign: true })}`), ui.summaryMessage(s, ctx)];
}
