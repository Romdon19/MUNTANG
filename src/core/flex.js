// ข้อความ Flex Message ของ "หมุนตังค์" — โครงแบบป้านวล (หัวการ์ดมีมาสคอตแอบมอง · แท็กประเภท · ปุ่มแก้/ลบ · แถบงบหมวด · คอมเมนต์มาสคอต)
// ในโทนแบรนด์: เหลืองโลโก้ + ดำ บนการ์ดขาวสะอาด
import { getCategory, categoriesOf, CATEGORY_MAP } from './categories.js';
import { decorate, ACCOUNT_TYPES, SPENDABLE } from './accounts.js';
import { money, pct, truncate } from './format.js';
import { thaiDate } from './dates.js';
import { moodFor } from './mood.js';

export const C = {
  // มินิมอล: การ์ดขาว ตัวหนังสือดำ เหลืองหมุนตังค์เฉพาะปุ่มหลักและแถบความคืบหน้า
  ink: '#141414',
  head: '#FFFFFF',
  gold: '#FFC400',
  goldText: '#141414',
  tint: '#F4F2ED',
  mint: '#F4F2ED',
  chip: '#F4F2ED',
  card: '#FFFFFF',
  line: '#EEEBE5',
  track: '#EFEDE7',
  muted: '#8A867C',
  red: '#D63C3C',
  redTint: '#FBEEED',
  amber: '#C98A00',
  green: '#1D8A4C',
};

// ---------- primitives ----------
const text = (t, o = {}) => ({ type: 'text', text: String(t === '' || t == null ? ' ' : t), color: C.ink, size: 'sm', wrap: true, ...o });
const box = (layout, contents, o = {}) => ({ type: 'box', layout, contents, ...o });
const sep = (o = {}) => ({ type: 'separator', color: C.line, margin: 'md', ...o });
// ปุ่มหลัก: พื้นเหลือง ตัวหนังสือดำ (style secondary ใน LINE = ตัวหนังสือสีดำ)
const btn = (label, action, o = {}) => ({ type: 'button', height: 'sm', style: 'secondary', color: C.gold, action: { label: truncate(label, 40), ...action }, ...o });
const postback = (data, displayText) => ({ type: 'postback', data, ...(displayText ? { displayText } : {}) });
const msg = (t) => ({ type: 'message', text: t });
const uri = (u) => ({ type: 'uri', uri: u });

/** แถบความคืบหน้าบางๆ แบบป้านวล */
function bar(p, color = C.gold, height = 4) {
  const w = Math.max(3, Math.min(100, Math.round((p || 0) * 100)));
  return box('vertical', [box('vertical', [{ type: 'filler' }], { width: `${w}%`, backgroundColor: color, height: `${height}px`, cornerRadius: `${height / 2}px` })], {
    backgroundColor: C.track,
    height: `${height}px`,
    cornerRadius: `${height / 2}px`,
    margin: 'sm',
  });
}

const budgetColor = (p) => (p >= 1 ? C.red : p >= 0.8 ? C.amber : C.gold);

/** ป้ายเล็กมุมโค้ง เช่น [รายจ่าย] */
function tag(label, bg = C.chip, color = C.ink) {
  return box('vertical', [text(label, { size: 'xxs', color, weight: 'bold', wrap: false })], {
    flex: 0,
    backgroundColor: bg,
    cornerRadius: '10px',
    paddingStart: '8px',
    paddingEnd: '8px',
    paddingTop: '2px',
    paddingBottom: '2px',
  });
}

/** ปุ่มไอคอนสี่เหลี่ยมเล็ก (แก้ไข / ลบ) */
function iconBtn(icon, action, bg = C.chip, color = C.ink) {
  return box('vertical', [text(icon, { size: 'sm', align: 'center', color, weight: 'bold' })], {
    flex: 0,
    width: '30px',
    height: '30px',
    cornerRadius: '8px',
    backgroundColor: bg,
    justifyContent: 'center',
    margin: 'sm',
    action,
  });
}

/** หัวการ์ดสีเหลืองโลโก้ มีโลโก้นายหัวหมุนเต็มรูปอยู่ด้านขวา */
function header(title, subtitle, ctx) {
  const contents = [
    box('vertical', [text(title, { weight: 'bold', size: 'md' }), ...(subtitle ? [text(subtitle, { color: C.muted, size: 'xxs', margin: 'xs' })] : [])], {
      flex: 1,
      justifyContent: 'center',
    }),
  ];
  if (ctx?.logoUrl) {
    contents.push(
      box('vertical', [{ type: 'image', url: ctx.logoUrl, size: 'full', aspectRatio: '1:1', aspectMode: 'cover' }], {
        flex: 0,
        width: '36px',
        height: '36px',
        cornerRadius: '18px',
      })
    );
  }
  return box('horizontal', contents, { backgroundColor: C.head, paddingAll: 'lg', paddingBottom: 'md', alignItems: 'center', spacing: 'md', borderWidth: 'none' });
}

function bubble({ title, subtitle, body, footer, ctx, size = 'mega' }) {
  const b = {
    type: 'bubble',
    size,
    header: header(title, subtitle, ctx),
    body: box('vertical', body, { backgroundColor: C.card, paddingAll: 'lg', paddingTop: 'sm', spacing: 'sm' }),
    styles: { header: { backgroundColor: C.head }, body: { backgroundColor: C.card }, footer: { backgroundColor: C.card } },
  };
  if (footer?.length) b.footer = box('vertical', footer, { backgroundColor: C.card, paddingAll: 'md', paddingTop: 'none', spacing: 'sm' });
  return b;
}

export function flex(altText, contents, quickReply) {
  const m = { type: 'flex', altText: truncate(altText, 380), contents };
  if (quickReply) m.quickReply = quickReply;
  return m;
}

export function textMsg(t, quickReply) {
  const m = { type: 'text', text: t };
  if (quickReply) m.quickReply = quickReply;
  return m;
}

/** items: { label, text } | { label, data, displayText } | { label, uri } | { label, camera: true } | { label, cameraRoll: true } */
export function quickReplies(items) {
  return {
    // LINE รับ data ของปุ่มได้ไม่เกิน 300 ตัวอักษร (เกินแล้วทั้งข้อความส่งไม่ได้) → ตัดปุ่มนั้นทิ้ง
    items: items.filter((it) => !it.data || it.data.length <= 300).slice(0, 13).map((it) => ({
      type: 'action',
      action: it.camera
        ? { type: 'camera', label: truncate(it.label, 20) }
        : it.cameraRoll
          ? { type: 'cameraRoll', label: truncate(it.label, 20) }
          : it.data
            ? { type: 'postback', label: truncate(it.label, 20), data: it.data, displayText: it.displayText || it.label }
            : it.uri
              ? { type: 'uri', label: truncate(it.label, 20), uri: it.uri }
              : { type: 'message', label: truncate(it.label, 20), text: it.text || it.label },
    })),
  };
}

const row = (left, right, o = {}) =>
  box('horizontal', [text(left, { color: C.muted, flex: 3, ...(o.leftStyle || {}) }), text(right, { align: 'end', flex: 4, weight: 'bold', ...(o.rightStyle || {}) })], {
    margin: o.margin || 'sm',
  });

/** หน้าตาบัญชีของรายการ (ชื่อ สี emoji) จากรายการบัญชีของผู้ใช้ */
function walletOf(id, accounts) {
  const a = (accounts || []).find((x) => x.id === id);
  if (a) return a.emoji && a.color ? a : decorate(a);
  return ACCOUNT_TYPES[id] ? decorate({ id, type: id }) : { id, name: '', short: '', emoji: '', color: C.muted };
}

function txRow(t, { withDate = false, deletable = false, accounts, ctx } = {}) {
  const cat = getCategory(t.categoryId, ctx);
  const isInc = t.type === 'income';
  const contents = [
    box('vertical', [text(cat.emoji, { size: 'md', align: 'center' })], {
      flex: 0,
      width: '34px',
      height: '34px',
      cornerRadius: '10px',
      backgroundColor: isInc ? C.mint : C.tint,
      justifyContent: 'center',
    }),
    box(
      'vertical',
      [
        text(truncate(t.note, 28), { size: 'sm', weight: 'bold' }),
        text(`${cat.name}${withDate ? ` · ${thaiDate(t.date, { year: false })}` : ''} · ${t.by ? `โดย ${t.by}` : walletOf(t.wallet, accounts).name}${t.attachment ? ' · 📎' : ''}`, { size: 'xxs', color: C.muted }),
      ],
      { flex: 5, paddingStart: 'md' }
    ),
    text(money(isInc ? t.amount : -t.amount, { sign: true }), { flex: 3, align: 'end', weight: 'bold', color: isInc ? C.green : C.ink, gravity: 'center' }),
  ];
  if (deletable) contents.push(iconBtn('✕', postback(`action=del&id=${t.id}`, `ลบ ${truncate(t.note, 15)}`), C.redTint, C.red));
  return box('horizontal', contents, { margin: 'md', alignItems: 'center' });
}

// ---------- การ์ด "จดสำเร็จ" ----------
const timeOf = (t) => {
  const d = new Date(new Date(t.createdAt).getTime() + 7 * 3600e3);
  return d.toISOString().slice(11, 16);
};

/** คำพูดนายหัวหมุนหลังจด: ดูงบหมวดก่อน แล้วค่อยดูงบรวม */
export function mascotComment(info, tx, ctx) {
  const cs = info.catStatus?.[tx.categoryId];
  const cat = getCategory(tx.categoryId, ctx);
  if (tx.type === 'expense' && cs?.limit) {
    const p = cs.spent / cs.limit;
    if (p >= 1) return `หมวด${cat.name} ทะลุงบมา ${Math.round((p - 1) * 100)}% แล้ว หัวหมุนติ้วเลย 🌀`;
    if (p >= 0.8) return `หมวด${cat.name} ใช้ไป ${Math.round(p * 100)}% แล้ว เริ่มหัวหมุนนิดๆ 😵‍💫`;
  }
  if (tx.type === 'income') return `เงินหมุนเข้ามาแล้ว ${money(tx.amount)} เก็บไว้ดีๆ น้า 🪙`;
  const m = moodFor(info.budget);
  return m.level === 'idle' ? `วันนี้ใช้ไป ${money(info.todayExpense)} แล้ว ตั้งงบไว้ด้วยนะ หัวจะได้ไม่หมุน 🙂` : `${m.title} ${m.face} ${m.line}`;
}

