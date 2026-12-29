// อ่านสลิป/ใบเสร็จจาก "ตัวอักษรบนรูป" ด้วยกฎของเราเอง (ไม่พึ่ง AI ให้ตอบถูกทุกช่อง)
// AI ทำหน้าที่แค่ถอดข้อความจากรูป แล้วโค้ดนี้หา ยอดเงิน วันที่ เวลา เลขอ้างอิง ธนาคาร ผู้รับ
// ครอบคลุมสลิปโอนทุกธนาคาร/วอลเล็ทไทย, สลิปพร้อมเพย์/สแกนจ่าย, ใบเสร็จร้านค้า, ใบกำกับภาษี, ใบเสร็จแอปส่งอาหาร
import { extractDate } from './parser.js';
import { PROVIDERS } from './accounts.js';

const MONTHS_EN = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');

/** ปี 2 หลัก/พ.ศ./ค.ศ. → ค.ศ. 4 หลัก */
function fullYear(y) {
  let n = Number(y);
  if (n < 100) n = n >= 50 ? 2500 + n : 2000 + n; // 69 = พ.ศ. 2569, 26 = ค.ศ. 2026
  if (n > 2400) n -= 543;
  return n;
}

function validDate(y, m, d) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100)) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : '';
}

/** วันที่รูปแบบที่ parser ของแชทยังไม่รับ: อังกฤษ, ISO, 29-12-2026, 29.12.69 */
export function slipDate(text, now = new Date()) {
  const s = String(text || '');
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return validDate(fullYear(m[1]), +m[2], +m[3]);
  m = s.match(/(\d{1,2})\s*[-\s]?\s*(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s*[-\s,]?\s*(\d{2,4})/i);
  if (m) return validDate(fullYear(m[3]), MONTHS_EN[m[2].toLowerCase()], +m[1]);
  m = s.match(/(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s*(\d{1,2}),?\s*(\d{2,4})/i);
  if (m) return validDate(fullYear(m[3]), MONTHS_EN[m[1].toLowerCase()], +m[2]);
  m = s.match(/(?<!\d)(\d{1,2})[-.](\d{1,2})[-.](\d{2,4})(?!\d)/);
  if (m) return validDate(fullYear(m[3]), +m[2], +m[1]);
  return extractDate(s, now).date || '';
}

/** วันที่จากผล AI: แก้ปี พ.ศ. ที่ลืมลบ 543 และรูปแบบแปลกๆ */
export function fixDate(v, now = new Date()) {
  const s = String(v || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return validDate(fullYear(m[1]), +m[2], +m[3]);
  return slipDate(s, now);
}

// ยอดเงิน: เลขมีจุดทศนิยม 2 ตำแหน่ง หรือมีคอมมาหลักพัน หรือเลขธรรมดา
const NUM = /(?<![\d.,/:-])(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2}|\d+)(?![\d/:-]|\.\d)/g;
const UNIT = /บาท|baht|thb|฿/i;
// ป้ายบอกยอดที่จ่ายจริง (คะแนนสูง = ชัวร์กว่า)
const STRONG = /(จำนวนเงิน|จํานวนเงิน|ยอดเงินที่โอน|ยอดโอน|ยอดชำระ|ยอดที่ชำระ|ยอดที่ต้องชำระ|ชำระเงิน|ยอดสุทธิ|ยอดรวมสุทธิ|รวมสุทธิ|รวมทั้งสิ้น|ยอดรวมทั้งสิ้น|รวมทั้งหมด|ยอดรวมทั้งหมด|ยอดที่จ่าย|จ่ายทั้งหมด|จำนวนเงินรวม|รวมเงินทั้งสิ้น|grand\s*total|net\s*total|total\s*amount|amount\s*paid|total\s*paid|you\s*paid|net\s*amount|amount\s*\(thb\)|^amount|^total)/i;
const WEAK = /(ยอดรวม|รวมเงิน|รวม|ยอดเงิน|จำนวน|total|amount|ชำระ|paid|price|ราคา)/i;
// บรรทัดที่ไม่ใช่ยอดจ่าย: ยอดคงเหลือ ค่าธรรมเนียม ส่วนลด VAT เงินทอน เงินสดที่ให้ร้าน เลขบัญชี/ภาษี/โทร
const BAD = /(คงเหลือ|balance|ค่าธรรมเนียม|\bfee|ส่วนลด|discount|ภาษีมูลค่าเพิ่ม|\bvat\b|vat\s*\d|ก่อน\s*vat|before\s*vat|เงินทอน|change|เงินสดรับ|รับเงินสด|cash\s*(received|tendered)|tax\s*id|เลขประจำตัว|เลขผู้เสียภาษี|โทร|tel|เบอร์|phone|บัญชี|account|a\/c|ref|อ้างอิง|เลขที่|รหัส|\bno\.|id:|qty|จำนวนชิ้น|ชิ้น|แต้ม|point|คะแนน|สะสม|วงเงิน|limit|ซ้อนทับ)/i;

/** ตัวเลขในบรรทัดที่น่าจะเป็นจำนวนเงิน (ตัดวันที่ เวลา เลขบัญชี เบอร์โทรออก) */
function amountsIn(line) {
  const clean = line
    .replace(/(?<![\d.,])\d{1,2}:\d{2}(?::\d{2})?\s*(น\.|น|am|pm)?(?!\d)|(?<![\d.,])\d{1,2}\.\d{2}\s*(น\.|น)(?![ก-๙])/gi, ' ')
    .replace(/(?<!\d)\d{1,2}\/\d{1,2}\/\d{2,4}(?!\d)/g, ' ')
    .replace(/[x*•]{2,}[\d-]*|\d{3}-\d-\d{5}-\d|\d{2,3}-\d{3,4}-\d{3,4}/gi, ' ');
  const out = [];
  for (const m of clean.matchAll(NUM)) {
    const v = Number(m[1].replace(/,/g, ''));
    if (!(v > 0) || v > 10_000_000) continue;
    const money = /[.,]/.test(m[1]) || UNIT.test(clean.slice(Math.max(0, m.index - 3), m.index + m[0].length + 6));
    out.push({ v, money });
  }
  return out;
}

/** หายอดเงินที่จ่าย/โอนจริงจากข้อความทั้งหมด */
export function slipAmount(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let best = null;
  lines.forEach((line, i) => {
    const strong = STRONG.test(line);
    const weak = !strong && WEAK.test(line);
    if (BAD.test(line) && !strong) return;
    let nums = amountsIn(line);
    // ป้ายอยู่บรรทัดหนึ่ง ตัวเลขอยู่บรรทัดถัดไป ("จำนวนเงิน" / "1,250.00 บาท")
    if (!nums.length && (strong || weak) && lines[i + 1] && !BAD.test(lines[i + 1])) nums = amountsIn(lines[i + 1]).filter((n) => n.money);
    for (const n of nums) {
      const score = (strong ? 30 : weak ? 20 : 0) + (n.money ? 10 : 0) + (UNIT.test(line) ? 3 : 0);
      if (score < 10) continue; // เลขเปล่าๆ ไม่มีป้าย ไม่มีหน่วย ไม่มีทศนิยม = ไม่ใช่ยอดเงิน
      // คะแนนเท่ากัน: ใบเสร็จยอดรวมอยู่ล่าง → เอาบรรทัดหลัง, บรรทัดเดียวกัน → เอาเลขมากกว่า
      if (!best || score > best.score || (score === best.score && (i > best.i || (i === best.i && n.v > best.v)))) best = { v: n.v, score, i };
    }
  });
  return best ? best.v : 0;
}

export function slipTime(text) {
  const t = String(text || '');
  // 14:32 / 14:32:05 / 2:05 PM / 14.32 น. (จุดต้องมี "น." ตามหลัง ไม่งั้นคือทศนิยมของยอดเงิน)
  const m = t.match(/(?<![\d.,])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\s*(am|pm)?(?!\d)/i) || t.match(/(?<![\d.,])([01]?\d|2[0-3])\.([0-5]\d)\s*(น)/);
  if (!m) return '';
  let h = +m[1];
  if (/pm/i.test(m[3] || '') && h < 12) h += 12;
  return `${pad(h)}:${m[2]}`;
}

export function slipRef(text) {
  const m = String(text || '').match(/(?:เลขที่รายการ|รหัสอ้างอิง|หมายเลขอ้างอิง|เลขที่อ้างอิง|เลขอ้างอิง|รหัสรายการ|เลขที่ใบเสร็จ|เลขที่ใบกำกับ|transaction\s*(?:id|no\.?|ref(?:erence)?)|ref(?:erence)?\s*(?:no\.?|id|code)?|receipt\s*no\.?|order\s*(?:id|no\.?))\s*[:：#.]?\s*([A-Za-z0-9][A-Za-z0-9-]{5,})/i);
  if (m) return m[1];
  // ป้ายอยู่บรรทัดหนึ่ง เลขอยู่บรรทัดถัดไป
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim());
  for (let i = 0; i < lines.length - 1; i++) {
    if (/^(เลขที่รายการ|รหัสอ้างอิง|หมายเลขอ้างอิง|เลขที่อ้างอิง|เลขอ้างอิง|รหัสรายการ|transaction\s*(id|no\.?|ref(erence)?)|ref(erence)?(\s*no\.?)?)\s*[:：]?$/i.test(lines[i]) && /^[A-Za-z0-9][A-Za-z0-9-]{5,}$/.test(lines[i + 1])) return lines[i + 1];
  }
  return '';
}

export function slipBank(text) {
  const t = String(text || '').toLowerCase();
  // คำเฉพาะของแต่ละแอป (ชื่อธนาคารบนสลิปมักเป็นโลโก้ อ่านได้แค่ชื่อแอป)
  const extra = { kbank: ['make by kbank', 'k+', 'kasikorn'], scb: ['scb easy', 'siam commercial'], ktb: ['krungthai', 'krung thai', 'next'], bbl: ['bangkok bank', 'bualuang'], bay: ['krungsri', 'ayudhya'], gsb: ['government savings'], ttb: ['ttb touch'], truemoney: ['ทรูมันนี่', 'truemoney'], paotang: ['เป๋าตัง'], linepay: ['line bk', 'rabbit'] };
  for (const p of PROVIDERS) {
    const words = [...p.words, ...(extra[p.id] || [])].filter((w) => w.length >= 3);
    if (words.some((w) => t.includes(w))) return p.name;
  }
  if (/พร้อมเพย์|promptpay/i.test(t)) return 'พร้อมเพย์';
  return '';
}

/** ชื่อผู้รับ/ร้าน: บรรทัดหลังคำว่า "ไปยัง / ผู้รับ / ถึง / To" หรือชื่อร้านบรรทัดบนของใบเสร็จ */
export function slipParty(text, kind) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const label = /^(ไปยัง|ไปที่|ถึง|ผู้รับ(?:เงิน)?|ชื่อผู้รับ|โอนให้|จ่ายให้|ร้านค้า|ชื่อร้าน|merchant|to|payee|receiver|biller)\s*[:：]?\s*(.*)$/i;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(label);
    if (!m) continue;
    const name = (m[2] || lines[i + 1] || '').replace(/x{2,}[-\dx]*|\d{3}-\d-\d{5}-\d/gi, '').trim();
    if (name && !/^\d/.test(name) && name.length <= 60) return name;
  }
  if (kind === 'receipt') {
    const top = lines.slice(0, 4).find((l) => /\p{L}{3,}/u.test(l) && !/ใบเสร็จ|receipt|tax|invoice|ใบกำกับ|สาขา|branch|โทร|tel/i.test(l) && !/^\d/.test(l));
    if (top) return top.slice(0, 40);
  }
  return '';
}

const SLIP_WORDS = /(เงินเข้า|รับเงิน|คำสั่งซื้อ|order|ค่าอาหาร|ค่าส่ง|\bsale\b|appr(oval)?\s*code|merchant|โอนเงินสำเร็จ|โอนสำเร็จ|ทำรายการสำเร็จ|รายการสำเร็จ|ชำระเงินสำเร็จ|จ่ายเงินสำเร็จ|จ่ายบิลสำเร็จ|เติมเงินสำเร็จ|ชำระสำเร็จ|สำเร็จ|successful|success|completed|transfer|โอนเงิน|พร้อมเพย์|promptpay|ใบเสร็จ|ใบกำกับภาษี|receipt|tax\s*invoice|invoice|จำนวนเงิน|รวมทั้งสิ้น|ยอดสุทธิ|grand\s*total|ผู้รับ|ไปยัง)/i;
const RECEIPT_WORDS = /(ใบเสร็จ|ใบกำกับภาษี|receipt|tax\s*invoice|invoice|รวมทั้งสิ้น|ยอดสุทธิ|grand\s*total|subtotal|ราคา|qty|จำนวน\s*\d+\s*(ชิ้น|รายการ)|pos|cashier|แคชเชียร์)/i;
const INCOME_WORDS = /(เงินเข้า|รับเงินจาก|ได้รับเงิน|you\s*received|received\s*from|รับโอน)/i;

/** อ่านทุกอย่างจากข้อความบนรูป → ข้อมูลสลิป (ช่องไหนหาไม่เจอ = ค่าว่าง) */
export function readSlipText(text, now = new Date()) {
  const s = String(text || '');
  const kind = RECEIPT_WORDS.test(s) && !/โอนเงินสำเร็จ|โอนสำเร็จ|transfer\s*success/i.test(s) ? 'receipt' : SLIP_WORDS.test(s) ? 'transfer' : 'other';
  const amount = slipAmount(s);
  return {
    looksLikeSlip: SLIP_WORDS.test(s),
    kind,
    direction: INCOME_WORDS.test(s) ? 'income' : 'expense',
    amount,
    date: slipDate(s, now),
    time: slipTime(s),
    ref: slipRef(s),
    bank: slipBank(s),
    party: slipParty(s, kind),
  };
}

/**
 * รวมผลจาก AI (ช่องที่ AI ตอบ) กับผลอ่านจากตัวอักษร (กฎของเรา)
 * AI ตอบยอดไม่ได้/ผิดรูปแบบ → ใช้ยอดจากตัวอักษร · AI บอกไม่ใช่สลิปแต่ตัวอักษรเป็นสลิปชัด → ถือเป็นสลิป
 */
export function mergeSlip(ai, text, now = new Date()) {
  const fromText = readSlipText(text, now);
  const a = ai || {};
  const amount = a.amount > 0 ? a.amount : fromText.amount;
  const isSlip = amount > 0 && (a.isSlip === true || fromText.looksLikeSlip);
  const kind = a.kind && a.kind !== 'other' ? a.kind : fromText.kind;
  const receiver = a.receiver || (fromText.direction === 'expense' ? fromText.party : '');
  const sender = a.sender || (fromText.direction === 'income' ? fromText.party : '');
  return {
    isSlip,
    kind,
    direction: a.direction === 'income' || (!a.direction && fromText.direction === 'income') ? 'income' : 'expense',
    amount,
    date: fixDate(a.date, now) || fromText.date,
    time: a.time || fromText.time,
    bank: a.bank || fromText.bank,
    sender,
    receiver,
    ref: a.ref || fromText.ref,
    note: a.note || (kind === 'receipt' && receiver ? receiver : ''),
    categoryId: a.categoryId,
  };
}
