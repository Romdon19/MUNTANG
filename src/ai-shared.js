// ส่วนกลางของ AI: schema และคำสั่ง (ใช้ร่วมกันระหว่าง Claude และ Cloudflare Workers AI)
import { CATEGORIES, CATEGORY_MAP, guessCategory } from './core/categories.js';
import { mergeSlip } from './core/slip-text.js';

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);
export const CATEGORY_GUIDE = CATEGORIES.map((c) => `${c.id} (${c.type}): ${c.name}`).join('\n');

export const SLIP_SCHEMA = {
  type: 'object',
  properties: {
    isSlip: { type: 'boolean', description: 'true if the image is a bank transfer slip, payment confirmation, or a receipt with a readable total' },
    kind: { type: 'string', enum: ['transfer', 'receipt', 'other'] },
    direction: { type: 'string', enum: ['expense', 'income'] },
    amount: { type: 'number', description: 'Total amount in THB. 0 if unreadable.' },
    date: { type: 'string', description: 'Transaction date as YYYY-MM-DD in the Gregorian calendar (convert Buddhist Era years: subtract 543). Empty string if not visible.' },
    time: { type: 'string', description: 'HH:MM or empty string' },
    bank: { type: 'string', description: 'Bank or wallet name in Thai, e.g. กสิกรไทย, ไทยพาณิชย์, พร้อมเพย์, TrueMoney. Empty string if none.' },
    sender: { type: 'string' },
    receiver: { type: 'string', description: 'Recipient or merchant name' },
    ref: { type: 'string', description: 'Transaction reference / ref no. Empty string if none.' },
    note: { type: 'string', description: 'Short Thai description, e.g. "ค่าอาหาร ร้านส้มตำ" or "โอนให้ สมชาย". Use the memo on the slip when present.' },
    categoryId: { type: 'string', enum: CATEGORY_IDS },
    text: { type: 'string', description: 'All text you can read on the image, copied line by line exactly as printed (Thai stays Thai, keep numbers, dates and labels such as จำนวนเงิน / Amount / รวมทั้งสิ้น). Max 40 lines.' },
  },
  required: ['isSlip', 'kind', 'direction', 'amount', 'date', 'time', 'bank', 'sender', 'receiver', 'ref', 'note', 'categoryId', 'text'],
  additionalProperties: false,
};