/** ทอง/ลงทุน: "ต้นทุน ฿x · มูลค่า ฿y (+฿z)" */
export function investLine(a) {
  const w = a.weight ? ` · ${a.weight} กรัม` : '';
  if (a.value == null && a.worth === a.balance) return `ต้นทุน ${money(a.balance)}${w}`;
  return `ต้นทุน ${money(a.balance)} · มูลค่า ${money(a.worth)} (${a.gain >= 0 ? '+' : ''}${money(a.gain)})${w}`;
}

/** บรรทัดยอดของบัญชี: "คงเหลือ ฿x" หรือบัตร "ใช้ไป ฿x / วงเงิน ฿y" */
export function balanceText(a) {
  if (!a) return '';
  if (a.type === 'loan') return `ค้างจ่าย ${money(a.used)}${a.monthlyPayment ? ` · ผ่อน ${money(a.monthlyPayment)}/เดือน` : ''}${a.installments ? ` · งวด ${a.paidInstallments}/${a.installments}` : a.monthsLeft ? ` · อีก ${a.monthsLeft} งวด` : ''}`;
  if (a.type === 'receivable') return `ค้างรับ ${money(a.balance)}`;
  if (a.type === 'invest') return investLine(a);
  if (a.type === 'card') {
    if (!a.known) return `รอบนี้รูดไป ${money(a.spent || 0)}`;
    const inst = a.instOwed ? ` · ผ่อน ${money(a.instOwed)}` : '';
    return a.limit ? `รูดค้าง ${money(a.used)}${inst} · วงเงินเหลือ ${money(a.available)}` : `ยอดค้างจ่าย ${money(a.used)}${inst}`;
  }
  if (a.estimated) return `คงเหลือ ${money(a.balance)} (จากรายการที่จด)`;
  return a.known ? `คงเหลือ ${money(a.balance)}` : `รอบนี้ใช้ไป ${money(a.spent || 0)} (ยังไม่ได้ตั้งยอด)`;
}

/** ชิปเลือกบัญชีใต้การ์ดจดสำเร็จ: 3 บัญชีที่น่าจะใช้ + ปุ่ม "อื่นๆ" ถ้ามีมากกว่านั้น */
function walletChips(tx, accounts = [], defaultWallet, ctx) {
  const active = accounts.filter((a) => !a.archived && SPENDABLE.includes(a.type));
  const ordered = [
    ...active.filter((a) => a.id === tx.wallet),
    ...active.filter((a) => a.id === defaultWallet && a.id !== tx.wallet),
    ...[...active].filter((a) => a.id !== tx.wallet && a.id !== defaultWallet).sort((a, b) => (b.count || 0) - (a.count || 0)),
  ];
  const more = ordered.length > 4;
  const shown = ordered.slice(0, more ? 3 : 4);
  // ชิป: จุดสีประจำบัญชี + ชื่อสั้น (ไม่ใส่ emoji ให้ชื่อมีที่พอ)
  const chip = (label, on, action, w) =>
    box(w && ctx?.iconUrl ? 'horizontal' : 'vertical', [
      ...(w && ctx?.iconUrl ? [acctIcon(w, ctx, 16)] : []),
      text(label, { size: 'xxs', align: 'center', weight: on ? 'bold' : 'regular', wrap: false, ...(w && !ctx?.iconUrl ? { contents: [{ type: 'span', text: '● ', color: w.color }, { type: 'span', text: label }] } : { margin: w ? 'xs' : 'none' }) }),
    ], {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: on ? C.tint : C.chip,
      cornerRadius: '12px',
      paddingAll: '6px',
      ...(on ? { borderWidth: '1px', borderColor: C.gold } : {}),
      action,
    });
  const cur = walletOf(tx.wallet, accounts);
  return [
    text('👛 จ่ายจากบัญชีไหน? แตะเพื่อเปลี่ยน', { size: 'xxs', color: C.muted, margin: 'md' }),
    box(
      'horizontal',
      [
        ...shown.map((w) => chip(w.short || w.name, w.id === tx.wallet, postback(`action=wallet&id=${tx.id}&w=${w.id}`, `จ่ายด้วย ${w.name}`), w)),
        ...(more ? [chip('อื่นๆ ▾', false, postback(`action=wallets&id=${tx.id}`, 'เลือกบัญชีอื่น'))] : []),
      ],
      { spacing: 'sm', margin: 'sm' }
    ),
    ...(cur.name
      ? [
          box('horizontal', [text('●', { flex: 0, size: 'xxs', color: cur.color }), text(`${cur.name} · ${balanceText(cur)}`, { size: 'xxs', color: C.muted, margin: 'sm' })], {
            margin: 'sm',
          }),
        ]
      : []),
  ];
}

/**
 * การ์ดจดสำเร็จแบบป้านวล
 * info: { today, todayExpense, budget, catStatus: { [catId]: { spent, limit } }, cycleStartDay, slip? }
 */
function entryCard({ title, subtitle, txs, info, ctx, extra = [] }) {
  const body = [];
  // จัดกลุ่มตามประเภท + หมวด
  const groups = [];
  for (const t of txs) {
    const key = `${t.type}:${t.categoryId}`;
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, type: t.type, categoryId: t.categoryId, txs: [] }));
    g.txs.push(t);
  }
  // การ์ดใบเดียวมีขนาดจำกัด (~30KB) โชว์ไม่เกิน 10 แถว ที่เหลือสรุปเป็นบรรทัดเดียว
  let shown = 0;
  const MAX_ROWS = 10;
  groups.forEach((g, gi) => {
    if (shown >= MAX_ROWS) return;
    const cat = getCategory(g.categoryId, ctx);
    const inc = g.type === 'income';
    body.push(
      box('horizontal', [tag(inc ? 'รายรับ' : 'รายจ่าย', C.chip, inc ? C.green : C.ink), text(`- ${cat.emoji} ${cat.name}`, { weight: 'bold', margin: 'sm', gravity: 'center' })], {
        alignItems: 'center',
        margin: gi ? 'xl' : 'none',
      })
    );
    for (const t of g.txs) {
      if (shown++ >= MAX_ROWS) break;
      const w = walletOf(t.wallet, info.accounts || ctx?.accounts);
      body.push(
        box(
          'horizontal',
          [
            text(`${thaiDate(t.date)} ${timeOf(t)}${t.by ? ` · โดย ${t.by}` : ''}`, { size: 'xxs', color: C.muted, flex: 0, wrap: false, gravity: 'center' }),
            box(ctx?.iconUrl ? 'horizontal' : 'vertical', [...(ctx?.iconUrl && w.icon ? [acctIcon(w, ctx, 14)] : []), text(ctx?.iconUrl && w.icon ? w.name : `${w.emoji} ${w.name}`, { size: 'xxs', wrap: false, margin: ctx?.iconUrl && w.icon ? 'xs' : 'none' })], {
              alignItems: 'center',
              flex: 0,
              backgroundColor: C.chip,
              cornerRadius: '6px',
              paddingStart: '6px',
              paddingEnd: '6px',
              margin: 'sm',
            }),
          ],
          { margin: 'md', alignItems: 'center' }
        )
      );
      const editAction = ctx?.links?.edit ? uri(ctx.links.edit(t.id)) : postback(`action=edit&id=${t.id}`, `แก้ไข ${truncate(t.note, 15)}`);
      body.push(
        box(
          'horizontal',
          [
            text(`${t.attachment ? '📎 ' : ''}${truncate(t.note, 30)}`, { flex: 5, gravity: 'center' }),
            text(money(t.amount), { flex: 3, align: 'end', weight: 'bold', size: 'md', color: inc ? C.green : C.ink, gravity: 'center' }),
            iconBtn('✏️', editAction),
            iconBtn('✕', postback(`action=del&id=${t.id}`, `ลบ ${truncate(t.note, 15)}`), C.redTint, C.red),
          ],
          { alignItems: 'center', margin: 'xs' }
        )
      );
    }
  });

  if (txs.length > MAX_ROWS) {
    const rest = txs.slice(MAX_ROWS);
    const sum = rest.reduce((a, t) => a + (t.type === 'income' ? t.amount : -t.amount), 0);
    body.push(
      box('horizontal', [text(`…และอีก ${rest.length} รายการ`, { size: 'sm', weight: 'bold', flex: 5 }), text(money(Math.abs(sum)), { size: 'sm', weight: 'bold', align: 'end', flex: 3, color: sum > 0 ? C.green : C.ink })], {
        margin: 'lg',
        ...(ctx?.links?.view ? { action: uri(ctx.links.view('list')) } : {}),
      })
    );
  }

  body.push(...extra);

  // แถบงบของหมวด (แบบป้านวล)
  const main = txs[txs.length - 1];
  const cat = getCategory(main.categoryId, ctx);
  const cs = info.catStatus?.[main.categoryId];
  body.push(sep({ color: C.ink, margin: 'lg' }));
  if (main.type === 'expense' && cs) {
    const over = cs.limit && cs.spent > cs.limit;
    body.push(
      box('horizontal', [text(cat.name, { weight: 'bold', flex: 4 }), text(cs.limit ? `${money(cs.spent)} / ${money(cs.limit)}` : money(cs.spent), { flex: 6, align: 'end', weight: 'bold', color: over ? C.red : C.ink })], {
        margin: 'lg',
      })
    );
    body.push(bar(cs.limit ? cs.spent / cs.limit : 1, cs.limit ? budgetColor(cs.spent / cs.limit) : C.gold));
  } else {
    body.push(row('จ่ายวันนี้', money(info.todayExpense), { margin: 'lg' }));
  }
  body.push(text(`รอบงบ: รายเดือน (วันที่ ${info.cycleStartDay || 1})`, { size: 'xxs', color: C.muted, align: 'end', margin: 'sm' }));

  // คอมเมนต์นายหัวหมุน
  body.push(
    box('horizontal', [text('👦', { flex: 0 }), text(mascotComment(info, main, ctx), { size: 'xs', margin: 'sm' })], {
      margin: 'lg',
      paddingTop: 'md',
      borderWidth: 'none',
    })
  );
  if (txs.length === 1) body.push(sep({ margin: 'md' }), ...walletChips(main, info.accounts || ctx?.accounts, info.defaultWallet, ctx));
  const tripName = txs.find((x) => x.trip) && info.tripNames?.[txs.find((x) => x.trip).trip];
  if (tripName) body.push(box('horizontal', [tag('ค่าทริป', C.gold, C.goldText), text(tripName, { size: 'xs', weight: 'bold', margin: 'sm', gravity: 'center' })], { margin: 'md' }));

  return bubble({ title, subtitle, body, ctx });
}

