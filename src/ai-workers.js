// AI ฟรีผ่าน Cloudflare Workers AI (ใช้โควตาฟรีรายวันของบัญชี Cloudflare ไม่ต้องมี API key)
// รองรับ: อ่านสลิป/ใบเสร็จจากรูป + แปลประโยคยาว · ไม่รองรับ PDF (ใช้ Claude แทน)
import { readSlipText } from './core/slip-text.js';
import { SYSTEM, SLIP_SCHEMA, TEXT_SCHEMA, slipPrompt, textPrompt, cleanSlip, cleanItems } from './ai-shared.js';

// โมเดลอ่านรูปสำรอง: ตัวแรกอ่านไม่ออก/ล่ม → ลองตัวถัดไป (Gemma 3 อ่านภาษาไทยได้ดี)
export const VISION_FALLBACKS = ['@cf/google/gemma-3-12b-it', '@cf/mistralai/mistral-small-3.1-24b-instruct'];

const OCR_PROMPT = `Copy ALL text printed in this image, line by line, exactly as written. Keep Thai as Thai and keep every number, date, time and label (e.g. จำนวนเงิน, Amount, รวมทั้งสิ้น). Output only the text, nothing else.`;

export const DEFAULT_WORKERS_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';

/** ดึง JSON ออกจากคำตอบ (บางครั้งได้เป็น object บางครั้งเป็นข้อความที่มี JSON อยู่ข้างใน) */
export function extractJSON(res) {
  const v = res?.response ?? res?.result?.response ?? res;
  if (v && typeof v === 'object') return v;
  const s = String(v || '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON in model output');
  return JSON.parse(s.slice(start, end + 1));
}

export function createWorkersAI(ai, model = DEFAULT_WORKERS_MODEL, { fallbacks = VISION_FALLBACKS } = {}) {
  if (!ai) return null;

  async function ask(content, schema, use = model) {
    const messages = [
      { role: 'system', content: `${SYSTEM}\nReply with JSON only, matching this JSON schema:\n${JSON.stringify(schema)}` },
      { role: 'user', content },
    ];
    let res;
    try {
      res = await ai.run(use, { messages, response_format: { type: 'json_schema', json_schema: schema }, max_tokens: 2000, temperature: 0 });
    } catch (e) {
      // บางโมเดลไม่รับ response_format → ถามแบบไม่บังคับรูปแบบ แล้วดึง JSON ออกจากคำตอบเอง
      res = await ai.run(use, { messages, max_tokens: 2000, temperature: 0 });
    }
    return extractJSON(res);
  }

  /** ถอดตัวอักษรจากรูปอย่างเดียว (งานง่ายกว่า โมเดลเล็กทำได้แม่นกว่าการตอบ JSON หลายช่อง) */
  async function ocr(image, use) {
    const res = await ai.run(use, {
      messages: [{ role: 'user', content: [{ type: 'text', text: OCR_PROMPT }, image] }],
      max_tokens: 1500,
      temperature: 0,
    });
    const v = res?.response ?? res?.result?.response ?? res;
    return typeof v === 'string' ? v : JSON.stringify(v ?? '');
  }

  return {
    provider: 'workers-ai',
    /** img: { data: base64, mediaType } */
    async readSlip(img, today) {
      const image = { type: 'image_url', image_url: { url: `data:${img.mediaType || 'image/jpeg'};base64,${img.data}` } };
      const now = new Date(`${today}T12:00:00+07:00`);
      let first = null;
      let raw = null;
      let lastErr = null;
      // 1) โมเดลหลักตอบเป็นช่องๆ + ข้อความบนรูป → ตรวจซ้ำด้วยกฎของเรา
      try {
        raw = await ask([{ type: 'text', text: slipPrompt(today) }, image], SLIP_SCHEMA);
        first = cleanSlip(raw, now);
        if (first?.isSlip && first.amount > 0) return first;
      } catch (e) {
        lastErr = e;
      }
      // รูปทั่วไปที่ AI บอกชัดว่าไม่ใช่สลิป และข้อความบนรูปไม่มีคำแบบสลิป → ไม่ต้องเปลืองโควตาลองซ้ำ
      const rawText = typeof raw?.text === 'string' ? raw.text.trim() : '';
      const slipish = raw && (raw.isSlip === true || raw.isSlip === 'true' || Number(String(raw.amount ?? 0).replace(/[^\d.]/g, '')) > 0 || (raw.kind && raw.kind !== 'other') || readSlipText(rawText, now).looksLikeSlip);
      if (raw && !slipish && rawText) return first;
      // 2) ยังไม่ได้ยอด → ให้โมเดล (หลัก แล้วตัวสำรอง) ถอดตัวอักษรอย่างเดียว แล้วโค้ดเราหา ยอด/วันที่/เลขอ้างอิง เอง
      const order = [model, ...fallbacks.filter((m) => m !== model)];
      for (const use of raw && !slipish ? order.slice(1, 2) : order) {
        try {
          const text = await ocr(image, use);
          const s = cleanSlip({ ...(first || {}), isSlip: first?.isSlip, amount: first?.amount || 0, text }, now);
          if (s?.isSlip && s.amount > 0) return s;
        } catch (e) {
          lastErr = e;
        }
      }
      if (first) return first;
      throw lastErr || new Error('slip unreadable');
    },
    async parseText(text, today) {
      const out = await ask(textPrompt(text, today), TEXT_SCHEMA);
      return cleanItems(out.items);
    },
    // readStatement: ไม่มี — โมเดลฟรีอ่าน PDF ไม่ได้
  };
}
