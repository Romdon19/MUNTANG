// ตรวจก่อนเปิดให้คนอื่นใช้: ขนาดข้อความไม่เกินที่ LINE รับ, กลุ่มไม่จดแชทคุยเล่น, คำสั่งสรุปที่คนน่าจะพิมพ์
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBot, looksLikeGroupEntry } from '../src/core/bot.js';
import * as ops from '../src/core/ops.js';

const L = 'https://liff.line.me/1234567890-abcdefgh';
const memStore = () => {
  const db = {};
  return { db, get: async (id) => (db[id] ? structuredClone(db[id]) : null), save: async (u) => void (db[u.id] = structuredClone(u)), delete: async () => {} };
};
const mkBot = (store) =>
  createBot({
    store,
    now: () => new Date('2026-11-20T05:00:00Z'),
    links: { dashboard: () => L, export: () => 'https://x/e', view: (n) => `${L}?view=${n}`, edit: (i) => `${L}?view=list&edit=${i}` },
    iconUrl: (k) => `https://muntang.67017078.workers.dev/assets/banks/${k}.png`,
    logoUrl: 'https://muntang.67017078.workers.dev/assets/logo-256.png',
  });
const say = (bot, text, src = { type: 'user', userId: 'U1' }) => bot.handleEvent({ type: 'message', replyToken: 'r', source: src, message: { type: 'text', text } });
const bytes = (o) => new TextEncoder().encode(JSON.stringify(o)).length;

/** ข้อจำกัดของ LINE Messaging API */
function assertLineLimits(messages, label) {
  assert.ok(messages.length <= 5, `${label}: เกิน 5 ข้อความ`);
  for (const m of messages) {
    if (m.type === 'flex') {
      const lim = m.contents.type === 'carousel' ? 50000 : 30000;
      assert.ok(bytes(m.contents) <= lim, `${label}: flex ${bytes(m.contents)} > ${lim}`);
      assert.ok(m.altText.length <= 400, `${label}: altText ยาวเกิน`);
      if (m.contents.type === 'carousel') assert.ok(m.contents.contents.length <= 12, `${label}: carousel เกิน 12`);
    } else if (m.type === 'text') assert.ok(m.text.length <= 5000, `${label}: text ยาวเกิน`);
    assert.ok((m.quickReply?.items?.length || 0) <= 13, `${label}: quick reply เกิน 13`);
    JSON.stringify(m, (k, v) => {
      if (k === 'data' && typeof v === 'string') assert.ok(v.length <= 300, `${label}: postback data ${v.length} > 300`);
      if (k === 'label' && typeof v === 'string') assert.ok(v.length <= 40, `${label}: label ยาวเกิน "${v}"`);
      return v;
    });
  }
}

test('จดหลายรายการในข้อความเดียว: การ์ดไม่เกินขนาด ยกเลิกทั้งชุดได้ และจดไม่เกิน 50 รายการ', async () => {
  const store = memStore();
  const bot = mkBot(store);
  for (const n of [3, 12, 30, 60]) {
    const text = Array.from({ length: n }, (_, i) => `${(i % 19) + 1}/11 ข้าวมันไก่ร้านอร่อยมาก ${50 + i}`).join('\n');
    const { messages } = await say(bot, text, { type: 'user', userId: `U${n}` });
    assertLineLimits(messages, `${n} รายการ`);
    assert.equal(store.db[`U${n}`].txs.length, Math.min(n, 50));
    if (n > 1) {
      const undo = messages[0].quickReply.items.find((x) => x.action.label.includes('ยกเลิก'));
      assert.ok(undo, 'มีปุ่มยกเลิกทั้งหมด');
      await bot.handleEvent({ type: 'postback', replyToken: 'r', source: { type: 'user', userId: `U${n}` }, postback: { data: undo.action.data } });
      assert.equal(store.db[`U${n}`].txs.length, 0, 'ยกเลิกทั้งชุดแล้วรายการหายหมด');
    }
  }
});