function entryQuickReplies(txs, ctx) {
  const t = txs[txs.length - 1];
  const others = categoriesOf(t.type, ctx).filter((c) => c.id !== t.categoryId).slice(0, 8);
  return quickReplies([
    ...(txs.length === 1 ? others.map((c) => ({ label: `${c.emoji} ${c.name}`, data: `action=cat&id=${t.id}&c=${c.id}`, displayText: `ย้ายไปหมวด ${c.name}` })) : []),
    ...(txs.some((x) => x.trip) ? [{ label: '🏠 ไม่ใช่ค่าทริป', data: `action=untrip&ids=${txs.filter((x) => x.trip).map((x) => x.id).join(',')}`, displayText: 'ไม่ใช่ค่าทริป (รายจ่ายประจำวัน)' }] : []),
    {
      label: '🗑 ยกเลิกทั้งหมด',
      data: txs.length > 1 && txs[0].batch && txs.every((x) => x.batch === txs[0].batch) ? `action=undobatch&b=${txs[0].batch}` : `action=undo&ids=${txs.map((x) => x.id).join(',')}`,
      displayText: 'ยกเลิกรายการที่เพิ่งจด',
    },
    { label: '📊 สรุปวันนี้', text: 'สรุปวันนี้' },
  ]);
}

const SUBTITLES = ['อย่าลืมตรวจสอบรายการที่จดด้วยนะ', 'จดแล้ว หัวไม่หมุนแน่นอน', 'เงินไปไหน หมุนตังค์รู้หมด'];

export function recordedMessage(txs, info, ctx) {
  const alt = txs.map((x) => `${x.note} ${money(x.amount)}`).join(', ');
  const sub = info.budget?.pct >= 1 ? 'อื้อหือ ใช้เงินเกินงบแล้วนะ' : SUBTITLES[txs[0].amount % SUBTITLES.length | 0] || SUBTITLES[0];
  return flex(`จดสำเร็จ: ${alt}`, entryCard({ title: 'จดสำเร็จ ✅', subtitle: sub, txs, info, ctx }), entryQuickReplies(txs, ctx));
}

export function slipMessage(tx, slip, info, ctx) {
  const extra = [
    box(
      'vertical',
      [
        ...(slip.receiver ? [row('ผู้รับ', slip.receiver)] : []),
        ...(slip.sender ? [row('ผู้โอน', slip.sender)] : []),
        ...(slip.bank ? [row('ธนาคาร', slip.bank)] : []),
        ...(slip.ref ? [row('เลขอ้างอิง', truncate(slip.ref, 22), { rightStyle: { size: 'xxs', color: C.muted } })] : []),
      ],
      { backgroundColor: C.chip, cornerRadius: '10px', paddingAll: 'md', margin: 'md' }
    ),
  ];
  return flex(`อ่านสลิป ${money(tx.amount)} ${tx.note}`, entryCard({ title: 'อ่านสลิปสำเร็จ 🧾', subtitle: 'ตรวจยอดกับสลิปอีกทีนะ', txs: [tx], info, ctx, extra }), entryQuickReplies([tx], ctx));
}

// ---------- การ์ดสถิติจดต่อเนื่อง ----------
export function streakMessage(n, tier, ctx) {
  const left = ctx?.logoUrl
    ? [box('vertical', [{ type: 'image', url: ctx.logoUrl, size: 'full', aspectRatio: '1:1', aspectMode: 'cover' }], { width: '84px', height: '84px', cornerRadius: '42px', flex: 0 })]
    : [];
  const right = [
    text('เก่งมาก!', { color: C.muted, size: 'sm' }),
    text(`จดมา ${n} วัน 🔥`, { weight: 'bold', size: 'xl' }),
    text(`${tier.emoji} ${tier.name}`, { weight: 'bold', color: C.goldText }),
    bar(tier.progress, C.gold, 8),
    text(tier.next ? `อีก ${tier.next.min - n} วันเป็น ${tier.next.name}` : 'สูงสุดแล้ว หัวไม่หมุนเลยสักนิด', { size: 'xxs', color: C.muted, margin: 'sm' }),
  ];
  return flex(`เก่งมาก! จดต่อเนื่อง ${n} วัน`, {
    type: 'bubble',
    size: 'kilo',
    body: box('horizontal', [...left, box('vertical', right, { paddingStart: left.length ? 'lg' : 'none', justifyContent: 'center' })], { paddingAll: 'lg', alignItems: 'center' }),
  });
}

// ---------- ปุ่ม "จด" ในเมนู ----------
export function recordPromptMessage() {
  return textMsg(
    '📝 จดได้ 3 แบบเลย\n1) พิมพ์ เช่น "ข้าวมันไก่ 50" หรือ "+เงินเดือน 25000"\n2) ถ่ายรูปสลิป/ใบเสร็จ ส่งมาได้เลย\n3) กดไมค์ แล้วพูดว่าจ่ายอะไรไป',
    quickReplies([
      { label: '📷 ถ่ายสลิป/ใบเสร็จ', camera: true },
      { label: '🖼 เลือกรูปสลิป', cameraRoll: true },
      { label: '☕ กาแฟ 45', text: 'กาแฟ 45' },
      { label: '🍚 ข้าว 50', text: 'ข้าว 50' },
      { label: '💰 +เงินเดือน', text: '+เงินเดือน 25000' },
    ])
  );
}

/** เมนูแก้ไขรายการ (เมื่อไม่มี LIFF) */
export function editMenuMessage(tx, ctx) {
  const others = categoriesOf(tx.type, ctx).filter((c) => c.id !== tx.categoryId).slice(0, 9);
  return textMsg(
    `✏️ แก้ "${tx.note}" ${money(tx.amount)}\nเลือกหมวดใหม่ หรือพิมพ์ใหม่แล้วลบอันเดิมก็ได้นะ`,
    quickReplies([
      ...others.map((c) => ({ label: `${c.emoji} ${c.name}`, data: `action=cat&id=${tx.id}&c=${c.id}`, displayText: `ย้ายไปหมวด ${c.name}` })),
      { label: tx.type === 'income' ? '↔ เป็นรายจ่าย' : '↔ เป็นรายรับ', data: `action=flip&id=${tx.id}` },
      { label: '🗑 ลบรายการนี้', data: `action=del&id=${tx.id}`, displayText: `ลบ ${truncate(tx.note, 15)}` },
    ])
  );
}

/** รูปนายหัวหมุนตามอารมณ์ (ถ้าไม่มีรูป ใช้โลโก้แทน) */
function moodPic(level, ctx) {
  return ctx?.moods?.[level] || ctx?.logoUrl || '';
}

/** บรรทัดคำพูดนายหัวหมุนตามสถานะงบ */
function moodPill(budget, ctx) {
  const m = moodFor(budget);
  const pic = moodPic(m.level, ctx);
  const face = pic
    ? box('vertical', [{ type: 'image', url: pic, size: 'full', aspectRatio: '1:1', aspectMode: 'fit' }], { flex: 0, width: '44px', height: '44px' })
    : text('👦', { flex: 0 });
  return box('horizontal', [face, box('vertical', [text(`${m.title} ${m.face}`, { weight: 'bold', size: 'xs' }), text(m.line, { size: 'xxs', color: C.muted })], { margin: 'sm' })], {
    backgroundColor: m.level === 'spin' ? C.redTint : C.tint,
    alignItems: 'center',
    cornerRadius: '12px',
    paddingAll: 'md',
    margin: 'lg',
  });
}

/** ช่องสรุปแบบป้านวล (รายจ่าย / รายรับ) */
function statTile(label, amount, { bg, color, sub, barPct, barColor } = {}) {
  return box(
    'vertical',
    [
      text(label, { size: 'xxs', color: C.muted }),
      text(money(amount), { size: 'lg', weight: 'bold', color, wrap: false }),
      ...(sub ? [text(sub, { size: 'xxs', color: barColor === C.red ? C.red : C.muted })] : []),
      ...(barPct != null ? [bar(barPct, barColor, 5)] : []),
    ],
    { flex: 1, backgroundColor: bg, cornerRadius: '12px', paddingAll: 'md' }
  );
}

export function summaryMessage(s, ctx, { budget } = {}) {
  const body = [
    text(s.range.label, { color: C.muted, size: 'xs', align: 'center' }),
    text('เหลือเก็บ', { size: 'xs', color: C.muted, align: 'center', margin: 'md' }),
    text(money(s.net), { size: '3xl', weight: 'bold', align: 'center', color: s.net < 0 ? C.red : C.green }),
    box(
      'horizontal',
      [
        statTile('รายจ่าย', s.expense, {
          bg: C.tint,
          color: C.ink,
          ...(budget?.total
            ? {
                sub: budget.remaining >= 0 ? `เหลือ ${money(budget.remaining)} จากงบ` : `เกิน ${money(-budget.remaining)} จากงบ`,
                barPct: budget.pct,
                barColor: budgetColor(budget.pct),
              }
            : {}),
        }),
        statTile('รายรับ', s.income, { bg: C.mint, color: C.green }),
      ],
      { spacing: 'sm', margin: 'lg' }
    ),
  ];
  // แยกค่าทริปออกจากรายจ่ายประจำวัน
  if (s.tripExpense > 0) {
    body.push(
      box('horizontal', [text('🏠 ประจำวัน', { size: 'xs', color: C.muted, flex: 3 }), text(money(s.dailyExpense), { size: 'sm', weight: 'bold', align: 'end', flex: 3 }), text('🧳 ค่าทริป', { size: 'xs', color: C.muted, flex: 3, margin: 'lg' }), text(money(s.tripExpense), { size: 'sm', weight: 'bold', align: 'end', flex: 3 })], { margin: 'md', alignItems: 'center' })
    );
  }
  if (!s.cats.length) {
    body.push(text('ยังไม่มีรายจ่ายในช่วงนี้ ลองพิมพ์ "ข้าว 50" ดูสิ', { color: C.muted, size: 'xs', margin: 'lg' }));
  } else {
    body.push(sep({ margin: 'lg' }));
    for (const c of s.cats.slice(0, 6)) {
      const cat = getCategory(c.id, ctx);
      body.push(
        box(
          'horizontal',
          [
            text(cat.emoji, { flex: 0, size: 'sm' }),
            text(cat.name, { flex: 5, margin: 'md', size: 'sm' }),
            text(pct(c.pct), { flex: 2, align: 'end', size: 'xs', color: C.muted }),
            text(money(c.total), { flex: 3, align: 'end', size: 'sm', weight: 'bold' }),
          ],
          { margin: 'md', alignItems: 'center' }
        )
      );
    }
  }
  if (budget?.total) body.push(moodPill(budget, ctx));
  body.push(text(`ทั้งหมด ${s.count} รายการ`, { size: 'xxs', color: C.muted, margin: 'md', align: 'end' }));
  const footer = [];
  if (ctx?.links?.dashboard) footer.push(btn('ดูสรุปเต็มๆ', uri(ctx.links.view ? ctx.links.view('home') : ctx.links.dashboard)));
  const qr = quickReplies([
    { label: '☀️ วันนี้', text: 'สรุปวันนี้' },
    { label: '📅 สัปดาห์นี้', text: 'สรุปสัปดาห์' },
    { label: '🗓 เดือนนี้', text: 'สรุปเดือนนี้' },
    { label: '⏮ เดือนที่แล้ว', text: 'สรุปเดือนที่แล้ว' },
    { label: '🧾 รายการล่าสุด', text: 'รายการ' },
  ]);
  return flex(`สรุป ${s.range.label}: จ่าย ${money(s.expense)} รับ ${money(s.income)}`, bubble({ title: 'สรุป 📊', subtitle: 'เงินหมุนไปไหนบ้าง', body, footer, ctx }), qr);
}

