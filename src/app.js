// ตัวจัดการ HTTP กลาง (Request -> Response) ใช้ร่วมกันทั้ง Node และ Cloudflare Workers
// คืน null เมื่อไม่ใช่เส้นทาง API เพื่อให้ฝั่ง platform เสิร์ฟไฟล์ static ต่อ
import { createLine } from './line.js';
import { createAI } from './ai.js';
import { createAuth } from './auth.js';
import { setupRichMenu, imagePaths, createMenuLinker } from './richmenu.js';
import { createBot } from './core/bot.js';
import * as ops from './core/ops.js';
import { seedDemo } from './core/demo.js';
import { moodPics } from './core/mood.js';
import { retryOnConflict } from './core/conflict.js';

const DEMO_USER = 'demo-user';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
const text = (body, status = 200, type = 'text/plain; charset=utf-8') => new Response(body, { status, headers: { 'Content-Type': type } });

/**
 * deps:
 *   cfg        ค่าตั้งค่าจาก makeConfig()
 *   store      { get, save }
 *   loadAsset  (path) -> Promise<ArrayBuffer|Uint8Array>  ใช้อ่านรูป rich menu
 *   files?     { put(key, bytes, type), get(key) -> { body, contentType } | null }  เก็บรูปหลักฐาน
 *   speechToText?  (base64Audio) -> Promise<string>  แปลงเสียงเป็นข้อความ
 *   freeAi?    AI สำรองแบบฟรี (Cloudflare Workers AI) ใช้เมื่อไม่ได้ตั้ง ANTHROPIC_API_KEY
 */
