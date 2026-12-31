// แปลงข้อความแชทภาษาไทยเป็นรายการรายรับ-รายจ่าย
// ตัวอย่างที่รองรับ:
//   "ข้าวมันไก่ 50"            "กาแฟ 45 ขนม 30"         "50 ค่ารถ"
//   "+เงินเดือน 25,000"         "รับ ขายของ 1.2k"        "เมื่อวาน แท็กซี่ 120"
//   "12/10 ค่าไฟ 850"           "ชาบู 459 บาท บัตร"      (หลายบรรทัด = หลายรายการ)
import { guessCategory, guessWallet } from './categories.js';
import { guessAccount, SPENDABLE } from './accounts.js';
import { todayStr, addDays } from './dates.js';

const AMOUNT_RE = /(?<![a-zA-Z\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k|K|พัน|หมื่น)?(?![\d/:a-zA-Z])/g;
const DATE_NUM_RE = /(?<![\d.])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\d])/;
const TIME_RE = /\b\d{1,2}[:.]\d{2}\s*(น\.|นาฬิกา)?/g;
const CURRENCY_RE = /(บาท|บ\.|฿|thb)/gi;
const INCOME_PREFIX_RE = /^\s*(\+|รับ\s|รายรับ|ได้รับ|income\b)/i;
const EXPENSE_PREFIX_RE = /^\s*(-|จ่าย\s|รายจ่าย|expense\b)/i;
const WALLET_STRIP_RE = /(บัตรเครดิต|รูดบัตร|เงินสด|จ่ายสด|โอนจ่าย|สแกนจ่าย|พร้อมเพย์)/g;

function toAmount(intPart, dec, mult) {
  let n = Number(intPart.replace(/,/g, '') + (dec ? `.${dec}` : ''));
  if (mult === 'k' || mult === 'K' || mult === 'พัน') n *= 1000;
  if (mult === 'หมื่น') n *= 10000;
  return Math.round(n * 100) / 100;
}

// ชื่อเดือนไทย (ย่อ/เต็ม) สำหรับจดย้อนหลัง เช่น "15 ก.ย. ค่าไฟ 850"
const TH_MONTH_WORDS = [
  ['มค', 'มกรา', 'มกราคม'], ['กพ', 'กุมภา', 'กุมภาพันธ์'], ['มีค', 'มีนา', 'มีนาคม'], ['เมย', 'เมษา', 'เมษายน'],
  ['พค', 'พฤษภา', 'พฤษภาคม'], ['มิย', 'มิถุนา', 'มิถุนายน'], ['กค', 'กรกฎา', 'กรกฎาคม'], ['สค', 'สิงหา', 'สิงหาคม'],
  ['กย', 'กันยา', 'กันยายน'], ['ตค', 'ตุลา', 'ตุลาคม'], ['พย', 'พฤศจิกา', 'พฤศจิกายน'], ['ธค', 'ธันวา', 'ธันวาคม'],
];
const TH_MONTH_RE = new RegExp(
  `(?<![\\d.])(\\d{1,2})\\s*(${TH_MONTH_WORDS.flat()
    .sort((a, b) => b.length - a.length)
    .map((w) => (w.length === 2 || w === 'มีค' || w === 'เมย' || w === 'มิย' ? [...w].join('\\.?') + '\\.?' : w))
    .join('|')})(?:\\s*(\\d{2,4})(?![\\d,.]*\\s*(?:บาท|฿)))?(?=\\s|$)`
);

/** ดึงวันที่ออกจากข้อความ คืน { date, rest } */
export function extractDate(text, now = new Date()) {
  const today = todayStr(now);
  let rest = text;
  let date = null;
  const rel = [
    ['เมื่อวานซืน', -2],
    ['เมื่อวาน', -1],
    ['วันนี้', 0],
  ];
  for (const [word, offset] of rel) {
    if (rest.includes(word)) {
      date = addDays(today, offset);
      rest = rest.replace(word, ' ');
      break;
    }
  }
  // "15 ก.ย." / "15 กันยายน 68" → แปลงเป็น 15/9/68 ก่อน
  rest = rest.replace(TH_MONTH_RE, (all, d, mon, y) => {
    const mo = TH_MONTH_WORDS.findIndex((ws) => ws.some((w) => mon.replace(/\./g, '') === w)) + 1;
    return mo ? ` ${d}/${mo}${y ? `/${y}` : ''} ` : all;
  });
  const m = rest.match(DATE_NUM_RE);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) {
      let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
      if (y < 100) y += y > 50 ? 2500 : 2000; // 69 -> 2569 (พ.ศ.), 26 -> 2026
      if (y > 2400) y -= 543;
      let candidate = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      // ไม่ระบุปีแล้ววันที่อยู่ในอนาคต = หมายถึงปีที่แล้ว
      if (!m[3] && candidate > today) candidate = `${y - 1}${candidate.slice(4)}`;
      date = candidate;
      rest = rest.replace(m[0], ' ');
    }
  }
  return { date, rest };
}