export function listMessage(txs, ctx) {
  const body = txs.length
    ? [text('แตะ ✕ เพื่อลบรายการ', { size: 'xxs', color: C.muted }), ...txs.map((t) => txRow(t, { withDate: true, deletable: true, accounts: ctx?.accounts, ctx }))]
    : [text('ยังไม่มีรายการเลย เริ่มจดด้วยการพิมพ์ "กาแฟ 45"', { color: C.muted })];
  const footer = ctx?.links?.dashboard ? [btn('ดูทั้งหมด / แก้ไข', uri(ctx.links.dashboard))] : [];
  return flex('รายการล่าสุด', bubble({ title: 'รายการล่าสุด', subtitle: `${txs.length} รายการ`, body, footer, ctx }));
}

export function budgetMessage(b, ctx) {
  const body = [];
  if (!b.total && !b.cats.length) {
    body.push(text('ยังไม่ได้ตั้งงบเลย', { weight: 'bold' }));
    body.push(text('พิมพ์ "งบ 15000" เพื่อตั้งงบทั้งเดือน\nหรือ "งบ อาหาร 5000" เพื่อตั้งงบรายหมวด', { color: C.muted, size: 'xs', margin: 'md' }));
  }
  if (b.total) {
    body.push(text('งบรวมเดือนนี้', { size: 'xs', color: C.muted }));
    body.push(text(`${money(b.spent)} / ${money(b.total)}`, { size: 'lg', weight: 'bold', color: b.pct >= 1 ? C.red : C.ink }));
    body.push(bar(b.pct, budgetColor(b.pct)));
    body.push(
      text(b.remaining >= 0 ? `เหลือ ${money(b.remaining)} · ใช้ได้วันละ ~${money(b.perDayLeft)}` : `เกินงบไปแล้ว ${money(-b.remaining)} 😵‍💫`, {
        size: 'xs',
        color: C.muted,
        margin: 'sm',
      })
    );
    body.push(moodPill(b, ctx));
  }
  if (b.cats.length) {
    body.push(sep({ margin: 'lg' }));
    for (const c of b.cats) {
      const cat = getCategory(c.id, ctx);
      body.push(
        box(
          'vertical',
          [
            box('horizontal', [text(`${cat.emoji} ${cat.name}`, { flex: 5 }), text(`${money(c.spent)} / ${money(c.limit)}`, { flex: 5, align: 'end', size: 'xs', color: C.muted })]),
            bar(c.pct, budgetColor(c.pct)),
          ],
          { margin: 'md' }
        )
      );
    }
  }
  const qr = quickReplies([
    { label: 'งบ 10,000', text: 'งบ 10000' },
    { label: 'งบ 15,000', text: 'งบ 15000' },
    { label: 'งบ 20,000', text: 'งบ 20000' },
    { label: 'งบอาหาร 5,000', text: 'งบ อาหาร 5000' },
  ]);
  return flex('งบประมาณเดือนนี้', bubble({ title: 'งบประมาณ', subtitle: 'คุมงบให้หัวไม่หมุน', body, ctx }), qr);
}

export function alertMessage(alerts) {
  const lines = alerts.map((a) => (a.level >= 1 ? `🚨 ${a.label} ใช้ครบ ${pct(a.pct)} แล้ว! เบรกก่อนนะ` : `⚠️ ${a.label} ใช้ไปแล้ว ${pct(a.pct)} ระวังหัวหมุน~`));
  return textMsg(lines.join('\n'));
}

/** บรรทัด "…และอีก N รายการ" (การ์ดใบเดียวมีขนาดจำกัด ~30KB) */
function moreLine(n, unit, ctx, view) {
  return text(`…และอีก ${n} ${unit} ดูทั้งหมดในแอป`, {
    size: 'xs',
    weight: 'bold',
    color: C.goldText,
    margin: 'lg',
    ...(ctx?.links?.view && view ? { action: uri(ctx.links.view(view)) } : {}),
  });
}

export function goalsMessage(goals, ctx) {
  const body = goals.length
    ? goals.slice(0, 15).flatMap((g, i) => [
        ...(i ? [sep()] : []),
        box('horizontal', [text(`${g.emoji} ${g.name}`, { weight: 'bold', flex: 5 }), text(pct(g.saved / g.target), { align: 'end', flex: 2, color: C.goldText, weight: 'bold' })], { margin: 'md' }),
        text(`${money(g.saved)} / ${money(g.target)}`, { size: 'xs', color: C.muted }),
        bar(g.saved / g.target),
      ])
    : [text('ยังไม่มีเป้าหมายการออม', { weight: 'bold' }), text('พิมพ์ "เป้า เที่ยวญี่ปุ่น 50000" เพื่อสร้าง\nแล้ว "ออม เที่ยวญี่ปุ่น 1000" เพื่อหยอดกระปุก', { size: 'xs', color: C.muted, margin: 'md' })];
  if (goals.length > 15) body.push(moreLine(goals.length - 15, 'กระปุก', ctx, 'budget'));
  return flex('เป้าหมายการออม', bubble({ title: 'เป้าหมายการออม', subtitle: 'หมุนเงินเข้ากระปุก', body, ctx }));
}

export function recurringMessage(items, ctx) {
  const body = items.length
    ? items.slice(0, 20).map((r, i) => {
        const cat = getCategory(r.categoryId, ctx);
        return box(
          'horizontal',
          [
            text(`${i + 1}.`, { flex: 0, color: C.muted }),
            box('vertical', [text(`${cat.emoji} ${r.note}`, { weight: 'bold' }), text(`ทุกวันที่ ${r.day} · ${r.type === 'income' ? 'รายรับ' : 'รายจ่าย'}`, { size: 'xxs', color: C.muted })], { flex: 6, paddingStart: 'sm' }),
            text(money(r.amount), { flex: 3, align: 'end', color: C.goldText, weight: 'bold' }),
          ],
          { margin: 'md' }
        );
      })
    : [text('ยังไม่มีรายการประจำ', { weight: 'bold' })];
  if (items.length > 20) body.push(moreLine(items.length - 20, 'รายการ', ctx, 'budget'));
  body.push(text('เพิ่ม: "ประจำ ค่าเน็ต 599 ทุกวันที่ 5"\nลบ: "ลบประจำ 1"', { size: 'xs', color: C.muted, margin: 'lg' }));
  return flex('รายการประจำ', bubble({ title: 'รายการประจำเดือน', subtitle: 'บันทึกให้อัตโนมัติทุกเดือน', body, ctx }));
}

export function welcomeMessage(name, ctx) {
  const body = [
    text(`สวัสดี ${name} 👋`, { weight: 'bold', size: 'lg' }),
    text('ผม "นายหัวหมุน" จะช่วยจดรายรับรายจ่ายให้คุณ ไม่ต้องโหลดแอปเพิ่ม แค่แชทมาเหมือนคุยกับเพื่อน', { color: C.muted, size: 'sm', margin: 'md' }),
    sep({ margin: 'lg' }),
    ...[
      ['💬', 'พิมพ์ "ข้าว 50" หรือ "กาแฟ 45 ขนม 30"'],
      ['🧾', 'ส่งรูปสลิป หรือข้อความเสียง 🎤 ก็ได้'],
      ['💰', 'รายรับ ใส่ + นำหน้า "+เงินเดือน 25000"'],
      ['📊', 'พิมพ์ "สรุป" ดูยอดวันนี้ / "สรุปเดือนนี้"'],
      ['🎯', 'ตั้งงบ "งบ 15000" แจ้งเตือนเมื่อใกล้เกิน'],
    ].map(([e, t]) => box('horizontal', [text(e, { flex: 0 }), text(t, { size: 'sm', margin: 'md' })], { margin: 'md' })),
  ];
  const footer = [btn('ลองจดรายการแรก', msg('กาแฟ 45')), btn('วิธีใช้ทั้งหมด', msg('วิธีใช้'), { style: 'primary', color: C.ink })];
  return flex('ยินดีต้อนรับสู่หมุนตังค์', bubble({ title: 'หมุนตังค์', subtitle: 'ผู้ช่วยจดเงินใน LINE', body, footer, ctx }));
}

// ---------- เงินออม ----------
const SAVE_KIND = { spend: 'ใช้จ่าย', borrow: 'ยืมไปหมุน', withdraw: 'เบิกออก' };

