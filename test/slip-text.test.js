// สลิป/ใบเสร็จแบบที่คนไทยใช้จริง: ตัวอักษรที่ถอดจากรูป → ยอด วันที่ เวลา เลขอ้างอิง ธนาคาร
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSlipText, mergeSlip, fixDate, slipDate } from '../src/core/slip-text.js';

const now = new Date('2026-12-29T09:00:00Z');
const CASES = [
  ['กสิกร K PLUS', 'โอนเงินสำเร็จ\n29 ธ.ค. 69 14:32 น.\nนาย สมชาย ใจดี\nธ.กสิกรไทย\nxxx-x-x1234-x\nนาง สมหญิง รักดี\nธ.ไทยพาณิชย์\nxxx-x-x5678-x\nเลขที่รายการ:\n016363143258BTF05123\nจำนวน:\n1,250.00 บาท\nค่าธรรมเนียม:\n0.00 บาท\nบันทึกช่วยจำ: ค่าข้าว', { amount: 1250, date: '2026-12-29', time: '14:32', ref: '016363143258BTF05123', bank: 'กสิกรไทย' }],
  ['SCB EASY', 'โอนเงินสำเร็จ\n29 ธ.ค. 2569 - 14:32\nรหัสอ้างอิง: 202612291432ABC12345\nจาก\nนาย สมชาย ใจดี\nxxx-xxx456-7\nไปยัง\nนาง สมหญิง รักดี\nxxx-xxx789-0\nจำนวนเงิน\n500.00', { amount: 500, date: '2026-12-29', time: '14:32', ref: '202612291432ABC12345', receiver: 'นาง สมหญิง รักดี' }],
  ['กรุงไทย NEXT', 'ทำรายการสำเร็จ\nรหัสอ้างอิง\n202612291015KTB0001\nจาก\nนาย สมชาย\nไปยัง\nร้านกาแฟดี\nจำนวนเงิน\n300.00 บาท\nค่าธรรมเนียม\n0.00 บาท\nวันที่ทำรายการ\n29 ธ.ค. 2569 - 10:15', { amount: 300, date: '2026-12-29', time: '10:15', ref: '202612291015KTB0001', receiver: 'ร้านกาแฟดี' }],
  ['Bangkok Bank (EN)', 'Transfer successful\n29 Dec 2026, 10:15\nFrom\nMR SOMCHAI\nTo\nMS SOMYING\nAmount\n2,000.00 THB\nFee\n0.00 THB\nTransaction reference\n2026122910150001\nBangkok Bank', { amount: 2000, date: '2026-12-29', time: '10:15', ref: '2026122910150001', receiver: 'MS SOMYING', bank: 'กรุงเทพ' }],
  ['กรุงศรี KMA', 'โอนเงินสำเร็จ\nจำนวนเงิน 1,000.00 บาท\nค่าธรรมเนียม 0.00 บาท\nวันที่ 29/12/2569 15:20\nเลขที่อ้างอิง BAY2612291520ABCD\nkrungsri', { amount: 1000, date: '2026-12-29', time: '15:20', ref: 'BAY2612291520ABCD', bank: 'กรุงศรี' }],
  ['ออมสิน MyMo', 'ทำรายการสำเร็จ\n29 ธ.ค. 69 10:20\nจำนวนเงิน (บาท)\n1,500.00\nยอดเงินคงเหลือ 12,345.67 บาท\nMyMo', { amount: 1500, date: '2026-12-29', bank: 'ออมสิน' }],
  ['ttb touch', 'โอนเงินสำเร็จ\nจำนวนเงิน\n฿ 750.00\n29 Dec 26 09:41\nttb', { amount: 750, date: '2026-12-29', time: '09:41', bank: 'ทีทีบี' }],
  ['TrueMoney จ่ายร้าน', 'ชำระเงินสำเร็จ\n฿ 45.00\n7-Eleven\nวันที่ 29 ธ.ค. 69 08:10\nรหัสอ้างอิง 50012345678\nTrueMoney', { amount: 45, date: '2026-12-29', time: '08:10', ref: '50012345678', bank: 'TrueMoney Wallet' }],
  ['ShopeePay', 'Payment Successful\n฿120.00\nTo\nร้านป้าแดง\n29 Dec 2026 12:00\nTransaction ID 2612290000012345\nShopeePay', { amount: 120, date: '2026-12-29', time: '12:00', receiver: 'ร้านป้าแดง', bank: 'ShopeePay' }],
  ['เป๋าตัง', 'ชำระเงินสำเร็จ\nจำนวนเงิน 200.00 บาท\nร้านค้า: ร้านข้าวมันไก่\n29 ธ.ค. 2569 11:30 น.\nเป๋าตัง', { amount: 200, receiver: 'ร้านข้าวมันไก่', bank: 'เป๋าตัง' }],
  ['จ่ายบิลค่าไฟ', 'จ่ายบิลสำเร็จ\nการไฟฟ้านครหลวง\nจำนวนเงิน 845.23 บาท\nค่าธรรมเนียม 0.00 บาท\n28/12/2569 20:05', { amount: 845.23, date: '2026-12-28' }],
  ['ใบเสร็จ 7-Eleven', '7-ELEVEN\nสาขา 12345\nTAX#0107542000011\nใบเสร็จรับเงิน/ใบกำกับภาษีอย่างย่อ\nน้ำดื่ม 1 @7.00 7.00\nขนมปัง 25.00\nยอดรวม 32.00\nเงินสด 100.00\nเงินทอน 68.00\nVAT 7% 2.09\n29/12/69 08:15', { amount: 32, date: '2026-12-29', kind: 'receipt' }],
  ['ใบเสร็จร้านอาหาร', 'ร้านส้มตำนัว\nใบเสร็จรับเงิน\nSubtotal 450.00\nService charge 10% 45.00\nVAT 7% 34.65\nGrand Total 529.65\nCash 600.00\nChange 70.35\n29-12-2026 19:30', { amount: 529.65, date: '2026-12-29', kind: 'receipt', receiver: 'ร้านส้มตำนัว' }],
  ['LINE MAN', 'LINE MAN\nคำสั่งซื้อ #LM-261229-123456\nค่าอาหาร ฿250\nค่าส่ง ฿15\nส่วนลด -฿40\nรวมทั้งหมด ฿225\n29 ธ.ค. 69', { amount: 225 }],
  ['สลิปรูดบัตร EDC', 'KTC\nSALE\nMERCHANT: CENTRAL WORLD\nCARD: XXXX XXXX XXXX 1234\nDATE: 29/12/26 TIME: 18:22\nAMOUNT THB 1,299.00\nAPPR CODE 123456', { amount: 1299, date: '2026-12-29', time: '18:22', bank: 'KTC' }],
  ['เงินเข้า', 'เงินเข้า 5,000.00 บาท\nรับเงินจาก นาย ก\n29 ธ.ค. 69 09:00', { amount: 5000, direction: 'income' }],
];