test('ผู้ใช้ข้อมูลเต็มที่สุด: ทุกคำสั่งตอบภายในขีดจำกัดของ LINE', async () => {
  const store = memStore();
  const u = ops.newUser('U1');
  for (let i = 0; i < 28; i++) ops.addAccount(u, { name: `บัญชีชื่อยาวมาก ${i}`, type: ['bank', 'ewallet', 'card', 'loan', 'receivable', 'cash'][i % 6], provider: 'kbank', balance: 1000, limit: 5000, principal: 3000, monthlyPayment: 100, installments: 30 });
  for (let i = 0; i < 50; i++) ops.addGoal(u, { name: `เป้าหมายชื่อยาวมากที่ ${i}`, target: 5000 });
  for (let i = 0; i < 100; i++) ops.addRecurring(u, { note: `รายการประจำชื่อยาว ${i}`, amount: 100, day: (i % 28) + 1 });
  for (let i = 0; i < 100; i++) ops.addTrip(u, { name: `ทริปที่ ${i}`, budget: 5000, start: '2026-01-01', end: '2026-01-05' });
  for (let i = 0; i < 2000; i++) ops.addTx(u, { amount: 10 + (i % 300), note: `รายการ ${i}`, date: `2026-11-${String(1 + (i % 19)).padStart(2, '0')}` });
  await store.save(u);
  const bot = mkBot(store);
  for (const cmd of ['สรุป', 'สรุปเดือนนี้', 'สรุปปี', 'บัญชี', 'ทริปทั้งหมด', 'เป้า', 'ประจำ', 'เงินออม', 'หมวด', 'งบ', 'วิธีใช้', 'รายการ', 'ข้าว 50', 'ตั้งค่า']) {
    const { messages } = await say(bot, cmd);
    assert.ok(messages.length, `${cmd}: มีคำตอบ`);
    assertLineLimits(messages, cmd);
  }
});

test('กลุ่ม: ไม่จดตัวเลขที่ไม่ใช่เงิน แต่ยังจดค่าใช้จ่ายจริง', () => {
  for (const t of ['ห้อง 302', 'ชั้น 4', 'ซอย 15', 'บ้านเลขที่ 99', 'น้ำหนัก 65', 'ลูกได้เกรด 4', 'รอ 5 นาที', 'สวัสดีครับ']) assert.equal(looksLikeGroupEntry(t), false, t);
  for (const t of ['ค่าห้อง 4500', 'ค่าไฟ 850', 'กาแฟ 45', 'ห้องพัก 1200 บาท', 'จ่ายค่าเทอม 25000']) assert.equal(looksLikeGroupEntry(t), true, t);
});

test('สรุปปี / สัปดาห์ที่แล้ว เข้าใจ', async () => {
  const store = memStore();
  const bot = mkBot(store);
  await say(bot, 'ข้าว 50');
  assert.match((await say(bot, 'สรุปปี')).messages[0].altText, /ปี 2569/);
  assert.match((await say(bot, 'สัปดาห์ที่แล้ว')).messages[0].altText, /สัปดาห์ที่แล้ว/);
});

test('พิมพ์คำสั่งครอบด้วยเครื่องหมายคำพูดก็เข้าใจ', async () => {
  const bot = mkBot(memStore());
  for (const t of ['"แดชบอร์ด"', 'แดชบอร์ด"', '“แดชบอร์ด”']) {
    assert.match((await say(bot, t)).messages[0].text, /เปิดแดชบอร์ด/, t);
  }
});