/** การ์ดเงินออม (บัญชีละใบ): ยอด เป้า เดือนนี้เข้า/ออก ยอดยืมที่ต้องคืน และเบิกไปใช้อะไรล่าสุด */
export function savingsMessage(list, ctx) {
  const card = (s) => {
    const m = s.month;
    const body = [
      text(s.purpose ? `ออมเพื่อ ${s.purpose}` : 'เงินออม', { size: 'xs', color: C.muted, align: 'center' }),
      text(money(s.balance), { size: '3xl', weight: 'bold', align: 'center' }),
      ...(s.goal ? [bar(s.pct, C.gold, 8), text(s.left > 0 ? `${Math.round(s.pct * 100)}% ของเป้า ${money(s.goal)} · ขาดอีก ${money(s.left)}` : `ถึงเป้า ${money(s.goal)} แล้ว 🎉`, { size: 'xs', color: C.muted, align: 'center', margin: 'sm' })] : []),
      ...(s.plan && s.left > 0 && !s.plan.overdue
        ? [box('vertical', [row('ต้องเก็บเดือนละ', money(s.plan.perMonth), { margin: 'none' }), text(`ถึง ${thaiDate(s.plan.goalDate)} · ${s.plan.needThisMonth > 0 ? `เดือนนี้ขาดอีก ${money(s.plan.needThisMonth)}` : 'เดือนนี้เก็บครบแล้ว ✓'}`, { size: 'xxs', color: s.plan.needThisMonth > 0 ? C.amber : C.green })], { margin: 'md', backgroundColor: C.tint, cornerRadius: '8px', paddingAll: 'sm' })]
        : []),
      sep({ margin: 'lg' }),
      row('เดือนนี้ฝากเข้า', money(m.deposit + m.repay), { rightStyle: { color: C.green } }),
      row('เดือนนี้เบิกออก', money(m.spend + m.borrow + m.withdraw)),
      ...(s.owed > 0 ? [box('horizontal', [text('ยืมไปหมุน ต้องคืน', { size: 'sm', color: C.red, flex: 3 }), text(money(s.owed), { size: 'sm', weight: 'bold', color: C.red, align: 'end', flex: 2 })], { margin: 'md', backgroundColor: C.redTint, cornerRadius: '8px', paddingAll: 'sm' })] : []),
    ];
    if (s.outflows.length) {
      body.push(text('เบิกไปใช้อะไร', { size: 'xs', weight: 'bold', margin: 'lg' }));
      for (const o of s.outflows.slice(0, 4)) {
        body.push(box('horizontal', [text(`${thaiDate(o.date, { year: false })} ${o.note}`, { size: 'xs', flex: 5, wrap: false }), text(SAVE_KIND[o.kind], { size: 'xxs', color: o.kind === 'borrow' ? C.red : C.muted, flex: 2, align: 'end' }), text(money(o.amount), { size: 'xs', weight: 'bold', flex: 2, align: 'end' })], { margin: 'sm' }));
      }
    }
    const footer = [
      ...(s.owed > 0 ? [btn(`คืนเงินออม ${money(s.owed)}`, msg(`โอน ${s.owed} ไป ${s.name}`), { style: 'primary', color: C.ink })] : []),
      ...(ctx?.links?.view ? [btn('ดูทั้งหมด', uri(ctx.links.view(`wallets&acct=${s.id}`)))] : []),
    ];
    return bubble({ title: `🐷 ${s.name}`, subtitle: s.goal ? `เป้า ${money(s.goal)}` : 'ไม่ได้ตั้งเป้า', body, footer: footer.length ? footer : undefined, ctx });
  };
  const total = list.reduce((a, s) => a + s.balance, 0);
  return flex(`เงินออมรวม ${money(total)}`, list.length === 1 ? card(list[0]) : { type: 'carousel', contents: list.slice(0, 10).map(card) });
}

// ---------- ทริป ----------
const tripRange = (t) => `${thaiDate(t.start, { year: false })}${t.end && t.end !== t.start ? ` – ${thaiDate(t.end, { year: false })}` : t.end ? '' : ' – ตอนนี้'} · ${t.days} วัน`;

/** สรุปทริปเดียว: ใช้ไปเท่าไร วันละเท่าไร หมวดไหน */
export function tripMessage(t, ctx, { started = false, ended = false } = {}) {
  const body = [
    text(t.active ? 'กำลังเที่ยว' : 'จบทริปแล้ว', { size: 'xs', color: C.muted, align: 'center' }),
    text(money(t.expense), { size: '3xl', weight: 'bold', align: 'center' }),
    text(`${tripRange(t)} · เฉลี่ยวันละ ${money(t.perDay)}`, { size: 'xs', color: C.muted, align: 'center' }),
  ];
  if (t.budget) {
    const p = t.expense / t.budget;
    body.push(bar(p, budgetColor(p), 6), text(t.budgetLeft >= 0 ? `เหลืองบทริป ${money(t.budgetLeft)} จาก ${money(t.budget)}` : `เกินงบทริป ${money(-t.budgetLeft)}`, { size: 'xs', color: t.budgetLeft < 0 ? C.red : C.muted, align: 'center', margin: 'sm' }));
  }
  if (t.cats.length) {
    body.push(sep({ margin: 'lg' }));
    for (const c of t.cats.slice(0, 6)) {
      const cat = getCategory(c.id, ctx);
      body.push(box('horizontal', [text(cat.emoji, { flex: 0 }), text(cat.name, { flex: 5, margin: 'md' }), text(money(c.total), { flex: 3, align: 'end', weight: 'bold' })], { margin: 'md', alignItems: 'center' }));
    }
  } else body.push(text(started ? 'จดได้ตามปกติเลย เช่น "ค่าน้ำมัน 800" "โรงแรม 1500" ระหว่างทริปนี้รายจ่ายจะเข้า "ค่าทริป" ให้เอง จบทริปพิมพ์ "จบทริป"' : 'ยังไม่มีรายจ่ายในทริปนี้', { size: 'xs', color: C.muted, margin: 'lg' }));
  const footer = [
    ...(t.active ? [btn('จบทริป', msg('จบทริป'), { style: 'primary', color: C.ink })] : []),
    ...(ctx?.links?.view ? [btn('ดูรายการทั้งหมด', uri(ctx.links.view(`analysis&trip=${t.id}`)))] : [btn('ทริปทั้งหมด', msg('ทริปทั้งหมด'))]),
  ];
  const title = started ? `เริ่มทริป ${t.emoji} ${t.name}` : `${t.emoji} ${t.name}`;
  const subtitle = started ? 'เที่ยวให้สนุก เดี๋ยวนายหัวหมุนจดค่าทริปแยกให้' : ended ? `จบทริปแล้ว ${t.count || t.txs?.length || 0} รายการ` : 'สรุปค่าทริป';
  return flex(`${title} ใช้ไป ${money(t.expense)}`, bubble({ title, subtitle, body, footer, ctx }));
}

export function tripsMessage(trips, ctx) {
  const body = trips.length
    ? trips.slice(0, 10).map((t) =>
        box('horizontal', [text(t.emoji, { flex: 0 }), box('vertical', [text(t.name, { weight: 'bold' }), text(tripRange(t), { size: 'xxs', color: C.muted })], { margin: 'md', flex: 5 }), text(money(t.expense), { flex: 3, align: 'end', weight: 'bold', gravity: 'center' })], { margin: 'md', alignItems: 'center', action: msg(`สรุปทริป ${t.name}`) })
      )
    : [text('ยังไม่มีทริป', { weight: 'bold' })];
  body.push(sep({ margin: 'lg' }), text('เริ่มทริป: "เริ่มทริป เชียงใหม่ งบ 8000"\nจบ: "จบทริป" · ติดป้ายเอง: "โรงแรม 1200 #เชียงใหม่"', { size: 'xxs', color: C.muted, margin: 'md' }));
  return flex('ทริปทั้งหมด', bubble({ title: 'ทริปของฉัน', subtitle: 'ค่าเที่ยวแยกจากรายจ่ายประจำวัน', body, ctx }));
}

/** ปุ่ม "เชิญเพื่อน" ในริชเมนู: แชร์บัญชี LINE OA ให้เพื่อน */
export function inviteMessage(ctx) {
  const id = ctx?.oaId;
  const body = [
    text('จดเงินคนเดียวหัวหมุน ชวนเพื่อนมาหมุนด้วยกัน 🌀', { weight: 'bold', wrap: true }),
    text('เพื่อนแค่เพิ่มเพื่อนแล้วพิมพ์ "ข้าว 50" ก็เริ่มจดได้เลย ฟรี ไม่ต้องโหลดแอป', { size: 'sm', color: C.muted, margin: 'md', wrap: true }),
    ...(id ? [text(`LINE ID: ${id}`, { size: 'xs', color: C.muted, margin: 'lg' })] : []),
  ];
  const footer = id
    ? [btn('แชร์ให้เพื่อน', uri(`https://line.me/R/nv/recommendOA/${encodeURIComponent(id)}`), { style: 'primary', color: C.ink }), btn('ชวนเข้ากลุ่ม จดร่วมกัน', msg('วิธีใช้กลุ่ม'))]
    : [btn('ชวนเข้ากลุ่ม จดร่วมกัน', msg('วิธีใช้กลุ่ม'), { style: 'primary', color: C.ink })];
  return flex('เชิญเพื่อนมาใช้หมุนตังค์', bubble({ title: 'เชิญเพื่อน', subtitle: 'แชร์หมุนตังค์ให้คนที่อยากเก็บเงิน', body, footer, ctx }));
}

/** ปุ่ม PRO ในริชเมนู (ยังไม่เปิดขาย ตอนนี้ใช้ได้ทุกฟีเจอร์) */
export function proMessage(ctx) {
  const body = [
    text('หมุนตังค์ PRO กำลังจะมาเร็วๆ นี้ 👑', { weight: 'bold', wrap: true }),
    text('ช่วงนี้ใช้ได้ทุกฟีเจอร์ฟรี ทั้งอ่านสลิป ข้อความเสียง กระเป๋าหลายบัญชี บัตรเครดิต หนี้ผ่อน และสุขภาพการเงิน', { size: 'sm', color: C.muted, margin: 'md', wrap: true }),
  ];
  const footer = [btn('ดูสุขภาพการเงิน', msg('สุขภาพการเงิน'), { style: 'primary', color: C.ink }), btn('วิธีใช้ทั้งหมด', msg('วิธีใช้'))];
  return flex('หมุนตังค์ PRO', bubble({ title: 'หมุนตังค์ PRO', subtitle: 'ฟีเจอร์พิเศษสำหรับสายหมุนเงินจริงจัง', body, footer, ctx }));
}

/** ชวนเปิดหน้า "ติดตั้งครั้งแรก" ใน LIFF (เลือกหมวด · รอบเดือน · งบ) */
export function onboardMessage(ctx) {
  const step = (n, t) =>
    box('horizontal', [box('vertical', [text(String(n), { size: 'xs', weight: 'bold', align: 'center', color: C.goldText })], { flex: 0, width: '22px', height: '22px', cornerRadius: '11px', backgroundColor: C.gold, justifyContent: 'center' }), text(t, { size: 'sm', margin: 'md', gravity: 'center' })], { margin: 'md', alignItems: 'center' });
  const body = [
    text('ตั้งค่า 4 ขั้น ใช้เวลาไม่ถึง 1 นาที', { weight: 'bold' }),
    step(1, 'รู้จักหมุนตังค์จากไหน'),
    step(2, 'เลือกหมวดรายจ่ายที่ใช้จริง'),
    step(3, 'เลือกหมวดรายรับ'),
    step(4, 'รอบเดือน · งบ · เวลาเตือน'),
  ];
  const footer = [btn('เริ่มต้น →', uri(ctx.links.view('onboard')), { style: 'primary', color: C.ink }), btn('ตั้งค่าในแชทแทน', msg('ตั้งค่าในแชท'))];
  return flex('ติดตั้งครั้งแรก', bubble({ title: 'ติดตั้งครั้งแรก', subtitle: 'ให้นายหัวหมุนรู้จักคุณก่อน', body, footer, ctx }));
}

