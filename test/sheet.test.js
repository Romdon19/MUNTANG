// วางงบรายเดือนที่ก๊อปมาจากตาราง: "ชื่อ (บัญชี) -฿ยอด" — จ่ายบัตร/จ่ายหนี้/โอนเก็บ ไม่นับเป็นรายจ่าย
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEntries } from '../src/core/parser.js';

const now = new Date('2026-12-31T05:00:00Z');
const accounts = [
  { id: 'cash', type: 'cash', name: 'เงินสด' },
  { id: 'bkk', type: 'bank', name: 'กรุงเทพ', provider: 'bbl' },
  { id: 'ktb', type: 'bank', name: 'กรุงไทย', provider: 'ktb' },
  { id: 'scb', type: 'bank', name: 'SCB', provider: 'scb' },
  { id: 'rbac', type: 'bank', name: 'SCB RBAC', provider: 'scb' },
  { id: 'kb', type: 'bank', name: 'กสิกร', provider: 'kbank' },
  { id: 'ktbc', type: 'card', name: 'KTB credit card', provider: 'ktb' },
  { id: 'ktc', type: 'card', name: 'KTC', provider: 'ktc' },
  { id: 'loan', type: 'loan', name: 'กยศ' },
];
const SHEET = 'Salary\t(BKK)\t฿61,425.00\nInternet\t(KTB)\t-฿400.00\nเดินทาง\t(KTB)\t-฿1,000.00\nRBAC\t(SCB)\t-฿6,250.00\nROOM\t(BKK)\t-฿3,401.00\nRBAC จ่ายหนี้ \t(SCB)\t-฿3,746.00\nDON Ipad (13)\t\t-฿900.00\nKTB credit card\t(Kbank)\t-฿12,961.69\nKTC credit card\tKTC\t-฿1,614.47\nจ่ายหนี้  เดะ\t(KTB กยศ)\t-฿31,100.00';
const run = (text) => parseEntries(text, { now, accounts, defaultWallet: 'cash', incomeWallet: 'bkk' }).items.map((i) => (i.transfer ? ['โอน', i.amount, i.from, i.to] : [i.type, i.amount, i.categoryId, i.wallet]));
const WANT = [
  ['income', 61425, 'salary', 'bkk'],
  ['expense', 400, 'bills', 'ktb'],
  ['expense', 1000, 'transport', 'ktb'],
  ['โอน', 6250, 'scb', 'rbac'],
  ['expense', 3401, 'housing', 'bkk'],
  ['expense', 3746, 'installment', 'scb'],
  ['expense', 900, 'gadget', 'cash'],
  ['โอน', 12961.69, 'kb', 'ktbc'],
  ['โอน', 1614.47, 'bkk', 'ktc'],
  ['โอน', 31100, 'ktb', 'loan'],
];

test('งบรายเดือนแบบตาราง (มีแท็บ)', () => assert.deepEqual(run(SHEET), WANT));
test('งบรายเดือน: แท็บกลายเป็นช่องว่างตอนวางในมือถือ', () => assert.deepEqual(run(SHEET.replace(/\t+/g, ' ')), WANT));
test('พิมพ์เองแบบ "ชื่อ (บัญชี) -ยอด" ไม่มี ฿', () => {
  assert.deepEqual(run('Internet (KTB) -400\nROOM (BKK) -3401'), [['expense', 400, 'bills', 'ktb'], ['expense', 3401, 'housing', 'bkk']]);
});
test('ไม่มีบัตรในแอป: จ่ายบัตรนับเป็นรายจ่ายหมวดผ่อนชำระ ไม่ใช่โอนเข้าบัญชีธนาคารชื่อคล้ายกัน', () => {
  const accs = accounts.filter((a) => a.type !== 'card');
  const items = parseEntries('KTB credit card\t(Kbank)\t-฿12,961.69\nข้าว 50', { now, accounts: accs, defaultWallet: 'cash', incomeWallet: 'bkk' }).items;
  assert.deepEqual(items.map((i) => [i.transfer ? 'โอน' : i.type, i.categoryId, i.wallet]), [['expense', 'installment', 'kb'], ['expense', 'food', 'cash']]);
});
test('ข้อความแชทปกติไม่เข้าโหมดตาราง', () => {
  assert.equal(parseEntries('ข้าว 50 กาแฟ 40', { now, accounts }).items.length, 2);
  assert.equal(parseEntries('ค่าไฟ (บ้าน) 850', { now, accounts }).items[0].amount, 850);
});