export const TEXT_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          note: { type: 'string' },
          amount: { type: 'number' },
          type: { type: 'string', enum: ['expense', 'income'] },
          categoryId: { type: 'string', enum: CATEGORY_IDS },
          date: { type: 'string', description: 'YYYY-MM-DD' },
          wallet: { type: 'string', enum: ['cash', 'bank', 'card'] },
        },
        required: ['note', 'amount', 'type', 'categoryId', 'date', 'wallet'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

export const SYSTEM = `You are the bookkeeping engine of "หมุนตังค์" (Muntang), a Thai personal expense tracker in LINE.
Extract money transactions exactly as shown. Never invent amounts. Notes must be short and in Thai.
Categories (id (type): name):
${CATEGORY_GUIDE}
Pick the category whose type matches the transaction type. Use "other"/"other_income" when unsure.`;

export const slipPrompt = (today) => `Today is ${today} (Asia/Bangkok). The user sent this image in LINE to log their own money.
Read it if it is ANY of these, from any Thai bank, wallet or shop:
- a transfer / payment / bill-payment / top-up slip from a banking or wallet app: K PLUS, MAKE by KBank, SCB EASY, Krungthai NEXT, เป๋าตัง, Bualuang mBanking, KMA Krungsri, ttb touch, MyMo (ออมสิน), BAAC A-Mobile, UOB TMRW, CIMB, KKP, LH Bank, TrueMoney, ShopeePay, LINE BK, Rabbit LINE Pay, GrabPay, PromptPay QR payment
- a credit-card sales slip (EDC), a shop receipt or tax invoice (7-Eleven, Lotus's, Big C, Makro, cafes, restaurants, petrol stations, pharmacies), a food-delivery or ride receipt (LINE MAN, Grab, foodpanda, Robinhood, Bolt), an e-commerce order (Shopee, Lazada, TikTok Shop)
Rules:
- amount = the money actually paid or transferred, after discounts and including VAT/service charge. Labels: จำนวนเงิน, จำนวน, ยอดชำระ, ยอดสุทธิ, รวมทั้งสิ้น, รวมทั้งหมด, Amount, Total, Grand Total. Never use ยอดคงเหลือ/Balance, ค่าธรรมเนียม/Fee, VAT alone, เงินสดรับ/Cash, เงินทอน/Change, points, account or phone numbers.
- Numbers look like 1,250.00 (comma = thousands). Return amount as a plain number, e.g. 1250.
- Dates are often Buddhist Era (2569 or 69 means 2026). Thai months: ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค. Return YYYY-MM-DD in the Gregorian calendar.
- direction is "expense" unless the image clearly shows money received (เงินเข้า, รับเงินจาก, You received).
- receiver = the person or shop paid (for receipts: the shop name at the top). bank = the app/bank that made the payment.
- Always fill "text" with everything you can read, even if you are unsure about the other fields.
If the image has no payment at all (a photo, a chat, a menu without a total), return isSlip=false and amount=0.`;

export const textPrompt = (text, today) => `Today is ${today} (Asia/Bangkok). Words like เมื่อวาน mean yesterday. Default wallet is "cash" unless the text mentions โอน/สแกน (bank) or บัตร (card).
Extract every income/expense item from this LINE message. Return an empty list if there is no money amount.

Message:
"""${text.slice(0, 1000)}"""`;

export const statementPrompt = (today) => `Today is ${today} (Asia/Bangkok). This is a Thai bank account or credit card statement owned by the user.
Extract every transaction row. Money leaving the account is "expense", money coming in is "income".
Skip balance-only rows, opening/closing balance lines and totals. Use the description/memo for "note" (short Thai, e.g. "โอนให้ สมชาย", "ชำระ 7-Eleven").
Use wallet "card" for credit card statements, otherwise "bank". Dates must be YYYY-MM-DD in the Gregorian calendar.
Return an empty list if this is not a statement.`;

/** ตรวจ/เติมค่าผลลัพธ์จาก AI ให้ปลอดภัยก่อนบันทึก (โมเดลฟรีบางตัวไม่ยึด schema เป๊ะ) */
export function cleanSlip(o, now = new Date()) {
  if (!o || typeof o !== 'object') return null;
  const base = cleanSlipFields(o);
  // ตรวจซ้ำจากตัวอักษรบนรูป: AI ตอบยอด/วันที่ผิดรูปแบบหรือบอกว่าไม่ใช่สลิป แต่ข้อความชัดว่าเป็นสลิป → ใช้ค่าที่อ่านเอง
  const merged = mergeSlip(base, typeof o.text === 'string' ? o.text : '', now);
  let categoryId = merged.categoryId;
  if (categoryId === 'other' || categoryId === 'other_income') {
    const g = guessCategory([merged.note, merged.receiver, o.text].filter(Boolean).join(' '));
    if (g && g.type === merged.direction) categoryId = g.id;
  }
  if (!CATEGORY_MAP[categoryId] || CATEGORY_MAP[categoryId].type !== merged.direction) categoryId = merged.direction === 'income' ? 'other_income' : 'other';
  return { ...merged, categoryId };
}

function cleanSlipFields(o) {
  const amount = Number(String(o.amount ?? 0).replace(/[^\d.]/g, '')) || 0;
  const direction = o.direction === 'income' ? 'income' : 'expense';
  let categoryId = CATEGORY_MAP[o.categoryId] ? o.categoryId : direction === 'income' ? 'other_income' : 'other';
  if (CATEGORY_MAP[categoryId].type !== direction) categoryId = direction === 'income' ? 'other_income' : 'other';
  const str = (v) => (v == null ? '' : String(v).slice(0, 80));
  return {
    isSlip: o.isSlip === true || o.isSlip === 'true',
    kind: ['transfer', 'receipt', 'other'].includes(o.kind) ? o.kind : 'other',
    direction,
    amount,
    date: typeof o.date === 'string' ? o.date : '',
    time: /^\d{1,2}:\d{2}$/.test(o.time || '') ? o.time.padStart(5, '0') : '',
    bank: str(o.bank),
    sender: str(o.sender),
    receiver: str(o.receiver),
    ref: str(o.ref),
    note: str(o.note),
    categoryId,
  };
}

export function cleanItems(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((i) => {
      const type = i?.type === 'income' ? 'income' : 'expense';
      const categoryId = CATEGORY_MAP[i?.categoryId]?.type === type ? i.categoryId : type === 'income' ? 'other_income' : 'other';
      return {
        note: String(i?.note || '').slice(0, 120),
        amount: Number(String(i?.amount ?? 0).replace(/[^\d.]/g, '')) || 0,
        type,
        categoryId,
        date: /^\d{4}-\d{2}-\d{2}$/.test(i?.date || '') ? i.date : '',
        wallet: ['cash', 'bank', 'card'].includes(i?.wallet) ? i.wallet : 'cash',
      };
    })
    .filter((i) => i.amount > 0);
}