export function helpMessage(ctx) {
  const card = (title, lines, example) =>
    bubble({
      title,
      ctx,
      size: 'kilo',
      body: [...lines.map((l) => text(l, { size: 'sm', margin: 'sm' })), sep({ margin: 'lg' }), text('ลองแตะ 👇', { size: 'xxs', color: C.muted, margin: 'md' })],
      footer: [btn(example.length > 30 ? 'ลองพิมพ์ประโยคยาวๆ' : example, msg(example))],
    });
  return flex(
    'วิธีใช้หมุนตังค์',
    {
      type: 'carousel',
      contents: [
        card('💬 จดด้วยแชท', ['• ข้าวมันไก่ 50', '• กาแฟ 45 ขนม 30 (หลายรายการ)', '• เมื่อวาน แท็กซี่ 120', '• 12/10 ค่าไฟ 850', '• ชาบู 459 บัตร ktc (ระบุบัญชี)', '• พิมพ์หลายบรรทัดได้'], 'ข้าวมันไก่ 50'),
        card('💰 รายรับ', ['• +เงินเดือน 25000', '• รับ ขายของ 1.2k', '• ถูกหวย 2000', 'ใส่ + หรือ "รับ" นำหน้า', 'หรือใช้คำอย่าง เงินเดือน/โบนัส'], '+เงินเดือน 25000'),
        card('🧾 สลิป & AI', ['• ส่งรูปสลิปโอนเงิน/ใบเสร็จ', '• AI อ่านยอด วันที่ ผู้รับ', '• กันสลิปซ้ำอัตโนมัติ', '• พิมพ์ประโยคยาวๆ ก็เข้าใจ', '• ส่งรูปตามหลังรายการ = แนบหลักฐาน'], 'วันนี้กินข้าวกับแฟน 350 แล้วเติมน้ำมัน 500'),
        card('🎤 เสียง & PDF', ['• กดไมค์ พูด "ข้าวมันไก่ห้าสิบบาท"', '• ส่งไฟล์ PDF Statement ธนาคาร', '  นำเข้าทั้งเดือนในครั้งเดียว', '• ยกเลิกทั้งชุดได้ปุ่มเดียว', '• PDF ที่มีรหัสผ่าน ปลดล็อกก่อนส่ง'], 'รายการ'),
        card('👥 กลุ่ม & รอบบัญชี', ['• เชิญบอทเข้ากลุ่ม LINE', '  = สมุดบัญชีร่วมของครอบครัว', '• ระบบจำว่าใครจด', '• รอบบัญชี 25 (เริ่มวันเงินเดือนออก)', '• รายงานสรุปส่งให้ทุกต้นรอบ'], 'รอบบัญชี'),
        card('📊 สรุป', ['• สรุป / สรุปวันนี้', '• สรุปสัปดาห์ / สรุปเดือนนี้', '• สรุปเดือนที่แล้ว', '• รายการ (ดู/ลบรายการล่าสุด)', '• ลบ (ลบรายการล่าสุด)', '• ส่งออก (ไฟล์ Excel/CSV)'], 'สรุปเดือนนี้'),
        card('🎯 งบ & เป้าหมาย', ['• งบ 15000 (งบทั้งเดือน)', '• งบ อาหาร 5000 (รายหมวด)', '• เป้า เที่ยวญี่ปุ่น 50000', '• ออม เที่ยวญี่ปุ่น 1000', '• เป้า (ดูความคืบหน้า)'], 'งบ'),
        card('👛 บัญชี & บัตร', ['• บัญชี (ดูยอดทุกบัญชี/บัตร)', '• ข้าว 50 กสิกร (จ่ายจากบัญชีไหน)', '• ยอด กสิกร 12000 (ตั้งยอดเงิน)', '• โอน 500 กสิกร ไป ทรู', '• สรุปบัตร ktc (ยอดบิล·รูดอะไรไป)', '• หนี้บัตรเท่าไหร่ (รวมทุกใบ)', '• จ่ายบัตร ktc 3000', '• ซื้อทอง 7000 (ไม่นับเป็นรายจ่าย)'], 'บัญชี'),
        card('⏰ อัตโนมัติ', ['• เตือน 21:00 (เตือนจดทุกวัน)', '• ปิดเตือน', '• ประจำ ค่าเน็ต 599 ทุกวันที่ 5', '• หาร 900 3 (หารบิล)', '• หมวด (ดูหมวดทั้งหมด)'], 'เตือน 21:00'),
      ],
    },
    quickReplies([
      { label: '📊 สรุป', text: 'สรุป' },
      { label: '🎯 งบ', text: 'งบ' },
      { label: '🧾 รายการ', text: 'รายการ' },
      ...(ctx?.links?.dashboard ? [{ label: '📱 แดชบอร์ด', uri: ctx.links.dashboard }] : []),
    ])
  );
}

export function categoriesMessage(ctx) {
  const list = (type) =>
    categoriesOf(type, ctx).map((c) =>
      box('horizontal', [text(c.emoji, { flex: 0 }), box('vertical', [text(c.name, { weight: 'bold', size: 'sm' }), text(c.keywords?.slice(0, 6).join(', ') || (c.id.startsWith('c_') ? 'หมวดของฉัน · พิมพ์ชื่อหมวดในรายการได้เลย' : '-'), { size: 'xxs', color: C.muted })], { paddingStart: 'md' })], { margin: 'md' })
    );
  return flex('หมวดหมู่ทั้งหมด', {
    type: 'carousel',
    contents: [
      bubble({ title: 'หมวดรายจ่าย', ctx, body: list('expense') }),
      bubble({ title: 'หมวดรายรับ', ctx, body: [...list('income'), sep({ margin: 'lg' }), text('จัดหมวดผิด? แตะปุ่มหมวดใต้ข้อความ ระบบจะจำคำนั้นไว้ให้ครั้งหน้า', { size: 'xs', color: C.muted, margin: 'md' })] }),
    ],
  });
}

// ---------- ตั้งค่าครั้งแรก ----------
export function setupMessage(step, user) {
  const pb = (label, v, displayText) => ({ label, data: `action=setup&step=${step}&v=${v}`, displayText: displayText || label });
  if (step === 'cycle') {
    return textMsg(
      '⚙️ ตั้งค่าเริ่มต้น (1/3)\nรอบเดือนของคุณเริ่มวันที่เท่าไร?\nแนะนำให้ตั้งเป็นวันที่เงินเดือนออก สรุปและงบจะนับตามรอบนี้',
      quickReplies([
        pb('📅 วันที่ 1', 1, 'เริ่มรอบวันที่ 1'),
        pb('วันที่ 15', 15, 'เริ่มรอบวันที่ 15'),
        pb('วันที่ 25', 25, 'เริ่มรอบวันที่ 25'),
        pb('วันที่ 26', 26, 'เริ่มรอบวันที่ 26'),
        pb('วันที่ 28', 28, 'เริ่มรอบวันที่ 28'),
        pb('สิ้นเดือน (30)', 30, 'เริ่มรอบวันที่ 30'),
      ])
    );
  }
  if (step === 'budget') {
    return textMsg(
      `👍 รอบเดือนเริ่มวันที่ ${user.settings.cycleStartDay}\n\n⚙️ ตั้งค่าเริ่มต้น (2/3)\nอยากตั้งงบใช้จ่ายต่อเดือนเท่าไร? ใช้ใกล้หมดจะเตือนให้\n(หรือพิมพ์เองทีหลัง เช่น "งบ 12000")`,
      quickReplies([
        pb('฿5,000', 5000),
        pb('฿10,000', 10000),
        pb('฿15,000', 15000),
        pb('฿20,000', 20000),
        pb('฿30,000', 30000),
        pb('ยังไม่ตั้งงบ', 0),
      ])
    );
  }
  if (step === 'reminder') {
    return textMsg(
      `${user.settings.monthlyBudget ? `👍 งบเดือนละ ${money(user.settings.monthlyBudget)}\n\n` : ''}⚙️ ตั้งค่าเริ่มต้น (3/3)\nให้นายหัวหมุนเตือนจดรายจ่ายทุกวันกี่โมง?`,
      quickReplies([pb('⏰ 20:00', '20:00'), pb('⏰ 21:00', '21:00'), pb('⏰ 22:00', '22:00'), pb('🔕 ไม่ต้องเตือน', 'off')])
    );
  }
  return textMsg(
    `✅ ตั้งค่าเสร็จแล้ว!\n• รอบเดือนเริ่มวันที่ ${user.settings.cycleStartDay}\n• งบ ${user.settings.monthlyBudget ? money(user.settings.monthlyBudget) : 'ยังไม่ตั้ง'}\n• เตือน ${user.settings.reminder ? `${user.settings.reminder} น.` : 'ปิด'}\n• รายงานประจำเดือน ส่งทุกวันแรกของรอบ 09:00 น.\n\nลองจดรายการแรกเลย พิมพ์ "ข้าว 50" หรือส่งรูปสลิป/ข้อความเสียงมาก็ได้ 🌀\n(แก้ทีหลังได้ พิมพ์ "ตั้งค่า")`,
    quickReplies([
      { label: '☕ กาแฟ 45', text: 'กาแฟ 45' },
      { label: '📖 วิธีใช้', text: 'วิธีใช้' },
    ])
  );
}