test('วางรายการบัตรเครดิต: ตัวเลขในชื่อร้านไม่กลายเป็นรายการใหม่', async () => {
  const { parseEntries } = await import('../src/core/parser.js');
  const accounts = [{ id: 'p', type: 'card', name: 'PLATINUM' }];
  const text = 'วันที่ 27/11/26\n110 บาท บันเทิง EGV 3044 C CON-MALL 8. PLATINUM\n\nวันที่ 30/11/26\n369 บาท เทคโโลยี MICROSOFT*MICROSOFT 365 F. PLATINUM\n\nวันที่ 02/12/26\n159 บาท  อาหาร KFC-12331 (PT RATCHADA). PLATINUM\n\nวันที่ 17/12/26\n4,440 บาท ค่าฟัน RSC DENTAL CLINIC. PLATINUM';
  const { items } = parseEntries(text, { now: new Date('2026-12-29T05:00:00Z'), accounts, defaultWallet: 'cash' });
  assert.deepEqual(items.map((i) => [i.date, i.amount, i.categoryId, i.wallet]), [
    ['2026-11-27', 110, 'fun', 'p'],
    ['2026-11-30', 369, 'subscription', 'p'],
    ['2026-12-02', 159, 'food', 'p'],
    ['2026-12-17', 4440, 'health', 'p'],
  ]);
  // หลายยอดในบรรทัดเดียวยังแยกเหมือนเดิม
  assert.equal(parseEntries('ข้าว 50 กาแฟ 40').items.length, 2);
  assert.equal(parseEntries('100 บาท ข้าว 50 บาท ขนม').items.length, 2);
});

test('ส่งวันที่แยกข้อความ: จำวันที่ไว้ใช้กับรายการในข้อความถัดไป', async () => {
  const store = memStore();
  const bot = mkBot(store);
  assert.match((await say(bot, 'วันที่ 19/11/26')).messages[0].text, /รับวันที่/);
  await say(bot, '89 บาท อาหาร POTATO CORNER');
  await say(bot, 'กาแฟ 50');
  // ข้อความที่จบด้วยวันที่ → รายการข้อความถัดไปได้วันนั้น
  await say(bot, 'วันที่ 17/12/26\n596 บาท กางเกง GQ\n\nวันที่ 18/12/26');
  await say(bot, '120 บาท ข้าว');
  const dates = store.db.U1.txs.map((t) => [t.note, t.date]);
  assert.deepEqual(dates, [
    ['อาหาร POTATO CORNER', '2026-11-19'],
    ['กาแฟ', '2026-11-20'],
    ['กางเกง GQ', '2026-12-17'],
    ['ข้าว', '2026-12-18'],
  ]);
});

test('สรุปบัตร: ยอดค้าง บิลล่าสุด หมวด และรายการ', async () => {
  const store = memStore();
  const bot = mkBot(store);
  await say(bot, 'เพิ่มบัตร KTC PLATINUM วงเงิน 50000');
  await say(bot, 'วันที่ 10/11/26\n4,440 บาท ค่าฟัน RSC DENTAL CLINIC. PLATINUM\n\nวันที่ 12/11/26\n159 บาท อาหาร KFC-12331 PLATINUM');
  await say(bot, 'ตั้งบัตร PLATINUM ตัดรอบ 15 จ่าย 1');
  for (const t of ['สรุปบัตร', 'ยอดบัตร PLATINUM', 'บัตร platinum', 'PLATINUM']) {
    const m = (await say(bot, t)).messages[0];
    assert.match(m.text, /💳 KTC PLATINUM/, t);
    assert.match(m.text, /ยอดค้างทั้งหมด ฿4,599/, t);
  }
  const text = (await say(bot, 'สรุปบัตร PLATINUM')).messages[0].text;
  assert.match(text, /บิลล่าสุด 16 ต\.ค\. – 15 พ\.ย\./);
  assert.match(text, /สุขภาพ ฿4,440/);
  // คำอื่นที่มี "บัตร" ยังจดเป็นรายการปกติ
  assert.match((await say(bot, 'บัตรคอนเสิร์ต 2000')).messages[0].altText, /คอนเสิร์ต/);
});