for (const [name, text, want] of CASES) {
  test(`อ่านสลิป: ${name}`, () => {
    const got = readSlipText(text, now);
    assert.ok(got.looksLikeSlip || got.kind === 'receipt', `${name}: ต้องดูออกว่าเป็นสลิป`);
    for (const [k, v] of Object.entries(want)) {
      const actual = k === 'receiver' ? got.party : got[k];
      assert.equal(actual, v, `${name}.${k}`);
    }
  });
}

test('รูปทั่วไปที่ไม่ใช่สลิป ไม่ถูกจดเป็นรายจ่าย', () => {
  for (const t of ['ห้อง 302 ชั้น 5', 'สวัสดีปีใหม่ 2027', 'โปรโมชั่น ลด 50%']) {
    const s = mergeSlip({ isSlip: false, amount: 0 }, t, now);
    assert.equal(s.isSlip, false, t);
  }
});

test('AI ตอบยอดไม่ได้ แต่ตัวอักษรบนรูปมียอด → ยังจดได้', () => {
  const s = mergeSlip({ isSlip: false, amount: 0, date: '2569-12-29' }, 'โอนเงินสำเร็จ\nจำนวนเงิน\n300.00 บาท', now);
  assert.equal(s.isSlip, true);
  assert.equal(s.amount, 300);
  assert.equal(s.date, '2026-12-29');
});

test('วันที่: แก้ พ.ศ. และรูปแบบอังกฤษ', () => {
  assert.equal(fixDate('2569-12-29'), '2026-12-29');
  assert.equal(fixDate('2026-02-30'), '');
  assert.equal(slipDate('Dec 29, 2026'), '2026-12-29');
  assert.equal(slipDate('29.12.69'), '2026-12-29');
});

test('สลิปลงบัญชีของเราตามธนาคาร/แอปบนสลิป', async () => {
  const { createBot } = await import('../src/core/bot.js');
  const db = {};
  const store = { get: async (id) => (db[id] ? structuredClone(db[id]) : null), save: async (u) => void (db[u.id] = structuredClone(u)) };
  let next;
  const bot = createBot({ store, now: () => now, links: {}, ai: { readSlip: async () => next }, getImage: async () => ({ data: 'eA==' }) });
  const say = (text) => bot.handleEvent({ type: 'message', source: { type: 'user', userId: 'U1' }, message: { type: 'text', text } });
  const img = (id) => bot.handleEvent({ type: 'message', source: { type: 'user', userId: 'U1' }, message: { type: 'image', id } });
  await say('เพิ่มบัญชี K PLUS');
  await say('เพิ่มวอลเล็ท ทรูมันนี่');
  next = { isSlip: true, kind: 'transfer', direction: 'expense', amount: 100, date: '2026-12-29', bank: 'กสิกรไทย', receiver: 'ร้าน', ref: 'R1', note: '', categoryId: 'other' };
  await img('a');
  next = { ...next, bank: 'TrueMoney Wallet', ref: 'R2', date: '2027-06-01' };
  await img('b');
  const acc = Object.fromEntries(db.U1.accounts.map((a) => [a.id, a.name]));
  assert.deepEqual(db.U1.txs.map((t) => [acc[t.wallet], t.date]), [['K PLUS', '2026-12-29'], ['ทรูมันนี่', '2026-12-29']]);
});