function cleanNote(s) {
  return s
    .replace(CURRENCY_RE, ' ')
    .replace(WALLET_STRIP_RE, ' ')
    .replace(INCOME_PREFIX_RE, ' ')
    .replace(EXPENSE_PREFIX_RE, ' ')
    .replace(/[+=:,]/g, ' ')
    .replace(/^\s*[-–]\s*/, '')
    .replace(/\s+/g, ' ')
    .replace(/(\S+)( \1)+/g, '$1')
    .trim();
}

/**
 * แยก 1 บรรทัดออกเป็นหลายรายการ "กาแฟ 45 ขนม 30" -> [กาแฟ 45, ขนม 30]
 * ข้อความก่อนตัวเลขคือชื่อรายการ ถ้าไม่มี ใช้ข้อความหลังตัวเลขแทน ("50 ค่ารถ")
 */
function splitLine(line) {
  const matches = [...line.matchAll(AMOUNT_RE)];
  if (!matches.length) return [];
  // "89 บาท อาหาร KFC-12331 (PT RATCHADA)" = ยอดขึ้นต้นบรรทัดพร้อมหน่วยเงิน → ที่เหลือทั้งหมดคือชื่อรายการ
  // (ตัวเลขในชื่อร้าน เช่น 3044, 365, 12331 ไม่ใช่ยอดอีกรายการ) ยกเว้นมียอดที่มีหน่วยเงินอีกในบรรทัด
  const first = matches[0];
  const unit = /^\s*(บาท|บ\.|฿|thb)/i;
  const lead = line.slice(0, first.index).replace(/[฿\s-]/g, '') === '';
  const afterFirst = line.slice(first.index + first[0].length);
  if (lead && matches.length > 1 && (unit.test(afterFirst) || /฿\s*$/.test(line.slice(0, first.index)))) {
    const moreMoney = matches.slice(1).some((m) => unit.test(line.slice(m.index + m[0].length)) || /฿\s*$/.test(line.slice(0, m.index)));
    if (!moreMoney) return [{ note: cleanNote(afterFirst), amount: toAmount(first[1], first[2], first[3]) }];
  }
  const out = [];
  let cursor = 0;
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const before = line.slice(cursor, m.index);
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : line.length;
    let note = cleanNote(before);
    let end = m.index + m[0].length;
    if (!note) {
      const after = line.slice(end, nextStart);
      // ถ้าหลังตัวเลขมีข้อความ และรายการถัดไปมีชื่อของตัวเองอยู่แล้ว ก็ยืมได้
      note = cleanNote(after);
      if (note) end = nextStart;
    }
    out.push({ note, amount: toAmount(m[1], m[2], m[3]) });
    cursor = end;
  }
  // ข้อความท้ายที่เหลือ (เช่น "ชาบู 459 บาท") ถูกตัดไปแล้วใน cleanNote; ถ้ารายการสุดท้ายไม่มีชื่อให้ใช้ส่วนท้าย
  const tail = cleanNote(line.slice(cursor));
  if (tail && out.length && !out[out.length - 1].note) out[out.length - 1].note = tail;
  return out;
}


/**
 * บรรทัดแบบตาราง/งบรายเดือนที่ก๊อปมาจาก Sheets/Notes:
 *   "Internet\t(KTB)\t-฿400.00"  "ROOM (BKK) -฿3,401.00"  "Salary\t(BKK)\t฿61,425.00"
 * ยอดอยู่ท้ายบรรทัด (มี ฿ หรือเครื่องหมาย +/-) · ในวงเล็บ/คอลัมน์กลาง = บัญชี · เลขอื่นในชื่อ เช่น "(13)" ไม่ใช่ยอด
 */