test('ส่งสลิปตอน AI อ่านไม่สำเร็จ: บอทตอบบอก ไม่เงียบ', async () => {
  const mk = (ai, getImage = async () => ({ data: 'eA==', mediaType: 'image/jpeg' })) =>
    createBot({ store: memStore(), now: () => new Date('2026-11-20T05:00:00Z'), links: { dashboard: () => L, export: () => L, view: () => L, edit: () => L }, ai, getImage });
  const img = (bot) => bot.handleEvent({ type: 'message', replyToken: 'r', source: { type: 'user', userId: 'U1' }, message: { type: 'image', id: 'm1' } });
  const down = mk({ readSlip: async () => { throw new Error('quota exceeded'); }, parseText: async () => [] });
  assert.match((await img(down)).messages[0].text, /ระบบอ่านสลิปไม่ว่าง/);
  const noImg = mk({ readSlip: async () => ({}) }, async () => { throw new Error('404'); });
  assert.match((await img(noImg)).messages[0].text, /โหลดรูปจาก LINE ไม่สำเร็จ/);
  const ok = mk({ readSlip: async () => ({ isSlip: true, amount: 250, type: 'expense', direction: 'expense', note: 'ร้านอาหาร', categoryId: 'food', date: '2026-11-20' }) });
  assert.match(JSON.stringify((await img(ok)).messages), /250/);
});

test('ถามยอดหนี้บัตร: รวมทุกใบ + บิลรอบนี้ · ไม่ไปจ่ายบัตรแทน', async () => {
  const store = memStore();
  const bot = mkBot(store);
  for (const t of ['เพิ่มบัญชี กสิกร', 'เพิ่มบัตร KTC วงเงิน 50000', 'เพิ่มบัตร UOB', 'ตั้งบัตร KTC ตัดรอบ 25 จ่าย 10', 'ยอด KTC 12000', 'ยอด UOB 3000', 'เพิ่มผ่อน iPhone 1500 10 เดือน บัตร KTC']) await say(bot, t);
  for (const t of ['หนี้บัตรตอนนี้กี่บาท', 'เดือนนี้ต้องจ่ายบัตรเท่าไหร่', 'ยอดหนี้', 'จ่ายบัตรเท่าไหร่', 'หนี้ทั้งหมดเท่าไหร่']) {
    const m = (await say(bot, t)).messages[0];
    assert.match(m.text, /หนี้บัตรเครดิตทั้งหมด ฿30,000 \(2 ใบ\)/, t);
    assert.match(m.text, /บิลรอบนี้ที่ต้องจ่าย ฿16,500/, t);
  }
  assert.equal(store.db.U1.transfers.length, 0); // "จ่ายบัตรเท่าไหร่" ต้องไม่จ่ายบัตรจริง
  assert.match((await say(bot, 'หนี้ UOB เท่าไหร่')).messages[0].text, /💳 UOB/);
  assert.doesNotMatch(JSON.stringify((await say(bot, 'บิลค่าไฟเท่าไหร่')).messages), /หนี้บัตรเครดิต/);
});

test('ค่างวดผ่อนที่อยู่ในบิลบัตร ไม่นับซ้ำเป็นยอดรูด · "งวด 6/10" ไม่ใช่วันที่', async () => {
  const store = memStore();
  const bot = mkBot(store);
  for (const t of ['เพิ่มบัญชี กสิกร', 'เพิ่มบัตร PLATINUM วงเงิน 37000', 'ตั้งบัตร PLATINUM ตัดรอบ 17 จ่าย 1']) await say(bot, t);
  const add = (await say(bot, 'เพิ่มผ่อน GQ 596 งวด 6/10 บัตร PLATINUM')).messages[0].text;
  assert.match(add, /งวดละ ฿596 · จ่ายแล้ว 5\/10 งวด/);
  await say(bot, 'เพิ่มผ่อน GARMING 594.20 งวด 2/10 บัตร PLATINUM');
  // บิลที่วางมา มีค่างวดสองรายการปนอยู่กับรายการรูดปกติ
  await say(bot, 'วันที่ 10/11/26\n500 บาท อาหาร PLATINUM\n594.20 บาท นาฬิกา GAMIN. PLATINUM\n596 บาท กางเกง GQ PLATINUM');
  const pay = (await say(bot, 'จ่ายบัตร PLATINUM 1690.20 จาก กสิกร')).messages[0].text;
  assert.match(pay, /รวมค่างวดผ่อน ฿1,190.20/);
  assert.match(pay, /รูดค้าง ฿0/);
  // ยังเป็นรายจ่ายของเดือนนั้นอยู่ครบ
  assert.equal(store.db.U1.txs.reduce((v, t) => v + t.amount, 0), 1690.2);
});
