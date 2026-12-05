// ทอง/ลงทุน: ซื้อ = โอนเข้า (ไม่ใช่รายจ่าย) · ขาย = โอนออก (+ กำไรเป็นรายรับ) · มูลค่าตอนนี้ใส่เอง
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../src/core/bot.js';
import * as ops from '../src/core/ops.js';
import { accountTotals } from '../src/core/accounts.js';

const clock = () => new Date('2026-12-05T05:00:00Z');
function setup() {
  const db = {};
  const store = { get: async (id) => (db[id] ? structuredClone(db[id]) : null), save: async (u) => void (db[u.id] = structuredClone(u)) };
  const bot = createBot({ store, now: clock, links: { dashboard: () => 'd', export: () => 'e' } });
  const say = (text) => bot.handleEvent({ type: 'message', replyToken: 'r', source: { type: 'user', userId: 'U1' }, message: { type: 'text', text } });
  return { db, say };
}
const acc = (u, type) => ops.accountList(u, clock()).find((a) => a.type === type);

test('ซื้อทองในแชท: ไม่เป็นรายจ่าย เงินย้ายจากบัญชีไปทอง ความมั่งคั่งไม่ลด', async () => {
  const { db, say } = setup();
  await say('เพิ่มบัญชี กสิกร 20000');
  const before = accountTotals(ops.accountList(db.U1, clock())).net;
  await say('ซื้อทอง 7000');
  await say('ออมทอง 1,000 กสิกร');
  const u = db.U1;
  assert.equal(u.txs.length, 0, 'ไม่มีรายจ่าย');
  assert.equal(ops.summaryFor(u, 'month', clock()).expense, 0);
  const gold = acc(u, 'invest');
  assert.equal(gold.name, 'ทอง');
  assert.equal(gold.balance, 8000);
  assert.equal(ops.accountList(u, clock()).find((a) => a.name === 'กสิกร').balance, 12000);
  const t = accountTotals(ops.accountList(u, clock()));
  assert.equal(t.invest, 8000);
  assert.equal(t.net, before, 'ซื้อทองแล้วความมั่งคั่งเท่าเดิม');
});

test('ขนมชื่อทองยังเป็นรายจ่าย', async () => {
  const { db, say } = setup();
  for (const t of ['ทองหยอด 50', 'ฝอยทอง 40', 'ทองม้วน 35']) await say(t);
  assert.equal(db.U1.txs.length, 3);
  assert.ok(!db.U1.accounts.some((a) => a.type === 'invest'));
});

test('มูลค่าตอนนี้ + ขายบางส่วน + ขายหมดได้กำไร', async () => {
  const { db, say } = setup();
  await say('เพิ่มบัญชี กสิกร 20000');
  await say('ซื้อทอง 8000');
  await say('มูลค่าทอง 8500');
  let g = acc(db.U1, 'invest');
  assert.equal(g.worth, 8500);
  assert.equal(g.gain, 500);
  await say('ขายทอง 3000 เข้า กสิกร');
  g = acc(db.U1, 'invest');
  assert.equal(g.balance, 5000);
  assert.equal(g.worth, 5500);
  await say('ขายทองหมด 7000');
  g = acc(db.U1, 'invest');
  assert.equal(g.balance, 0);
  assert.equal(g.worth, 0);
  const inc = db.U1.txs.filter((t) => t.type === 'income');
  assert.equal(inc.length, 1);
  assert.equal(inc[0].amount, 2000);
  assert.equal(inc[0].categoryId, 'invest');
  assert.equal(ops.accountList(db.U1, clock()).find((a) => a.name === 'กสิกร').balance, 22000);
});

test('ขายหมดขาดทุน: ปิดยอดทองเป็น 0 ไม่มีรายรับ', async () => {
  const { db, say } = setup();
  await say('เพิ่มบัญชี กสิกร 20000');
  await say('ซื้อทอง 8000');
  await say('ขายทองหมด 7500');
  assert.equal(acc(db.U1, 'invest').balance, 0);
  assert.equal(db.U1.txs.length, 0);
  assert.equal(ops.accountList(db.U1, clock()).find((a) => a.name === 'กสิกร').balance, 19500);
});

test('รายจ่าย "ซื้อทอง" ที่จดไปแล้ว → เปลี่ยนเป็นการลงทุน', () => {
  const u = ops.newUser('U2');
  ops.addAccount(u, { type: 'bank', name: 'SCB', balance: 10000 });
  const scb = u.accounts.find((a) => a.name === 'SCB').id;
  const tx = ops.addTx(u, { amount: 7000, note: 'ซื้อทอง', wallet: scb, date: '2026-12-01' });
  assert.equal(ops.summaryFor(u, 'month', clock()).expense, 7000);
  const r = ops.txToInvest(u, tx.id, 'gold', clock());
  assert.equal(u.txs.length, 0);
  assert.equal(r.transfer.date, '2026-12-01');
  assert.equal(r.transfer.from, scb);
  assert.equal(ops.summaryFor(u, 'month', clock()).expense, 0);
  assert.equal(ops.accountList(u, clock()).find((a) => a.id === scb).balance, 3000);
  assert.equal(acc(u, 'invest').balance, 7000);
});

test('บัญชีทองในแอป: น้ำหนัก มูลค่า ชนิด และล้างค่าเมื่อเปลี่ยนประเภท', () => {
  const u = ops.newUser('U3');
  const a = ops.addAccount(u, { type: 'invest', asset: 'gold', name: 'ออมทอง', balance: 15000, value: 16200, weight: 7.622 });
  let g = ops.accountList(u, clock()).find((x) => x.id === a.id);
  assert.equal(g.balance, 15000);
  assert.equal(g.worth, 16200);
  assert.equal(g.weight, 7.622);
  ops.updateAccount(u, a.id, { type: 'invest', value: '' });
  g = ops.accountList(u, clock()).find((x) => x.id === a.id);
  assert.equal(g.worth, 15000);
  ops.updateAccount(u, a.id, { type: 'bank', name: 'ออมทอง' });
  assert.ok(!('weight' in u.accounts.find((x) => x.id === a.id)));
});