export function groupWelcomeMessage(ctx) {
  const body = [
    text('สวัสดีทุกคน 👋', { weight: 'bold', size: 'lg' }),
    text('กลุ่มนี้มีสมุดบัญชีร่วมแล้ว ใครจ่ายอะไรพิมพ์บอกได้เลย ระบบจะจำว่าใครจด', { color: C.muted, size: 'sm', margin: 'md' }),
    sep({ margin: 'lg' }),
    ...[
      ['💬', 'ค่าข้าวเย็น 450 (ชื่อ + ยอด)'],
      ['📝', 'จด วันนี้ซื้อของเข้าบ้าน 820 (ประโยคยาวใส่ "จด" นำหน้า)'],
      ['🧾', 'ส่งรูปสลิปมาในกลุ่ม'],
      ['📊', 'สรุปเดือนนี้ / งบ 20000 / หาร 900 3'],
    ].map(([e, t]) => box('horizontal', [text(e, { flex: 0 }), text(t, { size: 'sm', margin: 'md' })], { margin: 'md' })),
    text('ข้อความคุยกันทั่วไปจะไม่ถูกจดนะ', { size: 'xxs', color: C.muted, margin: 'lg' }),
  ];
  const footer = ctx?.links?.dashboard ? [btn('แดชบอร์ดของกลุ่ม', uri(ctx.links.dashboard))] : [];
  return flex('หมุนตังค์พร้อมจดให้กลุ่มนี้แล้ว', bubble({ title: 'หมุนตังค์ · กลุ่ม', subtitle: 'สมุดบัญชีร่วม', body, footer, ctx }));
}

export function importedMessage(txs, batch, fileName, ctx) {
  const exp = txs.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
  const inc = txs.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
  const dates = txs.map((t) => t.date).sort();
  const body = [
    text('นำเข้า Statement แล้ว ✓', { color: C.green, size: 'xs', weight: 'bold' }),
    text(`${txs.length} รายการ`, { size: 'xxl', weight: 'bold', color: C.goldText, margin: 'sm' }),
    text(`${thaiDate(dates[0])} - ${thaiDate(dates[dates.length - 1])}`, { size: 'xs', color: C.muted }),
    sep(),
    row('รายจ่าย', money(exp)),
    row('รายรับ', money(inc), { rightStyle: { color: C.green } }),
    sep(),
    ...txs.slice(0, 5).map((t) => txRow(t, { withDate: true, accounts: ctx?.accounts, ctx })),
    ...(txs.length > 5 ? [text(`และอีก ${txs.length - 5} รายการ`, { size: 'xxs', color: C.muted, margin: 'md', align: 'end' })] : []),
  ];
  const footer = [btn('ยกเลิกการนำเข้าทั้งหมด', postback(`action=undobatch&b=${batch}`, 'ยกเลิกการนำเข้า'), { style: 'primary', color: C.ink })];
  if (ctx?.links?.dashboard) footer.unshift(btn('ตรวจในแดชบอร์ด', uri(ctx.links.dashboard)));
  return flex(`นำเข้า ${txs.length} รายการจาก ${fileName}`, bubble({ title: 'หมุนตังค์ · PDF', subtitle: truncate(fileName, 40), body, footer, ctx }));
}

/** ขอยืนยันก่อนลบข้อมูล (ปุ่มใช้ได้ 10 นาที) */
export function wipeConfirmMessage(count, now) {
  return textMsg(
    `⚠️ ลบข้อมูลแล้วกู้คืนไม่ได้นะ (ตอนนี้มี ${count} รายการ)\nแนะนำให้พิมพ์ "ส่งออก" เก็บไฟล์ไว้ก่อน\n\nเลือกได้ 2 แบบ:\n🧹 ล้างรายการ = ลบรายรับรายจ่าย เป้าหมาย รายการประจำ แต่เก็บการตั้งค่าไว้\n🗑 ลบบัญชี = ลบทุกอย่าง รวมรูปสลิป เหมือนเริ่มใหม่`,
    quickReplies([
      { label: '🧹 ยืนยันล้างรายการ', data: `action=wipe&mode=tx&t=${now}`, displayText: 'ยืนยันล้างรายการทั้งหมด' },
      { label: '🗑 ยืนยันลบบัญชี', data: `action=wipe&mode=all&t=${now}`, displayText: 'ยืนยันลบบัญชีและข้อมูลทั้งหมด' },
      { label: '📥 ส่งออกก่อน', text: 'ส่งออก' },
      { label: '❌ ไม่ลบแล้ว', text: 'สรุป' },
    ])
  );
}

// ---------- กระเป๋าเงิน ----------
/** ไอคอนธนาคาร/ประเภทบัญชี (ถ้าไม่มี URL ใช้จุดสีแทน) */
function acctIcon(a, ctx, px = 28) {
  if (ctx?.iconUrl) {
    return box('vertical', [{ type: 'image', url: ctx.iconUrl(a.icon), size: 'full', aspectRatio: '1:1', aspectMode: 'cover' }], {
      flex: 0,
      width: `${px}px`,
      height: `${px}px`,
      cornerRadius: `${Math.round(px / 2)}px`,
    });
  }
  return box('vertical', [{ type: 'filler' }], { flex: 0, width: '10px', height: '10px', cornerRadius: '5px', backgroundColor: a.color });
}

const SECTION_LABEL = { money: 'บัญชี · เงินสด · e-Wallet', invest: 'ทอง · ลงทุน (ไม่ใช่รายจ่าย)', receivable: 'ค้างรับ (คนอื่นติดเรา)', card: 'บัตรเครดิต', loan: 'หนี้สิน' };

function accountRow(a, ctx) {
  const liab = a.type === 'card' || a.type === 'loan';
  const right = liab ? (a.known || a.spent ? money(a.known ? (a.type === 'card' ? a.totalUsed : a.used) : a.spent) : '-') : a.type === 'invest' ? money(a.worth) : a.known ? money(a.balance) : 'ตั้งยอด';
  let sub;
  if (a.type === 'card') {
    sub = a.known && a.limit
      ? [`วงเงินเหลือ ${money(a.available)}`, a.instOwed ? `ผ่อน ${money(a.instOwed)}` : '', a.payNow ? `ต้องจ่าย ${money(a.payNow)}${a.cycle?.due ? ` ภายใน ${thaiDate(a.cycle.due, { year: false })}` : ''}` : ''].filter(Boolean).join(' · ')
      : a.known
        ? 'ยอดค้างจ่าย'
        : 'รอบนี้รูดไป (ยังไม่ได้ตั้งยอด)';
  } else if (a.type === 'loan') {
    sub = [a.monthlyPayment ? `ผ่อน ${money(a.monthlyPayment)}/เดือน` : 'ยอดค้าง', a.installments ? `งวด ${a.paidInstallments}/${a.installments}` : a.monthsLeft ? `อีก ${a.monthsLeft} งวด` : '', a.viaCard ? 'ผ่านบัตร' : ''].filter(Boolean).join(' · ');
  } else if (a.type === 'receivable') sub = 'ยังไม่ได้คืน';
  else if (a.type === 'invest') sub = a.gain ? `ต้นทุน ${money(a.balance)} · ${a.gain >= 0 ? 'กำไร' : 'ขาดทุน'} ${money(Math.abs(a.gain))}` : 'ต้นทุน (ซื้อเข้า − ขายออก)';
  else sub = a.estimated ? `${a.typeName} · คิดจากรายการที่จด` : `${a.typeName} · รอบนี้ใช้ ${money(a.spent || 0)}`;
  const tap = ctx?.links?.view ? { action: uri(ctx.links.view(`wallets&acct=${a.id}`)) } : {};
  const color = !a.known && !liab ? C.goldText : a.type === 'card' && a.pctUsed >= 0.8 ? C.red : a.type === 'loan' ? C.red : a.balance < 0 ? C.red : C.ink;
  const out = [
    box(
      'horizontal',
      [
        acctIcon(a, ctx),
        box('vertical', [text(a.name, { weight: 'bold', size: 'sm' }), text(sub, { size: 'xxs', color: C.muted })], { flex: 6, paddingStart: 'md' }),
        text(right, { flex: 4, align: 'end', weight: 'bold', color, gravity: 'center', size: right === 'ตั้งยอด' ? 'xs' : 'sm' }),
      ],
      { alignItems: 'center', margin: 'lg', ...tap }
    ),
  ];
  if (a.type === 'card' && a.known && a.limit) out.push(bar(a.pctUsed, budgetColor(a.pctUsed)));
  if (a.type === 'card' && a.perDay != null) out.push(text(`งบรูดรอบนี้เหลือ ${money(a.budgetLeft)} · ใช้ได้วันละ ~${money(a.perDay)}`, { size: 'xxs', color: C.goldText, margin: 'xs' }));
  if (a.type === 'loan' && a.principal) out.push(bar(a.pctPaid, C.ink));
  return out;
}

/** สรุปยอดทุกบัญชี/บัตร/หนี้ (พิมพ์ "บัญชี") */
export function accountsMessage(accs, totals, ctx) {
  const active = accs.filter((a) => !a.archived);
  const groups = {
    money: active.filter((a) => ['cash', 'bank', 'ewallet'].includes(a.type)),
    invest: active.filter((a) => a.type === 'invest'),
    receivable: active.filter((a) => a.type === 'receivable'),
    card: active.filter((a) => a.type === 'card'),
    loan: active.filter((a) => a.type === 'loan'),
  };
  const body = [
    text('เงินในบัญชีรวม', { size: 'xs', color: C.muted }),
    text(money(totals.cash), { size: 'xxl', weight: 'bold', color: totals.cash < 0 ? C.red : C.ink }),
    box(
      'horizontal',
      [
        box('vertical', [text('หนี้รวม', { size: 'xxs', color: C.muted }), text(money(totals.debt || 0), { size: 'sm', weight: 'bold', color: totals.debt ? C.red : C.ink })], { flex: 1 }),
        box('vertical', [text('ต้องจ่ายเดือนนี้', { size: 'xxs', color: C.muted }), text(money(totals.payThisMonth || 0), { size: 'sm', weight: 'bold' })], { flex: 1 }),
        box('vertical', [text('ความมั่งคั่งสุทธิ', { size: 'xxs', color: C.muted }), text(money(totals.net), { size: 'sm', weight: 'bold', color: totals.net < 0 ? C.red : C.green })], { flex: 1 }),
      ],
      { margin: 'md', backgroundColor: C.chip, cornerRadius: '12px', paddingAll: 'md' }
    ),
  ];
  let room = 18;
  for (const [k, list] of Object.entries(groups)) {
    if (!list.length || room <= 0) continue;
    const part = list.slice(0, room);
    room -= part.length;
    body.push(sep({ margin: 'lg' }), text(SECTION_LABEL[k], { size: 'xs', weight: 'bold', color: C.goldText, margin: 'lg' }), ...part.flatMap((a) => accountRow(a, ctx)));
  }
  if (active.length > 18) body.push(moreLine(active.length - 18, 'บัญชี', ctx, 'wallets'));
  if (active.some((a) => !a.known)) {
    body.push(text('บัญชีที่ขึ้น "ตั้งยอด" พิมพ์ยอดปัจจุบันก่อน เช่น "ยอด กสิกร 12000" แล้วระบบจะคิดยอดคงเหลือให้ทุกครั้งที่จด', { size: 'xxs', color: C.muted, margin: 'lg' }));
  }
  body.push(
    sep({ margin: 'lg' }),
    text('โอน: "โอน 500 กสิกร ไป ทรู" · จ่ายบัตร: "จ่ายบัตร ktc" (จ่ายเต็มบิล)\nผ่อนผ่านบัตร: "เพิ่มผ่อน iPhone 580.56 งวด 12/36 บัตร express"\nหนี้: "จ่ายหนี้ ผ่อนรถ" · ค้างรับ: "ให้ยืม ต้น 500"', { size: 'xxs', color: C.muted, margin: 'md' })
  );
  const footer = ctx?.links?.view ? [btn('เปิดกระเป๋าเงิน', uri(ctx.links.view('wallets')))] : [];
  return flex(
    `กระเป๋าเงิน: รวม ${money(totals.cash)}`,
    bubble({ title: 'กระเป๋าเงิน', subtitle: 'บัญชี · บัตร · หนี้ · ค้างรับ', body, footer, ctx }),
    quickReplies([
      { label: '🏦 เพิ่มบัญชี', text: 'เพิ่มบัญชี' },
      { label: '💳 เพิ่มบัตร', text: 'เพิ่มบัตร' },
      { label: '📱 เพิ่ม e-Wallet', text: 'เพิ่มวอลเล็ท' },
      { label: '🧾 เพิ่มหนี้', text: 'เพิ่มหนี้' },
      { label: '💚 สุขภาพการเงิน', text: 'สุขภาพการเงิน' },
    ])
  );
}

