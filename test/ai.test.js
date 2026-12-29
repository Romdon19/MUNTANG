import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkersAI, extractJSON } from '../src/ai-workers.js';
import { cleanSlip } from '../src/ai-shared.js';
import { createBot } from '../src/core/bot.js';

test('extractJSON handles objects and JSON wrapped in text', () => {
  assert.deepEqual(extractJSON({ response: { a: 1 } }), { a: 1 });
  assert.deepEqual(extractJSON({ response: 'นี่คือผลลัพธ์ ```json\n{"a": 2}\n``` จบ' }), { a: 2 });
  assert.throws(() => extractJSON({ response: 'อ่านไม่ออก' }));
});

test('cleanSlip fixes loose model output', () => {
  const s = cleanSlip({ isSlip: 'true', amount: '1,250.50 บาท', direction: 'expense', categoryId: 'salary', date: '26/10/2569', note: 'ค่าอาหาร' });
  assert.equal(s.isSlip, true);
  assert.equal(s.amount, 1250.5);
  assert.equal(s.categoryId, 'food'); // หมวดรายรับใช้กับรายจ่ายไม่ได้ → เดาใหม่จาก "ค่าอาหาร"
  assert.equal(s.date, '2026-10-26'); // 26/10/2569 (พ.ศ.) → ค.ศ.
  assert.equal(cleanSlip({ isSlip: true, amount: 50, date: '2026-13-45' }).date, ''); // วันที่ไม่มีจริง → ใช้วันนี้แทน
});

test('Workers AI: โมเดลหลักอ่านยอดไม่ออก → ถอดตัวอักษรด้วยโมเดลสำรองแล้วหายอดเอง', async () => {
  const calls = [];
  const fakeAI = {
    run: async (model, input) => {
      calls.push(model);
      if (input.response_format) return { response: { isSlip: false, kind: 'other', amount: 0, text: '' } };
      if (model.includes('llama')) return { response: 'อ่านไม่ออก' };
      return { response: 'ttb touch\nโอนเงินสำเร็จ\nจำนวนเงิน\n฿ 750.00\n29 Dec 26 09:41\nไปยัง\nร้านป้าแดง' };
    },
  };
  const s = await createWorkersAI(fakeAI).readSlip({ data: 'eA==' }, '2026-12-29');
  assert.equal(s.isSlip, true);
  assert.equal(s.amount, 750);
  assert.equal(s.date, '2026-12-29');
  assert.equal(s.receiver, 'ร้านป้าแดง');
  assert.ok(calls.some((m) => m.includes('gemma')));
});

test('Workers AI: โมเดลหลักล่ม → ยังอ่านจากโมเดลสำรองได้ · ล่มหมด → แจ้ง error', async () => {
  const ok = { run: async (model) => { if (model.includes('llama')) throw new Error('3040: capacity'); return { response: 'ชำระเงินสำเร็จ\nจำนวนเงิน 200.00 บาท\nเป๋าตัง' }; } };
  assert.equal((await createWorkersAI(ok).readSlip({ data: 'eA==' }, '2026-12-29')).amount, 200);
  const down = { run: async () => { throw new Error('daily quota'); } };
  await assert.rejects(() => createWorkersAI(down).readSlip({ data: 'eA==' }, '2026-12-29'), /quota/);
});

test('Workers AI: รูปทั่วไป (ไม่ใช่สลิป) ไม่ลองซ้ำให้เปลืองโควตา', async () => {
  let n = 0;
  const photo = { run: async () => (n++, { response: { isSlip: false, kind: 'other', amount: 0, text: 'แมวนอนบนโซฟา' } }) };
  const s = await createWorkersAI(photo).readSlip({ data: 'eA==' }, '2026-12-29');
  assert.equal(s.isSlip, false);
  assert.equal(n, 1);
});

test('free Workers AI reads a slip end to end (mocked model)', async () => {
  const calls = [];
  const fakeAI = {
    run: async (model, input) => {
      calls.push({ model, input });
      return {
        response: '{"isSlip": true, "kind": "transfer", "direction": "expense", "amount": 320, "date": "2026-10-26", "time": "12:05", "bank": "กสิกรไทย", "sender": "ฉัน", "receiver": "ร้านส้มตำ", "ref": "ABC123", "note": "ค่าอาหาร ร้านส้มตำ", "categoryId": "food"}',
      };
    },
  };
  const ai = createWorkersAI(fakeAI);
  assert.equal(ai.readStatement, undefined);
  const db = {};
  const store = { get: async (id) => (db[id] ? structuredClone(db[id]) : null), save: async (u) => void (db[u.id] = structuredClone(u)) };
  const bot = createBot({ store, ai, links: {}, getImage: async () => ({ data: 'aGVsbG8=', mediaType: 'image/jpeg' }) });
  const r = await bot.handleEvent({ type: 'message', source: { type: 'user', userId: 'U9' }, message: { type: 'image', id: '1' } });
  assert.match(r.messages[0].altText, /อ่านสลิป ฿320/);
  assert.equal(db.U9.txs[0].categoryId, 'food');
  const content = calls[0].input.messages[1].content;
  assert.equal(content[1].image_url.url.startsWith('data:image/jpeg;base64,'), true);

  // PDF ต้องใช้ Claude
  const pdf = await bot.handleEvent({ type: 'message', source: { type: 'user', userId: 'U9' }, message: { type: 'file', id: '2', fileName: 'stmt.pdf', fileSize: 10 } });
  assert.match(pdf.messages[0].text, /Claude/);
});