const SHEET_RE = /^(.*?)[\s\t]*([-−–+]?)[\s]*(฿|thb\s*)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(บาท|฿|thb)?\s*$/i;
export function sheetLine(line) {
  const m = String(line).match(SHEET_RE);
  if (!m || !m[1].trim()) return null;
  const tabbed = /\t/.test(line);
  // แบบไม่มีแท็บ: "ชื่อ (บัญชี) -400" หรือ "ชื่อ -฿400" (ต้องมีวงเล็บ+เครื่องหมาย หรือ ฿ คู่กับอย่างใดอย่างหนึ่ง)
  const paren = /\)\s*$/.test(m[1]);
  if (!tabbed && !((m[3] && (m[2] || paren)) || (m[2] && paren))) return null;
  let name = m[1];
  let acc = '';
  if (tabbed) {
    const cols = m[1].split(/\t+/).map((c) => c.trim()).filter(Boolean);
    name = cols[0] || '';
    acc = cols.slice(1).join(' ');
  } else {
    const p = m[1].match(/^(.*?)\s*\(([^)]*)\)\s*$/);
    if (p) [name, acc] = [p[1], p[2]];
  }
  acc = acc.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
  const amount = Number(m[4].replace(/,/g, ''));
  if (!(amount > 0) || !name.trim()) return null;
  return { name: name.trim(), acc, amount, sign: m[2] ? (m[2] === '+' ? '+' : '-') : '' };
}

const CARD_PAY_RE = /credit\s*card|บัตรเครดิต|บัตร|card/i;
const MOVE_WORDS_RE = /โอนเงิน|โอน|เก็บเงิน|เก็บ|ออมเงิน|ออม|ย้ายเงิน|ย้าย|เติมเงิน|เติม|ฝาก|save|saving|transfer|เข้า|ไป/gi;