/** ทอง/ลงทุน (พิมพ์ "ทอง" หรือ "ลงทุน") */
export function investMessage(list, totals, ctx, note) {
  const inv = list.filter((a) => a.type === 'invest' && !a.archived);
  const body = inv.length
    ? [
        text('มูลค่ารวม', { size: 'xs', color: C.muted }),
        text(money(totals.invest), { size: 'xxl', weight: 'bold' }),
        text(`ต้นทุน ${money(totals.investCost)}${totals.investGain ? ` · ${totals.investGain >= 0 ? 'กำไร' : 'ขาดทุน'} ${money(Math.abs(totals.investGain))}` : ''}`, { size: 'xs', color: totals.investGain < 0 ? C.red : totals.investGain > 0 ? C.green : C.muted }),
        sep({ margin: 'lg' }),
        ...inv.slice(0, 12).flatMap((a) => accountRow(a, ctx)),
      ]
    : [text('ยังไม่มีบัญชีทอง/ลงทุน', { weight: 'bold' })];
  body.push(
    text(
      'ซื้อทองไม่นับเป็นรายจ่าย เงินแค่ย้ายจากบัญชีไปอยู่ในทอง ยังเป็นทรัพย์สินของเรา\nซื้อ: "ซื้อทอง 7000" (ใส่ชื่อบัญชีต่อท้ายได้)\nขาย: "ขายทอง 8000 เข้า กสิกร"\nอัปเดตมูลค่า: "มูลค่าทอง 15000"',
      { size: 'xxs', color: C.muted, margin: 'lg' }
    )
  );
  const footer = ctx?.links?.view ? [btn('เปิดกระเป๋าเงิน', uri(ctx.links.view('wallets')))] : [];
  return flex(
    note ? truncate(note, 380) : `ทอง · ลงทุน: ${money(totals.invest)}`,
    bubble({ title: 'ทอง · ลงทุน', subtitle: 'เงินออมที่เป็นทรัพย์สิน ไม่ใช่รายจ่าย', body, footer, ctx }),
    quickReplies([
      { label: '🪙 ซื้อทอง 1000', text: 'ซื้อทอง 1000' },
      { label: '💰 ขายทอง', text: 'ขายทอง' },
      { label: '📈 อัปเดตมูลค่า', text: 'มูลค่าทอง' },
      { label: '👛 กระเป๋าเงิน', text: 'บัญชี' },
    ])
  );
}

/** คะแนนสุขภาพการเงิน (พิมพ์ "สุขภาพการเงิน") */
export function healthMessage(ins, ctx) {
  const h = ins.health;
  const gradeColor = { A: C.green, B: C.green, C: C.amber, D: C.amber, F: C.red }[h.grade];
  const pic = ctx?.moods?.[h.mood] || ctx?.logoUrl;
  const body = [
    box(
      'horizontal',
      [
        ...(pic ? [box('vertical', [{ type: 'image', url: pic, size: 'full', aspectRatio: '1:1', aspectMode: 'fit' }], { flex: 0, width: '76px', height: '76px' })] : []),
        box(
          'vertical',
          [
            text('คะแนนสุขภาพการเงิน', { size: 'xs', color: C.muted }),
            box('horizontal', [text(String(h.score), { size: '3xl', weight: 'bold', color: gradeColor, flex: 0 }), text('/100', { size: 'sm', color: C.muted, gravity: 'bottom', margin: 'sm', flex: 0 })]),
            text(`เกรด ${h.grade} · ${h.label}`, { size: 'sm', weight: 'bold', color: gradeColor }),
          ],
          { paddingStart: 'md' }
        ),
      ],
      { alignItems: 'center' }
    ),
    bar(h.score / 100, gradeColor, 8),
    sep({ margin: 'lg' }),
    ...h.parts.flatMap((p) => [
      box('horizontal', [text(p.label, { size: 'sm', weight: 'bold', flex: 5 }), text(`${p.score}/${p.max}`, { size: 'sm', align: 'end', flex: 2, color: p.score / p.max >= 0.7 ? C.green : p.score / p.max >= 0.4 ? C.amber : C.red })], { margin: 'md' }),
      text(p.detail, { size: 'xxs', color: C.muted }),
    ]),
  ];
  if (ins.allowance) body.push(sep({ margin: 'lg' }), row('วันนี้ใช้ได้อีก', `${money(ins.allowance.perDay)}/วัน`, { margin: 'lg' }));
  if (ins.pace.pace != null) body.push(row('คาดว่าใช้ทั้งรอบ', `${money(ins.pace.forecast)} (${Math.round(ins.pace.pace * 100)}% ของปกติ)`));
  if (ins.savings.gapPerMonth) body.push(text(`💡 ออมเพิ่มอีก ~${money(ins.savings.gapPerMonth)}/เดือน จะถึงเป้า 20%`, { size: 'xs', margin: 'md', color: C.goldText }));
  if (ins.debtFreeMonths) body.push(text(`🏁 ปลดหนี้ได้ในอีก ${ins.debtFreeMonths} เดือน ถ้าผ่อนตามงวด`, { size: 'xs', margin: 'sm', color: C.goldText }));
  const footer = ctx?.links?.view ? [btn('ดูข้อมูลเชิงลึกทั้งหมด', uri(ctx.links.view('analysis')))] : [];
  return flex(`สุขภาพการเงิน ${h.score}/100 เกรด ${h.grade}`, bubble({ title: 'สุขภาพการเงิน', subtitle: 'คำนวณจากรายรับ รายจ่าย งบ บัตร และหนี้ของคุณ', body, footer, ctx }));
}

/** เลือกบัญชีอื่นทั้งหมด (ปุ่ม "อื่นๆ" ใต้การ์ดจดสำเร็จ) */
export function walletPickMessage(tx, accounts) {
  const list = accounts.filter((a) => !a.archived && SPENDABLE.includes(a.type));
  return textMsg(
    `"${tx.note}" ${money(tx.amount)} จ่ายจากบัญชีไหน?`,
    quickReplies(list.map((a) => ({ label: `${a.emoji} ${a.name}`, data: `action=wallet&id=${tx.id}&w=${a.id}`, displayText: `จ่ายด้วย ${a.name}` })))
  );
}

/** วิธีเพิ่มบัญชี (พิมพ์ "เพิ่มบัญชี" เฉยๆ) */
export function addAccountHelp(kind, ctx) {
  const ex = {
    bank: ['เพิ่มบัญชี กสิกร 12000', 'เพิ่มบัญชี SCB เงินเก็บ 50000'],
    card: ['เพิ่มบัตร KTC วงเงิน 20000', 'เพิ่มบัตร กสิกร วงเงิน 30000 ใช้ไป 4500'],
    ewallet: ['เพิ่มวอลเล็ท TrueMoney 500', 'เพิ่มวอลเล็ท ShopeePay 200'],
    loan: ['เพิ่มหนี้ ผ่อนรถ 150000 ผ่อน 6500', 'เพิ่มหนี้ กยศ 60000 ผ่อน 1500 ดอก 1'],
    receivable: ['ให้ยืม ต้น 500', 'เพิ่มค้างรับ ลูกค้า A 3000'],
  }[kind] || ['เพิ่มบัญชี กสิกร 12000'];
  const what = { bank: 'บัญชีธนาคาร', card: 'บัตรเครดิต', ewallet: 'e-Wallet', loan: 'หนี้สิน', receivable: 'ค้างรับ' }[kind] || 'บัญชี';
  const lines =
    kind === 'loan'
      ? 'พิมพ์ชื่อหนี้ + ยอดคงค้าง (ใส่ "ผ่อน" = ค่างวดต่อเดือน, "ดอก" = ดอกเบี้ยต่อปี %)\nจ่ายงวด: "จ่ายหนี้ ผ่อนรถ 6500"'
      : kind === 'receivable'
        ? 'ใครยืมเงินเรา พิมพ์ "ให้ยืม ชื่อ ยอด" (ตัดเงินจากบัญชีเริ่มต้น)\nได้คืน: "รับคืน ชื่อ ยอด"'
        : kind === 'card'
      ? 'พิมพ์ชื่อบัตร + วงเงิน (ถ้ามียอดที่ใช้ไปแล้ว ใส่ "ใช้ไป" ต่อท้าย)'
      : 'พิมพ์ชื่อบัญชี + ยอดเงินตอนนี้ (ใส่ชื่อธนาคารในชื่อได้เลย เช่น กสิกร, SCB, กรุงไทย)';
  return textMsg(
    `➕ เพิ่ม${what}\n${lines}\n\nตัวอย่าง:\n${ex.map((e) => `• ${e}`).join('\n')}${ctx?.links?.view ? `\n\nหรือเพิ่มในแอป: ${ctx.links.view('wallets')}` : ''}`,
    quickReplies(ex.map((e) => ({ label: truncate(e, 20), text: e })))
  );
}

export { CATEGORY_MAP };