export function createApp({ cfg, store, loadAsset, files, speechToText, freeAi }) {
  const line = createLine(cfg);
  // Claude ถ้ามี API key ไม่งั้นใช้ AI ฟรีของ Cloudflare
  const ai = createAI(cfg) || freeAi || null;
  const auth = createAuth(cfg.appSecret);
  const hasLine = !!(cfg.lineChannelSecret && cfg.lineAccessToken);
  const linkMenu = hasLine ? createMenuLinker(cfg) : null;
  // LINE ID ของ OA (อ่านครั้งเดียวต่อ instance) สำหรับปุ่มเชิญเพื่อน
  let oaIdP = null;
  const oaId = () => (hasLine ? (oaIdP ||= line.basicId().catch(() => ((oaIdP = null), null))) : Promise.resolve(null));

  /** ลิงก์และโลโก้ในข้อความ สำหรับสมุดบัญชีหนึ่งเล่ม (ผู้ใช้ หรือกลุ่ม) */
  async function ctxFor(ledgerId, origin) {
    const base = cfg.baseUrl || origin || '';
    const isGroup = /^[CR]/.test(ledgerId || '');
    const dashToken = ledgerId ? await auth.makeToken(ledgerId) : '';
    const exportToken = ledgerId ? await auth.makeToken(ledgerId, 1) : '';
    // กลุ่มใช้ลิงก์โทเคน เพราะ LIFF จะล็อกอินเป็นบัญชีส่วนตัวของคนที่กด
    const useLiff = cfg.liffId && !isGroup;
    const page = (query) => (useLiff ? `https://liff.line.me/${cfg.liffId}${query ? `?${query}` : ''}` : `${base}/app/?t=${dashToken}${query ? `&${query}` : ''}`);
    return {
      logoUrl: `${base}/assets/logo-256.png`,
      moods: moodPics(`${base}/assets`),
      iconUrl: (k) => `${base}/assets/banks/${k}.png`,
      links: {
        dashboard: page(''),
        export: `${base}/api/export.csv?t=${exportToken}`,
        view: (name) => page(`view=${name}`),
        edit: (txId) => page(`view=list&edit=${txId}`),
      },
    };
  }

  /** สร้างบอทสำหรับสมุดบัญชีหนึ่งเล่ม (ลิงก์ในข้อความต้องมีโทเคนของเล่มนั้น) */
  async function botFor(ledgerId, origin) {
    const ctx = await ctxFor(ledgerId, origin);
    const getMedia = (event) => (event.message.imageData ? event.message.imageData : line.content(event.message.id));
    return createBot({
      store,
      ai,
      logoUrl: ctx.logoUrl,
      moods: ctx.moods,
      iconUrl: ctx.iconUrl,
      oaId: await oaId(),
      linkMenu: linkMenu || undefined,
      unlinkMenu: hasLine ? (id) => line.unlinkMenu(id) : undefined,
      links: { dashboard: () => ctx.links.dashboard, export: () => ctx.links.export, view: ctx.links.view, edit: ctx.links.edit },
      getProfile: hasLine ? (id) => (id.startsWith('U') ? line.profile(id) : null) : undefined,
      getGroupName: hasLine ? (id) => line.groupName(id) : undefined,
      getMemberName: hasLine ? (src) => line.memberName(src) : undefined,
      getImage: getMedia,
      files,
      transcribe: speechToText ? async (event) => speechToText((await getMedia(event)).data) : undefined,
    });
  }

  async function userFromRequest(req, url) {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('t');
    return auth.readToken(token);
  }

  /** โหลดผู้ใช้ -> ทำงาน -> บันทึก (ถ้าชนกับคำขออื่นที่บันทึกไปก่อน โหลดใหม่แล้วทำซ้ำ) */
  async function withUser(userId, origin, fn) {
    const bot = await botFor(userId, origin);
    return retryOnConflict(async () => {
      const user = await bot.loadUser(userId);
      const result = await fn(user);
      // ตั้งค่าเสร็จในแอป (หน้า "ติดตั้งครั้งแรก") → เปลี่ยนเป็นริชเมนูฉบับใช้งาน
      if (linkMenu && ops.readyForMainMenu(user)) await linkMenu(user).catch(() => false);
      await store.save(user);
      return result;
    });
  }

  const publicState = (u) => ops.publicState(u, { aiEnabled: !!ai });

  // ---------------- routes ----------------
  const routes = [
    ['POST', /^\/webhook$/, webhook],
    ['GET', /^\/config\.js$/, () =>
      text(`window.MUNTANG_CONFIG=${JSON.stringify({ liffId: cfg.liffId, demoMode: cfg.demoMode, aiEnabled: !!ai })};`, 200, 'application/javascript; charset=utf-8')],
    ['GET', /^\/healthz$/, () => json({ ok: true, line: hasLine, ai: ai ? ai.provider : false, liff: !!cfg.liffId, demo: cfg.demoMode })],
    ['GET', /^\/admin\/setup-richmenu$/, adminRichMenu],
    ['POST', /^\/api\/auth\/liff$/, authLiff],
    ['POST', /^\/api\/auth\/demo$/, authDemo],
    ['POST', /^\/api\/sim\/event$/, simEvent],
    ['GET', /^\/api\/state$/, api((u) => publicState(u))],
    ['POST', /^\/api\/tx$/, api((u, b) => ({ tx: ops.addTx(u, b, 'app') }))],
    ['PATCH', /^\/api\/tx\/([\w-]+)$/, api((u, b, id) => ({ tx: ops.updateTx(u, id, b) }))],
    ['DELETE', /^\/api\/tx\/([\w-]+)$/, api((u, _b, id) => ({ tx: ops.deleteTx(u, id) }))],
    ['POST', /^\/api\/tx\/([\w-]+)\/invest$/, api((u, b, id) => ops.txToInvest(u, id, b.kind))],
    ['PUT', /^\/api\/settings$/, api((u, b) => (ops.applySettings(u, b), publicState(u)))],
    ['POST', /^\/api\/accounts$/, api((u, b) => ({ account: ops.addAccount(u, b) }))],
    ['POST', /^\/api\/accounts\/([\w-]+)\/countall$/, api((u, _b, id) => ({ counted: ops.countAllFor(u, id) }))],
    ['PATCH', /^\/api\/accounts\/([\w-]+)$/, api((u, b, id) => ({ account: ops.updateAccount(u, id, b) }))],
    ['DELETE', /^\/api\/accounts\/([\w-]+)$/, api((u, _b, id, url) => ({ account: ops.deleteAccount(u, id, { purge: url?.searchParams.get('purge') === '1' }) }))],
    ['POST', /^\/api\/transfers$/, api((u, b) => ({ transfer: ops.addTransfer(u, b) }))],
    ['PATCH', /^\/api\/transfers\/([\w-]+)$/, api((u, b, id) => ({ transfer: ops.updateTransfer(u, id, b) }))],
    ['DELETE', /^\/api\/transfers\/([\w-]+)$/, api((u, _b, id) => ({ transfer: ops.deleteTransfer(u, id) }))],
    ['POST', /^\/api\/trips$/, api((u, b) => ({ trip: ops.addTrip(u, b) }))],
    ['PATCH', /^\/api\/trips\/([\w-]+)$/, api((u, b, id) => ({ trip: ops.updateTrip(u, id, b) }))],
    ['DELETE', /^\/api\/trips\/([\w-]+)$/, api((u, _b, id) => ({ trip: ops.deleteTrip(u, id) }))],
    ['POST', /^\/api\/goals$/, api((u, b) => ({ goal: ops.addGoal(u, b) }))],
    ['POST', /^\/api\/goals\/([\w-]+)\/deposit$/, api((u, b, id) => ({ goal: ops.depositGoal(u, id, b.amount) }))],
    ['DELETE', /^\/api\/goals\/([\w-]+)$/, api((u, _b, id) => ({ goal: ops.deleteGoal(u, id) }))],
    ['POST', /^\/api\/recurring$/, api((u, b) => ({ recurring: ops.addRecurring(u, b) }))],
    ['DELETE', /^\/api\/recurring\/([\w-]+)$/, api((u, _b, id) => ({ recurring: ops.deleteRecurring(u, id) }))],
    ['GET', /^\/api\/export\.csv$/, exportCsv],
    ['POST', /^\/api\/me\/clear$/, api((u) => (deleteFiles(u.id), { cleared: ops.clearData(u) }))],
    ['DELETE', /^\/api\/me$/, deleteMe],
    ['GET', /^\/api\/file\/([\w-]+\/[\w-]+\.(?:jpg|png))$/, getFile],
  ];

  function api(fn) {
    return async (req, url, params) => {
      const userId = await userFromRequest(req, url);
      if (!userId) return json({ error: 'unauthorized' }, 401);
      const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await req.json().catch(() => ({}));
      try {
        return json(await withUser(userId, url.origin, (u) => fn(u, body || {}, params[0], url)));
      } catch (e) {
        return json({ error: e.message }, 400);
      }
    };
  }

  async function webhook(req, url, _p, waitUntil) {
    const raw = new Uint8Array(await req.arrayBuffer());
    if (!(await line.verifySignature(raw, req.headers.get('x-line-signature')))) return text('bad signature', 401);
    let body;
    try {
      body = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      return text('bad json', 400);
    }
    // ตอบ LINE ทันที แล้วค่อยประมวลผลเบื้องหลัง
    // เหตุการณ์ของสมุดเล่มเดียวกันทำทีละอันตามลำดับ (ต่างเล่มทำพร้อมกันได้)
    const chains = new Map();
    for (const event of body.events || []) {
      const key = event.source?.groupId || event.source?.roomId || event.source?.userId || '';
      const prev = chains.get(key) || Promise.resolve();
      const job = prev.then(() =>
        (async () => {
          const src = event.source || {};
          const ledgerId = src.groupId || src.roomId || src.userId;
          // ไอคอนกำลังพิมพ์ใช้ได้เฉพาะแชทส่วนตัว
          if (src.type === 'user' && event.type === 'message' && ['image', 'audio', 'file'].includes(event.message.type)) {
            await line.loading(src.userId, 40).catch(() => {});
          }
          const bot = await botFor(ledgerId, url.origin);
          let messages;
          try {
            ({ messages } = await bot.handleEvent(event));
          } catch (e) {
            // งานพังกลางทาง: แชทส่วนตัวตอบขอโทษ ไม่ปล่อยให้เงียบ
            console.error('webhook event failed:', e.message);
            if (src.type !== 'user' || event.type !== 'message' || !event.replyToken) return;
            messages = [{ type: 'text', text: 'ขอโทษนะ หัวหมุนทำงานพลาดไปนิดนึง 😵‍💫 ลองส่งใหม่อีกครั้งได้เลย' }];
          }
          if (messages.length && event.replyToken) await line.reply(event.replyToken, messages);
        })().catch((e) => console.error('webhook event failed:', e.message))
      );
      chains.set(key, job);
      waitUntil(job);
    }
    return text('ok');
  }

  async function adminRichMenu(_req, url) {
    if (!cfg.adminKey || url.searchParams.get('key') !== cfg.adminKey) return text('ต้องใส่ ?key= ให้ตรงกับ APP_SECRET', 403);
    try {
      const layout = url.searchParams.get('layout') || cfg.richMenuLayout || 'duo';
      const load = async (name) => {
        for (const p of imagePaths(name)) {
          const img = await loadAsset(p).catch(() => null);
          if (img) return img;
        }
        return null;
      };
      const r = await setupRichMenu(cfg, load, layout);
      return text(`✅ ตั้ง Rich Menu แบบ ${r.layout} เรียบร้อย (${Object.entries(r.ids).map(([k, v]) => `${k}: ${v}`).join(', ')})${r.layout === 'duo' ? '\nผู้ใช้ใหม่เห็นฉบับเริ่มต้น · ตั้งค่าเสร็จหรือจดรายการแรกแล้วเปลี่ยนเป็นฉบับใช้งานให้เอง' : ''}\nปุ่มแดชบอร์ดเปิดด้วย ${r.dashboard}\nปิดแอป LINE แล้วเปิดใหม่เพื่อดูเมนู`);
    } catch (e) {
      return text(`❌ ${e.message}`, 500);
    }
  }

  async function authLiff(req, url) {
    try {
      const { idToken } = await req.json();
      const { userId, name, pictureUrl } = await line.verifyIdToken(idToken);
      await withUser(userId, url.origin, (user) => {
        if (name && user.name === 'เพื่อนหมุนตังค์') user.name = name;
        if (pictureUrl) user.pictureUrl = pictureUrl;
      });
      return json({ token: await auth.makeToken(userId) });
    } catch (e) {
      return json({ error: e.message }, 401);
    }
  }

  async function authDemo() {
    if (!cfg.demoMode) return json({ error: 'demo disabled' }, 403);
    if (!(await store.get(DEMO_USER))) await store.save(seedDemo(ops.newUser(DEMO_USER)));
    return json({ token: await auth.makeToken(DEMO_USER) });
  }

  async function simEvent(req, url) {
    if (!cfg.demoMode) return json({ error: 'demo disabled' }, 403);
    const { userId, event } = await req.json().catch(() => ({}));
    if (!/^sim-[a-z0-9]{4,24}$/i.test(userId || '')) return json({ error: 'bad userId' }, 400);
    try {
      const bot = await botFor(userId, url.origin);
      return json(await bot.handleEvent({ ...event, source: { type: 'user', userId } }));
    } catch (e) {
      return json({ error: e.message }, 500);
    }
  }

  function deleteFiles(userId) {
    return files?.deletePrefix?.(ops.filesPrefix(userId)).catch((e) => console.error('delete files failed', e.message));
  }

  /** ผู้ใช้ลบบัญชีตัวเอง: ลบแถวในฐานข้อมูล + รูปหลักฐานทั้งหมด */
  async function deleteMe(req, url) {
    const userId = await userFromRequest(req, url);
    if (!userId) return json({ error: 'unauthorized' }, 401);
    await deleteFiles(userId);
    await store.delete(userId);
    return json({ deleted: true });
  }

  /** รูปหลักฐาน: ดูได้เฉพาะเจ้าของสมุดบัญชี */
  async function getFile(req, url, [key]) {
    const userId = await userFromRequest(req, url);
    if (!userId) return json({ error: 'unauthorized' }, 401);
    if (!files || !key.startsWith(`${userId.replace(/[^\w-]/g, '_')}/`)) return json({ error: 'not found' }, 404);
    const f = await files.get(key);
    if (!f) return json({ error: 'not found' }, 404);
    return new Response(f.body, { headers: { 'Content-Type': f.contentType || 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } });
  }

  async function exportCsv(req, url) {
    const userId = await userFromRequest(req, url);
    if (!userId) return json({ error: 'unauthorized' }, 401);
    const bot = await botFor(userId, url.origin);
    const csv = ops.toCSV(await bot.loadUser(userId));
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="muntang-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  return {
    hasLine,
    push: (to, messages) => line.push(to, messages),
    ctxFor,
    /** คืน Response หรือ null (ให้ platform เสิร์ฟไฟล์ static แทน) */
    async handle(req, waitUntil = (p) => p) {
      const url = new URL(req.url);
      for (const [method, re, fn] of routes) {
        const m = url.pathname.match(re);
        if (m && req.method === method) return fn(req, url, m.slice(1), waitUntil);
      }
      if (/^\/(api|admin|webhook)(\/|$)/.test(url.pathname)) return json({ error: 'not found' }, 404);
      return null;
    },
  };
}