/** บรรทัดตาราง → รายการ หรือการโอน (จ่ายบัตร/จ่ายหนี้/ย้ายเงินเข้าบัญชีเก็บ ไม่นับเป็นรายจ่าย) */
function sheetItem(row, ctx) {
  const { accounts, defaultWallet, incomeWallet, customKeywords, user, date, income } = ctx;
  const all = (accounts || []).filter((a) => !a.archived);
  const strict = (text, types, not) => (text ? guessAccount(text, all.filter((a) => a.id !== not), { strict: true, types }) : null);
  // คอลัมน์บัญชี อาจมีสองบัญชี เช่น "KTB กยศ" = จ่ายจาก KTB เข้าหนี้ กยศ
  const accSpend = strict(row.acc, SPENDABLE);
  // บัญชีที่สองในคอลัมน์ (หลังตัดชื่อบัญชีแรกออก) เท่านั้นที่นับเป็นหนี้/บัตรปลายทาง: "(KTB)" ไม่ใช่บัตร "KTB credit card"
  const accRest = accSpend?.word ? row.acc.toLowerCase().replace(accSpend.word, ' ').trim() : accSpend ? '' : row.acc;
  const accDebt = strict(accRest, ['loan', 'card'], accSpend?.id);
  const typeOf = (id) => all.find((a) => a.id === id)?.type;
  let type = row.sign === '-' ? 'expense' : row.sign === '+' || income ? 'income' : null;
  const guess = guessCategory(row.name, customKeywords, user);
  if (!type) type = guess?.type || 'expense';
  if (type === 'expense') {
    // ชื่อรายการเป็นบัญชีของเรา: บัตร/หนี้ → จ่ายหนี้ · ธนาคาร/วอลเล็ท/ลงทุน (ไม่มีคำอื่น) → โอนเก็บ
    // ชื่อพูดถึงบัตร ("KTC credit card") → หาเฉพาะในบัตร โดยตัดคำว่า credit card ออกก่อน (ไม่งั้นชนกับบัตรใบอื่น)
    const cardName = CARD_PAY_RE.test(row.name) ? strict(row.name.replace(CARD_PAY_RE, ' ').trim(), ['card']) : null;
    // พูดถึงบัตรแต่ไม่มีบัตรใบนั้นในแอป → ไม่เดาเป็นบัญชีธนาคารชื่อคล้ายกัน ("KTB credit card" ≠ บัญชีกรุงไทย)
    const named = cardName || strict(row.name, CARD_PAY_RE.test(row.name) ? ['loan'] : ['loan', 'bank', 'ewallet', 'invest']);
    const payWords = /จ่ายหนี้|ชำระหนี้|จ่าย|ชำระ|ผ่อน|คืน/;
    let to = accDebt?.id || null;
    if (!to && named) {
      const t = typeOf(named.id);
      const left = row.name.toLowerCase().replace(named.word || '', ' ').replace(MOVE_WORDS_RE, ' ').replace(CARD_PAY_RE, ' ').replace(/[()\d#.,:-]/g, ' ').trim();
      // บัตร/หนี้ = จ่ายหนี้ · บัญชีเงินฝาก = โอนเก็บ (ต้องไม่มีคำอื่นและไม่ใช่ "จ่าย…")
      if (t === 'card' || t === 'loan' || (!left && !payWords.test(row.name))) to = named.id;
    }
    // "KTC credit card | KTC" = จ่ายบัตร KTC (คอลัมน์บัญชีคือตัวบัตรเอง) → จ่ายจากบัญชีรับเงิน
    let from = accSpend?.id || null;
    if (to && (!from || from === to || typeOf(from) === 'card')) from = typeOf(incomeWallet) && incomeWallet !== to ? incomeWallet : all.find((a) => ['bank', 'ewallet'].includes(a.type) && a.id !== to)?.id;
    if (to && from && from !== to) {
      return { transfer: true, from, to, amount: row.amount, date, note: row.name };
    }
  }
  let categoryId = guess && guess.type === type ? guess.id : type === 'income' ? 'other_income' : 'other';
  // จ่ายบัตร/จ่ายหนี้ที่ไม่ได้เพิ่มบัตร/หนี้ไว้ในแอป → นับเป็นรายจ่ายหมวดผ่อนชำระ
  if (type === 'expense' && categoryId === 'other' && (/จ่ายหนี้|ชำระหนี้|ผ่อน|กยศ/.test(row.name) || CARD_PAY_RE.test(row.name))) categoryId = 'installment';
  const wallet = accSpend?.id || (type === 'income' ? incomeWallet : defaultWallet);
  return { note: cleanNote(row.name.replace(/\(\s*\)/g, ' ')) || (type === 'income' ? 'รายรับ' : 'รายจ่าย'), amount: row.amount, type, categoryId, date, wallet };
}

/**
 * parseEntries(text, { now, customKeywords, defaultWallet, incomeWallet, accounts })
 * accounts = กระเป๋าเงินของผู้ใช้ ใช้เดาบัญชีจากคำในข้อความ เช่น "ข้าว 50 กสิกร"
 * คืน { items: [{ note, amount, type, categoryId, date, wallet }], unparsed: [lines] }
 */
export function parseEntries(text, opts = {}) {
  const { now = new Date(), customKeywords = {}, defaultWallet = 'cash', accounts = null, incomeWallet = defaultWallet } = opts;
  const lines = String(text)
    .split(/\n|;/)
    .map((l) => l.trim())
    .filter(Boolean);
  const items = [];
  const unparsed = [];
  const today = todayStr(now);

  // วันที่ที่บรรทัดแรกระบุไว้ (เช่น "เมื่อวาน" บรรทัดเดียว) ใช้กับบรรทัดถัดไปด้วย
  // startDate = วันที่ที่ส่งมาเป็นข้อความก่อนหน้า (ส่ง "วันที่ 19/11/26" แยกข้อความ)
  let carryDate = opts.startDate || null;
  // ข้อความแบบตาราง: มีอย่างน้อยหนึ่งบรรทัดที่อ่านเป็นแถวได้ · มีแถวติดลบ = แถวไม่มีเครื่องหมายคือรายรับ (เช่น Salary ฿61,425)
  const rows = lines.map((l) => sheetLine(extractDate(l, now).rest));
  const sheetMode = rows.some((r) => r && (r.acc || r.sign));
  const sheetNeg = rows.some((r) => r?.sign === '-');
  // วันที่บรรทัดท้ายสุดที่ยังไม่มีรายการตามมา → ให้บอทจำไว้ใช้กับข้อความถัดไป
  let trailingDate = null;
  for (const raw of lines) {
    const { date, rest } = extractDate(raw, now);
    const lineDate = date || carryDate || today;
    if (date && !AMOUNT_RE.test(rest)) {
      carryDate = date;
      trailingDate = date;
      AMOUNT_RE.lastIndex = 0;
      continue;
    }
    trailingDate = null;
    // บรรทัดแบบตาราง (ชื่อ | บัญชี | -฿ยอด) อ่านแยก: ไม่ให้เลขในชื่อ เช่น "(13)" กลายเป็นรายการ
    const row = sheetMode ? sheetLine(rest) : null;
    if (row) {
      const it = sheetItem(row, { accounts, defaultWallet, incomeWallet, customKeywords, user: opts.user, date: lineDate, income: row.sign === '' && sheetNeg });
      if (it) {
        items.push(it);
        continue;
      }
    }
    AMOUNT_RE.lastIndex = 0;
    const withoutTime = rest.replace(TIME_RE, ' ').replace(/7-?(11|eleven)/gi, 'เซเว่น');
    const isIncome = INCOME_PREFIX_RE.test(withoutTime);
    const isExpense = EXPENSE_PREFIX_RE.test(withoutTime);
    let wallet = defaultWallet;
    let named = false;
    let line = withoutTime;
    if (accounts) {
      const hit = guessAccount(withoutTime, accounts, { defaultWallet, types: SPENDABLE, prefer: opts.prefer });
      if (hit) wallet = hit.id;
      named = !!hit;
      // ตัดชื่อบัญชีออกจากชื่อรายการ: "ข้าว 50 กสิกร" → "ข้าว"
      if (hit?.word) line = line.replace(new RegExp(hit.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
    } else {
      named = !!guessWallet(withoutTime);
      wallet = guessWallet(withoutTime) || defaultWallet;
    }
    // บรรทัดที่มีชื่อบัญชีของเรา 2 บัญชีและไม่มีชื่อรายการอื่น = โอนระหว่างบัญชี
    // เช่น "23/11 100 บาท Plus ทรู่มันนี้" → โอนจาก K+ PLUS (ชื่อแรก) ไป TrueMoney (ชื่อหลัง)
    let move = null;
    if (accounts) {
      const allTypes = ['bank', 'ewallet', 'cash', 'card', 'loan', 'receivable'];
      const lower = withoutTime.toLowerCase();
      const a1 = guessAccount(lower, accounts, { strict: true, types: allTypes });
      const a2 = a1?.word ? guessAccount(lower.replace(a1.word, ' '), accounts, { strict: true, types: allTypes }) : null;
      if (a1 && a2 && a1.id !== a2.id && a2.word) {
        const left = cleanNote(lower.replace(a1.word, ' ').replace(a2.word, ' ').replace(AMOUNT_RE, ' ').replace(/โอนเงิน|โอน|เติมเงิน|เติม|ย้ายเงิน|จาก|เข้า|ไปยัง|ไป|ให้|→|->/g, ' '));
        AMOUNT_RE.lastIndex = 0;
        if (!left) {
          const [f, t] = lower.indexOf(a1.word) < lower.indexOf(a2.word) ? [a1, a2] : [a2, a1];
          move = { from: f.id, to: t.id, fromWord: f.word, toWord: t.word };
        }
      }
    }
    const parts = splitLine(move ? withoutTime.replace(/[^\d.,\s]+/g, ' ') : line);
    if (!parts.length) {
      unparsed.push(raw);
      continue;
    }
    for (const p of parts) {
      if (!(p.amount > 0) || p.amount > 100_000_000) continue;
      if (move) {
        items.push({ transfer: true, from: move.from, to: move.to, amount: p.amount, date: lineDate, note: `${move.fromWord} → ${move.toWord}` });
        continue;
      }
      const guess = guessCategory(p.note || line, customKeywords, opts.user);
      let type = guess ? guess.type : 'expense';
      if (isIncome) type = 'income';
      if (isExpense) type = 'expense';
      let categoryId = guess && guess.type === type ? guess.id : type === 'income' ? 'other_income' : 'other';
      items.push({
        note: p.note || (type === 'income' ? 'รายรับ' : 'รายจ่าย'),
        amount: p.amount,
        type,
        categoryId,
        date: lineDate,
        // รายรับที่ไม่ได้บอกบัญชี → เข้าบัญชีรับเงินตั้งต้น (ธนาคาร)
        wallet: type === 'income' && !named ? incomeWallet : wallet,
      });
    }
  }
  return { items, unparsed, trailingDate };
}

/** แค่เช็คว่าข้อความน่าจะเป็นการจดเงิน (มีตัวเลข) */
export function looksLikeEntry(text) {
  AMOUNT_RE.lastIndex = 0;
  const ok = AMOUNT_RE.test(text);
  AMOUNT_RE.lastIndex = 0;
  return ok;
}
