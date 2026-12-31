// แดชบอร์ดหมุนตังค์ (LIFF) แบบมินิมอล: หน้าหลัก · รายการ · ＋จด · วิเคราะห์ · กระเป๋า (เมนู/งบ เปิดจากหน้าหลัก)
// mountDashboard(root, backend, { logoUrl, moods, view, edit, acct })
import { money } from '../core/format.js';
import { todayStr, thaiDate, TH_DAYS, TH_MONTHS, weekday, cycleOf, shiftCycle, diffDays, addDays } from '../core/dates.js';
import { summarize } from '../core/ops.js';
import { moodFor } from '../core/mood.js';
import { badgeSvg, countsIn } from '../core/accounts.js';
import { guessCategory } from '../core/categories.js';
import { sticker } from './stickers.js';
import { catIcon } from './cat-icons.js';
import { newOnboard, onboardHTML, onboardAction, onboardAddCat, onboardPayload } from './onboard.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SOURCE_LABEL = { chat: 'แชท', slip: 'สลิป', app: 'แอป', ai: 'AI', recurring: 'ประจำ', pdf: 'PDF' };
const TABS = ['home', 'analysis', 'budget', 'list', 'settings', 'wallets', 'report'];
const DAY_FULL = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

// ไอคอนเส้นบางแบบมินิมอล
const ICON = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  analysis: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  report: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M14 3.2A9 9 0 0 1 20.8 10H14z"/>',
  wallets: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M16 14h2"/>',
  budget: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M14 3.2A9 9 0 0 1 20.8 10H14z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  goal: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12h.01"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  slip: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
};
const icon = (name, cls = '') => `<svg class="mt-ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

export function mountDashboard(root, backend, opts = {}) {
  const st = {
    data: null,
    tab: TABS.includes(opts.view) ? opts.view : 'home',
    cycle: null, // รอบบัญชีที่กำลังดู { from, to, label, startDay }
    q: '',
    type: 'all',
    cat: '',
    side: 'expense', // หน้า หมวด/งบ: รายจ่าย | รายรับ
    more: false, // ดูเพิ่มในหน้าสรุป
    sheet: null,
    toast: '',
    error: '',
    pendingEdit: opts.edit || null,
    pendingAcct: opts.acct || null,
    wallet: '', // กรองรายการตามบัญชี
    listMode: 'list', // รายการ | ปฏิทิน | สลิป
    rp: { period: 'cycle', offset: 0, tab: 'overview', chart: 'donut', show: { income: true, expense: true, transfer: true, debt: false } }, // หน้ารายงาน
    day: '', // วันที่เลือกในปฏิทิน
    an: opts.trip ? 'trip' : 'overview', // แท็บย่อยหน้าวิเคราะห์: ภาพรวม | หมวด · บัญชี | สุขภาพการเงิน
    ob: null, // หน้า "ติดตั้งครั้งแรก" (ถ้าเปิดอยู่)
    trip: opts.trip || '', // ทริปที่เปิดดูในแท็บวิเคราะห์ › ทริป
    dd: '', // dropdown ที่เปิดอยู่ (เช่น tx-wallet)
    tripF: '', // กรองหน้ารายการตามทริป
    obAuto: opts.view === 'onboard' ? 'open' : 'check',
  };

  root.classList.add('mt-app');
  root.innerHTML = `<div class="mt-loading"><img src="${esc(opts.logoUrl || '')}" alt=""><span>กำลังหมุน...</span></div>`;

  // รูปนายหัวหมุนตามอารมณ์ (ถ้าไม่มีรูป ใช้โลโก้แทน)
  const moodImg = (level) => opts.moods?.[level] || opts.logoUrl || '';
  const cat = (id) => st.data.categories.find((c) => c.id === id) || st.data.categories.find((c) => c.id === 'other');
  const wallet = (id) => st.data.wallets.find((w) => w.id === id) || st.data.wallets[0];
  const acctById = (id) => st.data.accounts.find((a) => a.id === id);
  const activeAccts = () => st.data.accounts.filter((a) => !a.archived);
  // ตัวเลือกบัญชีในฟอร์ม (บัญชีที่ซ่อนแล้วแสดงเฉพาะถ้ารายการนั้นใช้อยู่)
  const walletOptions = (cur) =>
    st.data.accounts
      .filter((a) => (!a.archived && ['cash', 'bank', 'ewallet', 'card'].includes(a.type)) || a.id === cur)
      .map((a) => `<option value="${a.id}" ${a.id === cur ? 'selected' : ''}>${a.emoji} ${esc(a.name)}</option>`)
      .join('');
  const isCurrentCycle = () => st.cycle.from === st.data.budget.from;

  /**
   * dropdown ที่ทำเอง (โชว์โลโก้ได้ ซึ่ง <select> ของระบบทำไม่ได้)
   * items: [{ v, ic, label, sub }] · act/data = ปุ่มตัวเลือกส่งไปตัวจัดการคลิก
   */
  const dropdown = (key, cur, items, act, data = '') => {
    const open = st.dd === key;
    const sel = items.find((x) => x.v === cur) || items[0];
    const row = (x) => `<span class="mt-dd-ic">${x.ic}</span><span class="mt-dd-t"><b>${x.label}</b>${x.sub ? `<small>${x.sub}</small>` : ''}</span>`;
    return `<div class="mt-dd ${open ? 'is-open' : ''}">
      <button type="button" class="mt-dd-b" data-act="ddtoggle" data-dd="${key}" aria-haspopup="listbox" aria-expanded="${open}">${sel ? row(sel) : ''}<span class="mt-dd-chev" aria-hidden="true">▾</span></button>
      ${open ? `<div class="mt-dd-list" role="listbox">${items.map((x) => `<button type="button" role="option" aria-selected="${x.v === cur}" class="mt-dd-o ${x.v === cur ? 'is-on' : ''}" data-act="${act}" ${data} data-v="${x.v}">${row(x)}${x.v === cur ? '<i aria-hidden="true">✓</i>' : ''}</button>`).join('')}</div>` : ''}
    </div>`;
  };
  const acctSubText = (a) => (a.type === 'card' || a.type === 'loan' ? `ค้าง ${money(a.type === 'card' ? a.totalUsed ?? a.used ?? 0 : a.used || 0)}` : a.known ? money(a.balance) : 'ยังไม่ตั้งยอด');
  /** เลือกบัญชี: dropdown โลโก้ธนาคารจริง */
  const acctPicker = (form, field, cur, list) =>
    dropdown(`${form}-${field}`, cur, list.map((a) => ({ v: a.id, ic: acctImg(a.icon, 'is-sm'), label: esc(a.name), sub: `<span class="num">${acctSubText(a)}</span>` })), 'pickacct', `data-form="${form}" data-field="${field}"`) +
    `<input type="hidden" name="${field}" value="${esc(cur || '')}">`;
  const spendable = (cur) => st.data.accounts.filter((a) => (!a.archived && ['cash', 'bank', 'ewallet', 'card'].includes(a.type)) || a.id === cur);

  /** วันที่: ช่องเต็มแถว + ปุ่มลัด วันนี้/เมื่อวาน */
  const datePicker = (form, id, val, extra = '') => {
    const t = todayStr();
    const q = [[t, 'วันนี้'], [addDays(t, -1), 'เมื่อวาน'], [addDays(t, -2), 'เมื่อวานซืน']];
    return `<div class="mt-datepick">${sticker('cal', 30)}<input id="${id}" name="date" type="date" value="${val}" max="${t}" ${extra}>
      <span class="mt-datepick-q">${q.map(([d, l]) => `<button type="button" class="mt-chip ${val === d ? 'is-on' : ''}" data-act="pickdate" data-form="${form}" data-v="${d}">${l}</button>`).join('')}</span></div>`;
  };

  async function refresh() {
    try {
      st.data = await backend.state();
      st.error = '';
      const startDay = st.data.settings.cycleStartDay || 1;
      if (!st.cycle || st.cycle.startDay !== startDay) st.cycle = { ...cycleOf(todayStr(), startDay), startDay };
      if (st.pendingEdit) {
        const tx = st.data.txs.find((t) => t.id === st.pendingEdit);
        if (tx) st.sheet = { kind: 'tx', tx };
        st.pendingEdit = null;
      }
      // ผู้ใช้ใหม่ที่ยังไม่ตั้งค่า → เปิดหน้าติดตั้งครั้งแรกให้เอง (ครั้งเดียว)
      // (ลิงก์ ?view=onboard จากริชเมนูฉบับเริ่มต้น: คนที่ตั้งค่าแล้วไปหน้าหลักแทน)
      if (!st.data.settings.onboarded && (st.obAuto === 'open' || (st.obAuto === 'check' && !st.data.txs.length && !backend.reset))) st.ob = newOnboard(st.data);
      st.obAuto = null;
      if (st.pendingAcct) {
        if (acctById(st.pendingAcct)) st.sheet = { kind: 'acct', id: st.pendingAcct };
        st.pendingAcct = null;
      }
    } catch (e) {
      st.error = e.message;
    }
    render();
  }

  function toast(msg) {
    st.toast = msg;
    render();
    clearTimeout(toast.t);
    toast.t = setTimeout(() => {
      st.toast = '';
      render();
    }, 2200);
  }

  /** เหรียญทองเด้งขึ้นตอนบันทึก */
  function coinBurst() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const wrap = document.createElement('div');
    wrap.className = 'mt-coins';
    for (let i = 0; i < 9; i++) {
      const c = document.createElement('i');
      c.style.setProperty('--x', `${Math.round((Math.random() - 0.5) * 220)}px`);
      c.style.setProperty('--y', `${-Math.round(140 + Math.random() * 220)}px`);
      c.style.animationDelay = `${i * 40}ms`;
      wrap.append(c);
    }
    root.append(wrap);
    setTimeout(() => wrap.remove(), 1400);
  }

  async function act(fn, msg) {
    try {
      await fn();
      st.sheet = null;
      st.dd = '';
      await refresh();
      if (msg) toast(msg);
      return true;
    } catch (e) {
      toast(`ทำรายการไม่สำเร็จ: ${e.message}`);
      return false;
    }
  }

  // ---------------- helpers ----------------
  function cycleTxs(cycle = st.cycle) {
    return st.data.txs.filter((t) => t.date >= cycle.from && t.date <= cycle.to);
  }
  const byNewest = (a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1);

  function cycleSwitch() {
    const cur = cycleOf(todayStr(), st.cycle.startDay);
    return `
      <div class="mt-range">
        <button data-act="month" data-d="-1" aria-label="รอบก่อน">‹</button>
        <span class="num">${st.cycle.label}</span>
        <button data-act="month" data-d="1" aria-label="รอบถัดไป" ${st.cycle.from >= cur.from ? 'disabled' : ''}>›</button>
      </div>`;
  }

  function bar(p, color = 'var(--gold)', cls = '') {
    return `<span class="mt-bar-t ${cls}"><span style="width:${Math.min(100, Math.max(2, (p || 0) * 100))}%;background:${color}"></span></span>`;
  }
  const budgetTone = (p) => (p >= 1 ? 'var(--red)' : p >= 0.8 ? 'var(--amber)' : 'var(--gold)');

  /** หัวการ์ดแบบสติกเกอร์: ไอคอน + ชื่อ + ลิงก์ขวา */
  const stkHead = (stk, title, right = '') => `<div class="mt-card-h has-stk"><span class="mt-stk-w">${sticker(stk, 36)}</span><h3>${title}</h3>${right}</div>`;

  function txItem(t) {
    const k = cat(t.categoryId);
    const inc = t.type === 'income';
    return `<li><button class="mt-tx" data-act="edit" data-id="${t.id}">
      <span class="mt-tx-ic" aria-hidden="true">${catIcon(k, 30)}</span>
      <span class="mt-tx-main"><span class="mt-tx-note">${esc(t.note)}${t.attachment ? ' <span class="mt-sub">· สลิป</span>' : ''}</span><span class="mt-sub">${t.instName ? `ค่างวดผ่อน ${esc(t.instName)} · ` : ''}${esc(k.name)} · ${t.by ? `โดย ${esc(t.by)}` : esc(wallet(t.wallet).name)}</span></span>
      <span class="num mt-amt ${inc ? 'is-inc' : ''}">${inc ? '+' : ''}${money(t.amount)}</span>
    </button></li>`;
  }

  // ---------------- สรุป ----------------
  function profileCard() {
    const u = st.data.user;
    const tier = st.data.tier;
    const avatar = u.pictureUrl || opts.logoUrl;
    return `
      <section class="mt-card mt-profile">
        ${avatar ? `<img src="${esc(avatar)}" alt="">` : ''}
        <div class="mt-profile-main">
          <b>${esc(u.name)}</b>
          <span class="mt-sub">${/^[CR]/.test(u.id) ? 'สมุดบัญชีกลุ่ม' : `จดต่อเนื่อง ${st.data.streak} วัน`}</span>
        </div>
        <span class="mt-tier" title="ระดับการจดต่อเนื่อง">${esc(tier.name)}</span>
      </section>`;
  }

  /** โดนัทสัดส่วนรายจ่าย: 5 หมวดแรก + อื่นๆ */
  function donut(s) {
    const top = s.cats.slice(0, 5);
    const rest = s.cats.slice(5).reduce((a, c) => a + c.total, 0);
    const parts = top.map((c) => ({ v: c.total, color: cat(c.id).color, label: cat(c.id).name }));
    if (rest > 0) parts.push({ v: rest, color: 'var(--faint)', label: 'อื่นๆ' });
    return donutParts(parts, 'รายจ่าย', short(s.expense), 'สัดส่วนรายจ่ายตามหมวด');
  }

  /** โดนัททั่วไป: parts = [{ v, color, label }] */
  function donutParts(parts, centerLabel, centerValue, aria, big = false) {
    parts = parts.filter((p) => p.v > 0);
    const total = parts.reduce((a, p) => a + p.v, 0);
    const R = 52, r = 34, cx = 64, cy = 64;
    let a0 = -Math.PI / 2;
    const gap = parts.length > 1 ? 0.025 : 0;
    const arcs = total
      ? parts
          .map((p) => {
            const a1 = a0 + (p.v / total) * Math.PI * 2;
            const s0 = a0 + gap / 2, s1 = Math.max(s0 + 0.001, a1 - gap / 2);
            const large = s1 - s0 > Math.PI ? 1 : 0;
            const pt = (rad, ang) => `${cx + rad * Math.cos(ang)},${cy + rad * Math.sin(ang)}`;
            a0 = a1;
            if (parts.length === 1) return `<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="${p.color}" stroke-width="${R - r}"><title>${esc(p.label)} ${money(p.v)}</title></circle>`;
            return `<path d="M${pt(R, s0)}A${R},${R} 0 ${large} 1 ${pt(R, s1)}L${pt(r, s1)}A${r},${r} 0 ${large} 0 ${pt(r, s0)}Z" fill="${p.color}"><title>${esc(p.label)} ${money(p.v)} (${Math.round((p.v / total) * 100)}%)</title></path>`;
          })
          .join('')
      : `<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="var(--track)" stroke-width="${R - r}"></circle>`;
    return `<svg class="mt-donut ${big ? 'is-big' : ''}" viewBox="0 0 128 128" role="img" aria-label="${esc(aria)}">${arcs}
      <text x="64" y="60" text-anchor="middle" class="mt-donut-l">${esc(centerLabel)}</text>
      <text x="64" y="78" text-anchor="middle" class="mt-donut-v">${esc(centerValue)}</text></svg>`;
  }

  function homeView() {
    const txs = cycleTxs();
    const s = summarize(txs);
    const b = st.data.budget;
    const cur = isCurrentCycle();
    const recent = [...txs].sort(byNewest).slice(0, 6);
    const m = moodFor(b);
    const u = st.data.user;
    const avatar = u.pictureUrl;
    const heroPic = moodImg('idle');
    return `
      <div class="mt-top">
        ${opts.logoUrl ? `<span class="mt-top-logo"><img src="${esc(opts.logoUrl)}" alt=""></span>` : ''}
        <span class="mt-top-t"><b>หมุนตังค์</b><small>${esc(u.name)}</small></span>
        ${backend.canExpand?.() ? `<button class="mt-expand" data-act="expand" aria-label="เปิดเต็มจอในเบราว์เซอร์">⤢ เต็มจอ</button>` : ''}
        <button class="mt-avatar" data-act="tab" data-tab="settings" aria-label="เมนูและตั้งค่า">${avatar ? `<img src="${esc(avatar)}" alt="">` : icon('user')}</button>
      </div>
      <div class="mt-top-cycle">${cycleSwitch()}</div>
      <section class="mt-card mt-hero">
        <div class="mt-hero-top">
          <div class="mt-hero-main">
            <div class="mt-hero-l"><span>เหลือเก็บ${cur ? 'รอบนี้' : ''}</span><span>${s.count} รายการ</span></div>
            <div class="mt-hero-n num ${s.net < 0 ? 'is-neg' : ''}">${money(s.net)}</div>
          </div>
          ${heroPic ? `<img class="mt-hero-pic" src="${esc(heroPic)}" alt="">` : ''}
        </div>
        <div class="mt-hero-row">
          <div><span><i class="mt-key is-inc"></i>รายรับ</span><b class="num">${money(s.income)}</b></div>
          <div><span><i class="mt-key is-exp"></i>รายจ่าย</span><b class="num">${money(s.expense)}</b></div>
        </div>
        ${
          cur && b.total
            ? `<button class="mt-budgetline" data-act="tab" data-tab="budget">
                <div><span>งบ ${money(b.total)}</span><b class="${b.remaining < 0 ? 'is-bad' : ''}">${b.remaining >= 0 ? `เหลือ ${money(b.remaining)} · วันละ ~${money(b.perDayLeft)}` : `เกินงบ ${money(-b.remaining)}`}</b></div>
                ${bar(b.pct, b.pct >= 1 ? 'var(--red)' : 'var(--accent)')}
              </button>`
            : cur
              ? `<button class="mt-budgetline" data-act="tab" data-tab="budget"><div><span>ยังไม่ได้ตั้งงบ</span><b>ตั้งงบ ›</b></div></button>`
              : ''
        }
      </section>
      ${
        cur
          ? `<section class="mt-mood" data-level="${m.level}">
              ${moodImg(m.level) ? `<img src="${esc(moodImg(m.level))}" alt="">` : ''}
              <div><b>${esc(m.title)}</b><span>${esc(m.line)}</span></div>
            </section>`
          : ''
      }
      ${activeTripStrip()}
      ${walletStrip()}
      <section class="mt-card mt-card-stk">
        ${stkHead('doc', 'ล่าสุด', '<button class="mt-link" data-act="tab" data-tab="list">ทั้งหมด ›</button>')}
        ${recent.length ? `<ul class="mt-txs">${recent.map(txItem).join('')}</ul>` : '<p class="mt-empty">ยังไม่มีรายการ · กดปุ่ม ＋ ด้านล่าง หรือพิมพ์ "ข้าว 50" ในแชท</p>'}
      </section>`;
  }

  // ---------------- วิเคราะห์ ----------------
  function dailyChart(s) {
    const dim = diffDays(st.cycle.from, st.cycle.to) + 1;
    const today = todayStr();
    const dates = Array.from({ length: dim }, (_, i) => addDays(st.cycle.from, i));
    const lastDay = today >= st.cycle.from && today <= st.cycle.to ? diffDays(st.cycle.from, today) + 1 : dim;
    const vals = dates.map((d) => s.byDay[d] || 0);
    const nice = niceMax(Math.max(...vals, 1));
    const avg = vals.slice(0, lastDay).reduce((a, b) => a + b, 0) / Math.max(1, lastDay);
    const W = 340, H = 150, L = 34, R = 6, T = 12, B = 20;
    const bw = (W - L - R) / dim;
    const y = (v) => T + (H - T - B) * (1 - v / nice);
    const bars = vals
      .map((v, i) => {
        const x = L + i * bw + 1;
        const w = Math.max(2, bw - 2);
        const h = (H - T - B) * (v / nice);
        return `<g class="mt-bar${i + 1 > lastDay ? ' is-future' : ''}" data-tip="${thaiDate(dates[i], { year: false })} (${TH_DAYS[weekday(dates[i])]}) · ${money(v)}">
          <rect x="${x - 1}" y="${T}" width="${bw}" height="${H - T - B}" fill="transparent"></rect>
          ${v > 0 ? `<path d="${roundTop(x, y(v), w, h)}" fill="var(--gold)"></path>` : ''}
        </g>`;
      })
      .join('');
    const ticks = [0, nice / 2, nice]
      .map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="mt-grid"></line><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="mt-axis">${short(v)}</text>`)
      .join('');
    const xl = [0, 7, 14, 21, dim - 1]
      .map((i) => `<text x="${L + (i + 0.5) * bw}" y="${H - 5}" text-anchor="middle" class="mt-axis">${Number(dates[i].slice(8, 10))}</text>`)
      .join('');
    const avgLine = avg > 0 ? `<line x1="${L}" x2="${W - R}" y1="${y(avg)}" y2="${y(avg)}" class="mt-avg"></line>` : '';
    return { avg, svg: `<div class="mt-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟรายจ่ายรายวัน ${st.cycle.label}">${ticks}${avgLine}${bars}${xl}</svg><div class="mt-tip" hidden></div></div>` };
  }

  // ---------------- ข้อมูลเชิงลึก ----------------
  /** วงแหวนคะแนน 0-100 */
  function gauge(score, color) {
    const R = 44;
    const C = 2 * Math.PI * R;
    return `<svg class="mt-gauge" viewBox="0 0 110 110" role="img" aria-label="คะแนน ${score} จาก 100">
      <circle cx="55" cy="55" r="${R}" fill="none" stroke="var(--track)" stroke-width="8"/>
      <circle cx="55" cy="55" r="${R}" fill="none" stroke="var(--accent)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(C * score) / 100} ${C}" transform="rotate(-90 55 55)"/>
      <text x="55" y="52" text-anchor="middle" class="mt-gauge-v">${score}</text><text x="55" y="72" text-anchor="middle" class="mt-gauge-l">/ 100</text></svg>`;
  }
  const gradeColor = (g) => ({ A: 'var(--ink)', B: 'var(--ink)', C: 'var(--amber)', D: 'var(--amber)', F: 'var(--red)' })[g];

  /** เดือน (YYYY-MM) ย้อนหลัง n เดือนจาก month */
  const monthsBack = (month, n) =>
    Array.from({ length: n }, (_, i) => {
      const [y, m] = month.split('-').map(Number);
      return new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1)).toISOString().slice(0, 7);
    });

  /** แท่งคู่รายรับ-รายจ่าย: buckets = [{ label, tip, inc, exp }] */
  function barsChart(buckets, aria) {
    const n = buckets.length;
    const max = niceMax(Math.max(1, ...buckets.map((b) => Math.max(b.inc, b.exp))));
    const W = 340, H = 150, L = 34, B = 20, T = 8;
    const cw = (W - L) / n;
    const y = (v) => T + (H - T - B) * (1 - v / max);
    const every = Math.ceil(n / 12);
    const bars = buckets
      .map((v, i) => {
        const bw = Math.max(1.5, cw * 0.36);
        const x = L + i * cw + (cw - bw * 2 - 1) / 2;
        return `<g class="mt-bar" data-tip="${esc(v.tip)} · รับ ${money(v.inc)} · จ่าย ${money(v.exp)}">
          <rect x="${L + i * cw}" y="${T}" width="${cw}" height="${H - T - B}" fill="transparent"/>
          ${v.inc ? `<path d="${roundTop(x, y(v.inc), bw, H - B - y(v.inc))}" fill="var(--c-inc)"/>` : ''}
          ${v.exp ? `<path d="${roundTop(x + bw + 1, y(v.exp), bw, H - B - y(v.exp))}" fill="var(--c-exp)"/>` : ''}
          ${i % every === 0 ? `<text x="${L + i * cw + cw / 2}" y="${H - 5}" text-anchor="middle" class="mt-axis">${esc(v.label)}</text>` : ''}</g>`;
      })
      .join('');
    const grid = [0, 0.5, 1].map((f) => `<line x1="${L}" x2="${W}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="var(--border)"/><text x="${L - 4}" y="${y(max * f) + 3}" text-anchor="end" class="mt-axis">${short(max * f)}</text>`).join('');
    return `<div class="mt-chart"><svg viewBox="0 0 ${W} ${H}" class="mt-svg" role="img" aria-label="${esc(aria)}">${grid}${bars}</svg><div class="mt-tip" hidden></div></div>
      <div class="mt-legend-i"><span><i style="background:var(--c-inc)"></i>รายรับ</span><span><i style="background:var(--c-exp)"></i>รายจ่าย</span></div>`;
  }

  /** รายรับ-รายจ่าย 12 เดือนล่าสุด */
  function yearChart() {
    const months = monthsBack(todayStr().slice(0, 7), 12);
    const sums = Object.fromEntries(months.map((k) => [k, { inc: 0, exp: 0 }]));
    for (const t of st.data.txs) {
      const k = t.date.slice(0, 7);
      if (sums[k]) sums[k][t.type === 'income' ? 'inc' : 'exp'] += t.amount;
    }
    return barsChart(
      months.map((k) => ({ ...sums[k], label: TH_MONTHS[Number(k.slice(5)) - 1].replace('.', '').slice(0, 3), tip: thaiMonthOf(k) })),
      'รายรับรายจ่าย 12 เดือน'
    );
  }
  const thaiMonthOf = (k) => `${TH_MONTHS[Number(k.slice(5)) - 1]} ${String(Number(k.slice(0, 4)) + 543).slice(2)}`;

  // ---------------- รายงาน ----------------
  const PERIODS = [
    ['all', 'ทั้งหมด'],
    ['day', 'วัน'],
    ['week', 'สัปดาห์'],
    ['cycle', 'เดือน'],
    ['quarter', 'ไตรมาส'],
    ['year', 'ปี'],
  ];

  /** ช่วงเวลาของรายงาน (offset = เลื่อนย้อน/ไปข้างหน้า) */
  function periodRange(period, offset) {
    const today = todayStr();
    const startDay = st.data.settings.cycleStartDay || 1;
    if (period === 'day') {
      const d = addDays(today, offset);
      return { from: d, to: d, label: `${TH_DAYS[weekday(d)]} ${thaiDate(d)}` };
    }
    if (period === 'week') {
      const mon = addDays(today, -((weekday(today) + 6) % 7) + offset * 7);
      const sun = addDays(mon, 6);
      return { from: mon, to: sun, label: `${thaiDate(mon, { year: false })} - ${thaiDate(sun)}` };
    }
    if (period === 'cycle') {
      const c = shiftCycle(cycleOf(today, startDay), offset, startDay);
      return { from: c.from, to: c.to, label: c.label };
    }
    if (period === 'quarter') {
      const [y, m] = today.split('-').map(Number);
      const qi = Math.floor((m - 1) / 3) + offset;
      const yy = y + Math.floor(qi / 4);
      const q = ((qi % 4) + 4) % 4;
      const from = `${yy}-${String(q * 3 + 1).padStart(2, '0')}-01`;
      const end = new Date(Date.UTC(yy, q * 3 + 3, 0)).toISOString().slice(0, 10);
      return { from, to: end, label: `ไตรมาส ${q + 1}/${yy + 543}` };
    }
    if (period === 'year') {
      const yy = Number(today.slice(0, 4)) + offset;
      return { from: `${yy}-01-01`, to: `${yy}-12-31`, label: `ปี ${yy + 543}` };
    }
    const dates = [...st.data.txs.map((t) => t.date), ...st.data.transfers.map((x) => x.date)].sort();
    return { from: dates[0] || today, to: today, label: 'ทั้งหมด' };
  }

  /** ประเภทการโอน: จ่ายบัตร / จ่ายหนี้ / ยืม / ให้ยืม / ได้คืน / โอนระหว่างบัญชี */
  function transferKind(x) {
    const f = wallet(x.from)?.type;
    const t = wallet(x.to)?.type;
    if (t === 'card') return 'จ่ายบัตรเครดิต';
    if (t === 'loan') return 'จ่ายหนี้';
    if (f === 'loan') return 'ยืมเงิน';
    if (t === 'receivable') return 'ให้ยืม';
    if (f === 'receivable') return 'ได้เงินคืน';
    if (t === 'cash') return 'กดเงินสด';
    return 'โอนระหว่างบัญชี';
  }

  /** แท่งตามช่วงเวลา: วัน/สัปดาห์/เดือน = รายวัน, ไตรมาส/ปี/ทั้งหมด = รายเดือน */
  function periodBuckets(range, txs) {
    const daily = diffDays(range.from, range.to) <= 31;
    const keys = [];
    if (daily) for (let i = 0; i <= diffDays(range.from, range.to); i++) keys.push(addDays(range.from, i));
    else {
      let k = range.from.slice(0, 7);
      while (k <= range.to.slice(0, 7) && keys.length < 120) {
        keys.push(k);
        const [y, m] = k.split('-').map(Number);
        k = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
      }
    }
    const sums = Object.fromEntries(keys.map((k) => [k, { inc: 0, exp: 0 }]));
    for (const t of txs) {
      const k = daily ? t.date : t.date.slice(0, 7);
      if (sums[k]) sums[k][t.type === 'income' ? 'inc' : 'exp'] += t.amount;
    }
    return keys.map((k) => ({ ...sums[k], label: daily ? String(Number(k.slice(8))) : TH_MONTHS[Number(k.slice(5)) - 1].replace('.', '').slice(0, 3), tip: daily ? thaiDate(k) : thaiMonthOf(k) }));
  }

  const TYPE_COLOR = { income: 'var(--c-inc)', expense: 'var(--c-exp)', transfer: 'var(--c-xfer)', debt: 'var(--c-debt)' };

  function reportView(mode = 'overview') {
    const rp = st.rp;
    if (mode === 'overview') rp.tab = 'overview';
    else if (rp.tab === 'overview') rp.tab = 'expense';
    const range = periodRange(rp.period, rp.offset);
    const txs = st.data.txs.filter((t) => t.date >= range.from && t.date <= range.to);
    const xfers = st.data.transfers.filter((x) => x.date >= range.from && x.date <= range.to);
    const s = summarize(txs);
    const xferTotal = xfers.reduce((a, x) => a + x.amount, 0);
    const t = st.data.accountTotals;
    const debtAccts = st.data.accounts.filter((a) => !a.archived && a.known && isLiab(a) && a.used > 0);
    const incCount = txs.filter((x) => x.type === 'income').length;
    const expCount = txs.length - incCount;
    const tabBtn = (v, l) => `<button class="mt-pill ${rp.tab === v ? 'is-on' : ''}" data-act="rptab" data-v="${v}">${l}</button>`;
    const nav = rp.period === 'all' ? `<span class="mt-sub">${esc(range.label)}</span>` : `<div class="mt-range"><button data-act="rpnav" data-d="-1" aria-label="ก่อนหน้า">‹</button><span>${esc(range.label)}</span><button data-act="rpnav" data-d="1" aria-label="ถัดไป" ${rp.offset >= 0 ? 'disabled' : ''}>›</button></div>`;
    const head = `
      <div class="mt-pills">${PERIODS.map(([v, l]) => `<button class="mt-pill ${rp.period === v ? 'is-on' : ''}" data-act="rpperiod" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="mt-row-h mt-range-row"><span></span>${nav}</div>
      ${mode === 'category' ? `<div class="mt-pills is-tabs">${tabBtn('expense', 'รายจ่าย')}${tabBtn('income', 'รายรับ')}${tabBtn('account', 'บัญชี')}${tabBtn('transfer', 'โอน')}</div>` : ''}`;

    if (rp.tab === 'expense' || rp.tab === 'income') {
      const inc = rp.tab === 'income';
      const list = (inc ? s.incomeCats : s.cats).map((c) => ({ ...c, n: txs.filter((x) => x.categoryId === c.id).length }));
      const total = inc ? s.income : s.expense;
      return `${head}
        <section class="mt-card">
          <div class="mt-hero-l"><span>${inc ? 'รายรับ' : 'รายจ่าย'}ตามหมวด</span><span>${inc ? incCount : expCount} รายการ</span></div>
          <div class="mt-hero-n num">${money(total)}</div>
          ${
            list.length
              ? `<ul class="mt-rp-list">${list
                  .map((c) => `<li><button data-act="filtercat" data-id="${c.id}"><span class="mt-catic">${catIcon(cat(c.id), 26)}</span><span class="mt-tx-main"><b>${esc(cat(c.id).name)}</b><span class="mt-sub">${c.n} รายการ · ${Math.round((c.total / (total || 1)) * 100)}%</span>${bar(c.total / (list[0].total || 1), inc ? 'var(--c-inc)' : 'var(--c-exp)')}</span><b class="num ${inc ? 'is-inc' : ''}">${money(c.total)}</b></button></li>`)
                  .join('')}</ul>`
              : '<p class="mt-empty">ไม่มีรายการในช่วงนี้</p>'
          }
        </section>`;
    }

    if (rp.tab === 'account') {
      const rows = st.data.accounts
        .filter((a) => ['cash', 'bank', 'ewallet', 'card'].includes(a.type))
        .map((a) => {
          const own = txs.filter((x) => x.wallet === a.id);
          const out = own.filter((x) => x.type === 'expense').reduce((v, x) => v + x.amount, 0);
          const inn = own.filter((x) => x.type === 'income').reduce((v, x) => v + x.amount, 0);
          return { a, out, inn, n: own.length };
        })
        .filter((r) => r.n)
        .sort((x, y) => y.out - x.out);
      const maxOut = Math.max(1, ...rows.map((r) => r.out));
      return `${head}
        <section class="mt-card">
          <div class="mt-card-h"><h3>ใช้จ่ายจากบัญชีไหน</h3><span class="mt-sub">${esc(range.label)}</span></div>
          ${
            rows.length
              ? `<ul class="mt-rp-list">${rows
                  .map((r) => `<li><button data-act="acctlist" data-id="${r.a.id}">${acctImg(r.a.icon)}<span class="mt-tx-main"><b>${esc(r.a.name)}</b><span class="mt-sub">${r.n} รายการ${r.inn ? ` · รับ ${money(r.inn)}` : ''}</span>${bar(r.out / maxOut, 'var(--ink)')}</span><b class="num">${money(r.out)}</b></button></li>`)
                  .join('')}</ul>`
              : '<p class="mt-empty">ไม่มีรายการในช่วงนี้</p>'
          }
        </section>`;
    }

    if (rp.tab === 'transfer') {
      const kinds = {};
      for (const x of xfers) (kinds[transferKind(x)] ||= { total: 0, n: 0 }).total += x.amount, kinds[transferKind(x)].n++;
      return `${head}
        <section class="mt-card">
          <div class="mt-card-h"><h3>โอน · จ่ายบัตร · จ่ายหนี้</h3><span class="mt-sub">ไม่นับเป็นรายรับรายจ่าย</span></div>
          <div class="mt-big"><b class="num">${money(xferTotal)}</b><span class="mt-sub">${xfers.length} รายการ</span></div>
          ${Object.keys(kinds).length ? `<dl class="mt-kv">${Object.entries(kinds).sort((a, b) => b[1].total - a[1].total).map(([k, v]) => `<div><dt>${k} (${v.n})</dt><dd class="num">${money(v.total)}</dd></div>`).join('')}</dl>` : '<p class="mt-empty">ไม่มีการโอนในช่วงนี้</p>'}
        </section>
        ${
          xfers.length
            ? `<section class="mt-card"><ul class="mt-txs">${[...xfers]
                .sort(byNewest)
                .map((x) => `<li><div class="mt-tx"><span class="mt-xfer">${acctImg(wallet(x.from).icon || 'bank', 'is-xs')}<i>→</i>${acctImg(wallet(x.to).icon || 'bank', 'is-xs')}</span><span class="mt-tx-main"><span class="mt-tx-note">${esc(x.note)}</span><span class="mt-sub">${thaiDate(x.date)} · ${esc(transferKind(x))}</span></span><span class="num mt-amt">${money(x.amount)}</span></div></li>`)
                .join('')}</ul></section>`
            : ''
        }`;
    }

    // ทั่วไป: ตัวเลขสุทธิ + เทียบรับ/จ่าย/โอน + กราฟตามช่วงเวลา + ตัวเลขสรุป
    const max = Math.max(s.income, s.expense, xferTotal, 1);
    const cmp = (label, v, color) => `<li><span>${label}</span><span class="mt-cmp-bar"><i style="width:${((v / max) * 100).toFixed(1)}%;background:${color}"></i></span><b>${money(v)}</b></li>`;
    return `${head}
      <section class="mt-card mt-hero">
        <div class="mt-hero-l"><span>สุทธิ (รับ − จ่าย)</span><span>${txs.length} รายการ</span></div>
        <div class="mt-hero-n num ${s.net < 0 ? 'is-neg' : ''}">${s.net > 0 ? '+' : ''}${money(s.net)}</div>
        <ul class="mt-cmp" style="margin-top:10px">${cmp('รายรับ', s.income, TYPE_COLOR.income)}${cmp('รายจ่าย', s.expense, TYPE_COLOR.expense)}${cmp('โอน/จ่ายหนี้', xferTotal, TYPE_COLOR.transfer)}</ul>
      </section>
      ${
        rp.period !== 'day'
          ? `<section class="mt-card"><div class="mt-card-h"><h3>รายรับ-รายจ่าย</h3><span class="mt-sub">${diffDays(range.from, range.to) <= 31 ? 'รายวัน' : 'รายเดือน'}</span></div>${barsChart(periodBuckets(range, txs), `รายรับรายจ่าย ${range.label}`)}</section>`
          : ''
      }
      <section class="mt-card">
        <dl class="mt-kv">
          <div><dt>รายรับ · ${incCount} รายการ</dt><dd class="is-inc">${money(s.income)}</dd></div>
          <div><dt>รายจ่าย · ${expCount} รายการ</dt><dd>${money(s.expense)}</dd></div>
          <div><dt>โอน · จ่ายบัตร · จ่ายหนี้ · ${xfers.length} รายการ</dt><dd>${money(xferTotal)}</dd></div>
          <div class="is-total"><dt>หนี้สินคงค้างตอนนี้ · ${debtAccts.length} บัญชี</dt><dd class="${t.debt ? 'is-bad' : ''}">${money(t.debt)}</dd></div>
        </dl>
      </section>`;
  }

  function insightsBlock() {
    const ins = st.data.insights;
    const h = ins.health;
    const gc = gradeColor(h.grade);
    const pic = opts.moods?.[h.mood] || opts.logoUrl;
    const sv = ins.savings;
    const svMax = Math.max(0.5, ...sv.series.map((x) => x.rate || 0));
    const pace = ins.pace;
    return `
      <section class="mt-card mt-health">
        <div class="mt-health-top">
          ${gauge(h.score, gc)}
          <div class="mt-health-g"><span class="mt-grade" style="background:${gc}">${h.grade}</span><b>${esc(h.label)}</b><span class="mt-sub">คะแนนสุขภาพการเงิน · จากรายรับ รายจ่าย งบ บัตร และหนี้</span></div>
          ${pic ? `<img class="mt-health-pic" src="${esc(pic)}" alt="">` : ''}
        </div>
        <ul class="mt-parts">${h.parts
          .map((x) => `<li><span>${esc(x.label)}</span><b class="num">${x.score}/${x.max}</b>${bar(x.score / x.max, x.score / x.max >= 0.7 ? 'var(--ink)' : x.score / x.max >= 0.4 ? 'var(--amber)' : 'var(--red)')}<small>${esc(x.detail)}</small></li>`)
          .join('')}</ul>
      </section>
      <section class="mt-insights">
        <div class="mt-insight"><span>วันนี้ใช้ได้อีก</span><b class="num">${ins.allowance ? money(ins.allowance.perDay) : '-'}</b><small>${ins.allowance ? `เหลืออีก ${ins.allowance.daysLeft} วันในรอบ` : 'ตั้งงบก่อนเพื่อคำนวณ'}</small></div>
        <div class="mt-insight"><span>คาดว่าใช้ทั้งรอบ</span><b class="num ${pace.pace > 1.1 ? 'is-bad' : ''}">${money(pace.forecast)}</b><small>${pace.pace == null ? 'ยังไม่มีข้อมูลรอบก่อน' : `${Math.round(pace.pace * 100)}% ของค่าเฉลี่ย`}</small></div>
      </section>
      <section class="mt-card">
        <div class="mt-card-h"><h3>การใช้จ่ายรอบนี้</h3><span class="mt-sub">ผ่านไป ${Math.round(pace.elapsedPct * 100)}% ของรอบ</span></div>
        <div class="mt-pace">${bar(pace.avg ? Math.min(1, pace.spent / pace.avg) : 0, pace.pace > 1.1 ? 'var(--red)' : 'var(--gold)', 'is-lg')}<i style="left:${Math.round(pace.elapsedPct * 100)}%" title="วันนี้"></i></div>
        <dl class="mt-kv">
          <div><dt>ใช้ไปแล้ว</dt><dd class="num">${money(pace.spent)}</dd></div>
          <div><dt>คาดการณ์ทั้งรอบ</dt><dd class="num">${money(pace.forecast)}</dd></div>
          <div><dt>ค่าเฉลี่ยต่อรอบ (3 รอบก่อน)</dt><dd class="num">${pace.avg ? money(pace.avg) : '-'}</dd></div>
          <div><dt>Pace = คาดการณ์ ÷ ค่าเฉลี่ย</dt><dd class="num ${pace.pace > 1.1 ? 'is-bad' : 'is-inc'}">${pace.pace == null ? '-' : `${Math.round(pace.pace * 100)}%`}</dd></div>
        </dl>
      </section>
      <section class="mt-card">
        <div class="mt-card-h"><h3>อัตราการออม</h3><span class="mt-sub">เฉลี่ย 6 รอบที่จบแล้ว</span></div>
        <div class="mt-big ${sv.rate != null && sv.rate < sv.target ? 'is-bad' : 'is-inc'}"><b class="num">${sv.rate == null ? '-' : `${Math.round(sv.rate * 100)}%`}</b><span class="mt-sub">${sv.rate == null ? 'ยังไม่มีรายรับให้คำนวณ' : sv.rate >= sv.target ? 'ถึงเป้า 20% แล้ว เก่งมาก 🎉' : `ต่ำกว่าเป้า 20% อยู่ ${Math.round((sv.target - sv.rate) * 100)} จุด`}</span></div>
        <div class="mt-sbars"><span class="mt-sbars-line" style="bottom:${Math.round((sv.target / svMax) * 100)}%"><span>เป้า 20%</span></span>${sv.series
          .map((x) => `<div><i style="height:${x.rate == null ? 0 : Math.max(2, Math.round((Math.max(0, x.rate) / svMax) * 100))}%;background:${x.rate != null && x.rate < 0 ? 'var(--red)' : x.rate >= sv.target ? 'var(--ink)' : 'var(--faint)'}"><span class="num">${x.rate == null ? '' : `${Math.round(x.rate * 100)}%`}</span></i></div>`)
          .join('')}</div>
        <div class="mt-sbars-x">${sv.series.map((x) => `<span>${esc(x.label)}</span>`).join('')}</div>
        ${sv.gapPerMonth ? `<p class="mt-sub">🚩 ออมเพิ่มอีกประมาณ <b class="num">${money(sv.gapPerMonth)}</b> ต่อเดือน จะถึงเป้า 20%</p>` : ''}
      </section>
      ${
        ins.cards.length
          ? `<section class="mt-card">
        <div class="mt-card-h"><h3>วงเงินบัตรเครดิต</h3><span class="mt-sub">ไม่ควรใช้เกิน 30%</span></div>
        <ul class="mt-util">${ins.cards
          .map((c) => `<li>${acctImg(c.icon, 'is-sm')}<div><div class="mt-util-h"><b>${esc(c.name)}</b><span class="num ${c.pct >= 0.7 ? 'is-bad' : 'is-inc'}">${Math.round(c.pct * 100)}%</span></div>${bar(c.pct, cardTone(c.pct))}<div class="mt-util-h mt-sub"><span class="num">${money(c.used)} / ${money(c.limit)}</span><span class="num">เหลือ ${money(c.available)}</span></div></div></li>`)
          .join('')}</ul></section>`
          : ''
      }
      ${
        ins.debts.length
          ? `<section class="mt-card">
        <div class="mt-card-h"><h3>นับถอยหลังปลดหนี้</h3><span class="mt-sub">${ins.debtFreeMonths ? `อีก ${ins.debtFreeMonths} เดือน` : 'ใส่ค่างวดเพื่อคำนวณ'}</span></div>
        <ul class="mt-util">${ins.debts
          .map((d) => `<li>${acctImg(d.icon, 'is-sm')}<div><div class="mt-util-h"><b>${esc(d.name)}</b><span class="num is-bad">${money(d.used)}</span></div>${d.principal ? bar(d.pctPaid, 'var(--ink)') : ''}<div class="mt-util-h mt-sub"><span>${d.monthlyPayment ? `ผ่อน ${money(d.monthlyPayment)}/เดือน${d.rate ? ` · ดอก ${d.rate}%` : ''}` : 'ยังไม่ใส่ค่างวด'}</span><span>${d.monthsLeft ? `อีก ${d.monthsLeft} งวด` : ''}</span></div></div></li>`)
          .join('')}</ul></section>`
          : ''
      }
      <div class="mt-row-h"><h3 class="mt-sec">รอบบัญชี</h3>${cycleSwitch()}</div>`;
  }

  // ---------------- ทริป ----------------
  const tripById = (id) => (st.data.trips || []).find((t) => t.id === id);
  const activeTripOf = () => (st.data.trips || []).find((t) => t.active);
  const tripDates = (t) => `${thaiDate(t.start, { year: false })}${t.end && t.end !== t.start ? ` – ${thaiDate(t.end, { year: false })}` : t.end ? '' : ' – ตอนนี้'} · ${t.days} วัน`;

  function activeTripStrip() {
    const t = activeTripOf();
    if (!t) return '';
    return `<section class="mt-card mt-tripnow">
      <button class="mt-tripnow-b" data-act="opentrip" data-id="${t.id}"><span class="mt-trip-emo">${esc(t.emoji)}</span>
        <span class="mt-tx-main"><b>กำลังเที่ยว ${esc(t.name)}</b><span class="mt-sub">ใช้ไป <b class="num">${money(t.expense)}</b> · วันละ ${money(t.perDay)}${t.budget ? ` · เหลืองบ ${money(t.budgetLeft)}` : ''}</span>${t.budget ? bar(t.expense / t.budget, t.budgetLeft < 0 ? 'var(--red)' : 'var(--accent)') : ''}</span></button>
      <button class="mt-btn-s" data-act="endtrip" data-id="${t.id}">จบทริป</button></section>`;
  }

  function tripsView() {
    const trips = st.data.trips || [];
    const sel = tripById(st.trip);
    const s = summarize(cycleTxs());
    const split = `<section class="mt-card"><div class="mt-card-h"><h3>รอบนี้ใช้ไป</h3>${cycleSwitch()}</div>
      <div class="mt-hero-row mt-split"><div><span>🏠 ประจำวัน</span><b class="num">${money(s.dailyExpense ?? s.expense)}</b></div><div><span>🧳 ค่าทริป</span><b class="num">${money(s.tripExpense || 0)}</b></div></div>
      ${s.expense ? bar((s.dailyExpense ?? s.expense) / s.expense, 'var(--ink)') : ''}
      <p class="mt-sub">ไปเที่ยวหรือมีงานพิเศษ กด "เริ่มทริป" ก่อน รายจ่ายระหว่างนั้นจะแยกเป็นค่าทริปให้เอง · ในแชทพิมพ์ "เริ่มทริป เชียงใหม่ งบ 8000" หรือใส่ #ชื่อทริป ท้ายรายการ</p></section>`;
    if (sel) {
      const list = st.data.txs.filter((t) => t.trip === sel.id && t.type === 'expense');
      const cats = summarize(list).cats;
      return `${split}<section class="mt-card mt-tripcard">
        <div class="mt-card-h"><h3>${esc(sel.emoji)} ${esc(sel.name)}</h3><button class="mt-link" data-act="opentrip" data-id="">ทริปทั้งหมด ›</button></div>
        <div class="mt-big num">${money(sel.expense)}</div>
        <p class="mt-sub">${tripDates(sel)} · เฉลี่ยวันละ ${money(sel.perDay)} · ${list.length} รายการ</p>
        ${sel.budget ? `${bar(sel.expense / sel.budget, sel.budgetLeft < 0 ? 'var(--red)' : 'var(--accent)')}<p class="mt-sub">${sel.budgetLeft >= 0 ? `เหลืองบทริป ${money(sel.budgetLeft)} จาก ${money(sel.budget)}` : `เกินงบทริป ${money(-sel.budgetLeft)}`}</p>` : ''}
        <ul class="mt-catlist">${cats
          .map((c) => `<li><div class="mt-catrow"><span class="mt-catic">${catIcon(cat(c.id), 26)}</span><span class="mt-catname">${esc(cat(c.id).name)}${bar(c.total / (cats[0].total || 1), 'var(--c-exp)')}</span><b class="num">${money(c.total)}</b></div></li>`)
          .join('') || '<li class="mt-empty">ยังไม่มีรายจ่ายในทริปนี้</li>'}</ul>
        ${(() => {
          // จ่ายจากบัญชีไหน (บัตรเครดิต เงินสด ธนาคาร) แตะเพื่อดูรายการของบัญชีนั้นในทริป
          const byW = Object.entries(summarize(list).byWallet).sort((p, q) => q[1] - p[1]);
          if (!byW.length) return '';
          return `<h3 class="mt-sec">จ่ายจากบัญชี</h3><ul class="mt-catlist">${byW
            .map(([id, v]) => {
              const a = acctById(id);
              return `<li><button class="mt-catrow" data-act="tripfilter" data-id="${sel.id}" data-wallet="${id}">${acctImg(a?.icon || 'bank', 'is-sm')}<span class="mt-catname">${esc(a?.name || id)}${bar(v / (byW[0][1] || 1), 'var(--ink)')}</span><b class="num">${money(v)}</b></button></li>`;
            })
            .join('')}</ul>`;
        })()}
        <div class="mt-chips">
          <button class="mt-chip" data-act="tripfilter" data-id="${sel.id}">ดูรายการทั้งหมด</button>
          <button class="mt-chip" data-act="add" data-trip="${sel.id}">+ จดค่าทริป</button>
          <button class="mt-chip" data-act="edittrip" data-id="${sel.id}">แก้ไขทริป</button>
          ${sel.active ? `<button class="mt-chip is-on" data-act="endtrip" data-id="${sel.id}">จบทริป</button>` : ''}
        </div></section>`;
    }
    return `${split}
      <div class="mt-row-h"><h3 class="mt-sec">ทริปของฉัน</h3><button class="mt-btn-s" data-act="newtrip">+ เริ่มทริป</button></div>
      ${
        trips.length
          ? `<ul class="mt-trips">${trips
              .map(
                (t) => `<li><button class="mt-tripcard-b" data-act="opentrip" data-id="${t.id}"><span class="mt-trip-emo">${esc(t.emoji)}</span>
                  <span class="mt-tx-main"><b>${esc(t.name)}${t.active ? ' <em class="mt-chip-s is-good">กำลังเที่ยว</em>' : ''}</b><span class="mt-sub">${tripDates(t)} · ${t.count} รายการ</span>${t.budget ? bar(t.expense / t.budget, t.budgetLeft < 0 ? 'var(--red)' : 'var(--accent)') : ''}</span>
                  <b class="num">${money(t.expense)}</b></button></li>`
              )
              .join('')}</ul>`
          : `<section class="mt-card"><p class="mt-empty">ยังไม่มีทริป เริ่มทริปแรกก่อนไปเที่ยวได้เลย 🧳</p><button class="mt-btn" data-act="newtrip">เริ่มทริป</button></section>`
      }`;
  }

  function analysisView() {
    const tab = (v, l) => `<button class="${st.an === v ? 'is-on' : ''}" data-act="antab" data-v="${v}">${l}</button>`;
    const head = `<div class="mt-row-h"><h2>วิเคราะห์</h2></div><div class="mt-tabs">${tab('overview', 'ภาพรวม')}${tab('category', 'หมวด · บัญชี')}${tab('trip', 'ทริป')}${tab('health', 'สุขภาพการเงิน')}</div>`;
    if (st.an === 'health') return head + insightsBlock() + cycleAnalysis();
    if (st.an === 'trip') return head + tripsView();
    return head + reportView(st.an);
  }

  /** วิเคราะห์รอบบัญชี: เทียบรอบก่อน รายวัน วันในสัปดาห์ จ่ายอะไรบ่อย */
  function cycleAnalysis() {
    const txs = cycleTxs();
    const s = summarize(txs);
    const exp = txs.filter((t) => t.type === 'expense');
    const prev = summarize(cycleTxs(shiftCycle(st.cycle, -1, st.cycle.startDay)));
    const daily = dailyChart(s);

    // ค่าเฉลี่ยตามวันในสัปดาห์ (เริ่มวันจันทร์)
    const order = [1, 2, 3, 4, 5, 6, 0];
    const wk = Object.fromEntries(order.map((d) => [d, { sum: 0, days: new Set() }]));
    for (const t of exp) {
      const d = weekday(t.date);
      wk[d].sum += t.amount;
      wk[d].days.add(t.date);
    }
    const wkAvg = order.map((d) => ({ d, v: wk[d].days.size ? wk[d].sum / wk[d].days.size : 0 }));
    const wkMax = Math.max(...wkAvg.map((x) => x.v), 1);
    const peak = wkAvg.reduce((a, b) => (b.v > a.v ? b : a), wkAvg[0]);

    // รายการที่ใช้เงินมากที่สุด (รวมตามชื่อ)
    const byNote = {};
    for (const t of exp) {
      const k = t.note.trim();
      (byNote[k] ||= { note: k, total: 0, n: 0, categoryId: t.categoryId }).total += t.amount;
      byNote[k].n++;
    }
    const topNotes = Object.values(byNote).sort((a, b) => b.total - a.total).slice(0, 5);
    const biggest = [...exp].sort((a, b) => b.amount - a.amount)[0];
    const spendDays = new Set(exp.map((t) => t.date)).size;
    const elapsed = Math.min(diffDays(st.cycle.from, todayStr()) + 1, diffDays(st.cycle.from, st.cycle.to) + 1);
    const noSpend = Math.max(0, elapsed - spendDays);
    const diff = prev.expense ? (s.expense - prev.expense) / prev.expense : null;

    // เทียบหมวดกับรอบก่อน
    const deltas = s.cats
      .map((c) => ({ id: c.id, now: c.total, before: prev.cats.find((p) => p.id === c.id)?.total || 0 }))
      .map((x) => ({ ...x, d: x.now - x.before }))
      .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
      .slice(0, 4);

    return `
      <section class="mt-insights">
        <div class="mt-insight"><span>เทียบรอบก่อน</span><b class="num ${diff > 0 ? 'is-bad' : 'is-inc'}">${diff == null ? '-' : `${diff > 0 ? '▲' : '▼'} ${Math.abs(Math.round(diff * 100))}%`}</b><small>${diff == null ? 'ยังไม่มีข้อมูลรอบก่อน' : diff > 0 ? 'ใช้มากขึ้น' : 'ใช้น้อยลง เก่งมาก'}</small></div>
        <div class="mt-insight"><span>เฉลี่ยต่อวัน</span><b class="num">${money(Math.round(daily.avg))}</b><small>ตลอดรอบนี้</small></div>
        <div class="mt-insight"><span>วันไม่ใช้เงิน</span><b class="num">${noSpend} วัน</b><small>No-Spend Day</small></div>
        <div class="mt-insight"><span>จ่ายก้อนใหญ่สุด</span><b class="num">${biggest ? money(biggest.amount) : '-'}</b><small>${biggest ? esc(biggest.note) : '-'}</small></div>
      </section>
      <section class="mt-card">
        <div class="mt-card-h"><h3>รายจ่ายรายวัน</h3><span class="mt-sub">เส้นประ = ค่าเฉลี่ย</span></div>
        ${daily.svg}
      </section>
      <section class="mt-card">
        <div class="mt-card-h"><h3>ใช้เงินวันไหนเยอะ</h3><span class="mt-sub">เฉลี่ยต่อวัน</span></div>
        <ul class="mt-week">${wkAvg
          .map((x) => `<li class="${x.d === peak.d && x.v > 0 ? 'is-peak' : ''}"><span>${TH_DAYS[x.d]}</span>${bar(x.v / wkMax, x.d === peak.d ? 'var(--gold)' : 'var(--gold-soft)')}<b class="num">${money(Math.round(x.v))}</b></li>`)
          .join('')}</ul>
        ${peak.v > 0 ? `<p class="mt-sub">👦 วัน${DAY_FULL[peak.d]}เงินหมุนออกเยอะสุด ลองวางแผนวันนี้ดีๆ นะ</p>` : ''}
      </section>
      <section class="mt-card">
        <div class="mt-card-h"><h3>จ่ายอะไรบ่อย</h3><span class="mt-sub">5 อันดับ</span></div>
        ${
          topNotes.length
            ? `<ol class="mt-rank">${topNotes
                .map((n, i) => `<li><span class="mt-rank-i num">${i + 1}</span><span class="mt-rank-n"><b>${esc(n.note)}</b><span class="mt-sub">${n.n} ครั้ง · ${esc(cat(n.categoryId).name)}</span></span><b class="num">${money(n.total)}</b></li>`)
                .join('')}</ol>`
            : '<p class="mt-empty">ยังไม่มีรายจ่าย</p>'
        }
      </section>
      <section class="mt-card">
        <div class="mt-card-h"><h3>เทียบกับรอบก่อน</h3><span class="mt-sub num">${money(prev.expense)} → ${money(s.expense)}</span></div>
        ${
          deltas.length
            ? `<ul class="mt-delta">${deltas
                .map((x) => `<li><span class="mt-dot" style="background:${cat(x.id).color}"></span><span>${esc(cat(x.id).name)}</span><b class="num ${x.d > 0 ? 'is-bad' : 'is-inc'}">${x.d > 0 ? '+' : ''}${money(x.d)}</b></li>`)
                .join('')}</ul>`
            : '<p class="mt-empty">ยังไม่มีข้อมูลให้เทียบ</p>'
        }
      </section>`;
  }

  // ---------------- หมวด/งบ ----------------
  function budgetView() {
    const d = st.data;
    const b = d.budget;
    const cur = isCurrentCycle();
    const s = summarize(cycleTxs());
    const seg = `<div class="mt-seg2">
      <button class="${st.side === 'expense' ? 'is-on is-exp' : ''}" data-act="side" data-v="expense">รายจ่าย</button>
      <button class="${st.side === 'income' ? 'is-on is-inc' : ''}" data-act="side" data-v="income">รายรับ</button>
    </div>`;
    if (st.side === 'income') {
      const inc = d.categories.filter((c) => c.type === 'income' && (!c.hidden || s.incomeCats.some((x) => x.id === c.id)));
      return `${seg}
        <div class="mt-row-h"><h2>รายรับ</h2>${cycleSwitch()}</div>
        <section class="mt-card"><div class="mt-big-l">รายรับรอบนี้</div><div class="mt-big num">${money(s.income)}</div></section>
        <ul class="mt-catlist">${inc
          .map((c) => {
            const v = s.incomeCats.find((x) => x.id === c.id)?.total || 0;
            return `<li><div class="mt-catrow"><span class="mt-catic">${catIcon(c, 26)}</span><span class="mt-catname">${esc(c.name)}</span><b class="num">${money(v)}</b></div></li>`;
          })
          .join('')}</ul>`;
    }
    const expCats = d.categories.filter((c) => c.type === 'expense' && (!c.hidden || s.cats.some((x) => x.id === c.id) || d.settings.catBudgets?.[c.id]));
    const limits = d.settings.catBudgets || {};
    const sumCat = Object.values(limits).reduce((a, v) => a + v, 0);
    const stack = sumCat
      ? `<div class="mt-stack" role="img" aria-label="สัดส่วนงบรายหมวด">${expCats
          .filter((c) => limits[c.id])
          .map((c, i) => `<span style="flex:${limits[c.id]};background:${i % 2 ? 'var(--faint)' : 'var(--ink-2)'}" title="${esc(c.name)} ${money(limits[c.id])}"></span>`)
          .join('')}</div>`
      : b.total
        ? bar(b.pct, budgetTone(b.pct), 'is-lg')
        : '';
    return `${seg}
      <section class="mt-card mt-budget">
        <div class="mt-budget-top">
          <div><span class="mt-big-l">งบที่ตั้งไว้</span>
            <button class="mt-big num" data-act="edittotal" ${b.mode === 'category' ? 'disabled' : ''}>${b.total ? money(b.total) : 'ตั้งงบ'}</button></div>
          <label class="mt-mode"><span>ชนิดงบ</span>
            <select id="mt-mode" data-change="mode"><option value="total" ${b.mode !== 'category' ? 'selected' : ''}>รวมทั้งเดือน</option><option value="category" ${b.mode === 'category' ? 'selected' : ''}>แยกหมวด</option></select></label>
        </div>
        ${stack}
        ${cur && b.total ? `<p class="mt-sub">ใช้ไป <b class="num">${money(b.spent)}</b> · ${b.remaining >= 0 ? `เหลือ <b class="num">${money(b.remaining)}</b> ใช้ได้วันละ ~<b class="num">${money(b.perDayLeft)}</b>` : `<b class="is-bad">เกินงบ ${money(-b.remaining)}</b>`}</p>` : ''}
        <div class="mt-cycle-row">
          <span class="mt-cycle-ic">${icon('cal')}</span>
          <div><b>รอบงบ</b><span class="mt-sub">รายเดือน (วันที่ ${st.cycle.startDay})</span></div>
          <button class="mt-btn-s" data-act="editcycle">${icon('settings')} ตั้งค่า</button>
        </div>
      </section>
      <ul class="mt-catlist">${expCats
        .map((c) => {
          const spent = s.cats.find((x) => x.id === c.id)?.total || 0;
          const lim = limits[c.id] || 0;
          return `<li><button class="mt-catrow" data-act="editcat" data-id="${c.id}">
            <span class="mt-catic">${catIcon(c, 26)}</span>
            <span class="mt-catname">${esc(c.name)}<small class="mt-sub num">ใช้ไป ${money(spent)}</small></span>
            <span class="mt-catlim"><span class="mt-sub">งบ</span> <b class="num">${lim ? lim.toLocaleString('en-US') : '-'}</b></span>
            <span class="mt-chev">›</span>
          </button>${lim ? bar(spent / lim, budgetTone(spent / lim)) : ''}</li>`;
        })
        .join('')}</ul>
      ${savingsCard()}
      ${goalsCard()}
      ${recurringCard()}`;
  }

  function goalsCard() {
    const d = st.data;
    return `<section class="mt-card mt-card-stk">
      ${stkHead('coin', 'กระปุกออม', '<button class="mt-link" data-act="newgoal">+ เพิ่มเป้าหมาย</button>')}
      ${
        d.goals.length
          ? `<ul class="mt-goals">${d.goals
              .map((g) => {
                const p = g.saved / g.target;
                return `<li>
                <div class="mt-goal-h">${ring(p, g.emoji)}<div><b>${esc(g.name)}</b><span class="mt-sub num">${money(g.saved)} / ${money(g.target)}</span><span class="mt-sub">${p >= 1 ? '🎉 ครบเป้าแล้ว!' : `ขาดอีก ${money(g.target - g.saved)}`}</span></div><span class="num mt-goal-p">${Math.round(p * 100)}%</span></div>
                <div class="mt-goal-a">
                  <button class="mt-chip" data-act="deposit" data-id="${g.id}" data-v="100">+100</button>
                  <button class="mt-chip" data-act="deposit" data-id="${g.id}" data-v="500">+500</button>
                  <button class="mt-chip" data-act="deposit" data-id="${g.id}" data-v="1000">+1,000</button>
                  <button class="mt-chip" data-act="depositcustom" data-id="${g.id}">ระบุเอง</button>
                  <button class="mt-chip is-ghost" data-act="delgoal" data-id="${g.id}">ลบ</button>
                </div></li>`;
              })
              .join('')}</ul>`
          : '<p class="mt-empty">ยังไม่มีเป้าหมาย ลองสร้าง "เที่ยวญี่ปุ่น 50,000"</p>'
      }
    </section>`;
  }

  function recurringCard() {
    const d = st.data;
    return `<section class="mt-card mt-card-stk">
      ${stkHead('repeat', 'รายการประจำ', '<button class="mt-link" data-act="newrec">+ เพิ่ม</button>')}
      <p class="mt-sub">บันทึกให้อัตโนมัติทุกเดือน เช่น ค่าห้อง ค่าเน็ต เงินเดือน</p>
      ${
        d.recurring.length
          ? `<ul class="mt-txs">${d.recurring
              .map((r) => {
                const k = cat(r.categoryId);
                return `<li><div class="mt-tx"><span class="mt-tx-ic">${catIcon(k, 30)}</span><span class="mt-tx-main"><span class="mt-tx-note">${esc(r.note)}</span><span class="mt-sub">ทุกวันที่ ${r.day} · ${esc(k.name)}</span></span>
                <span class="num mt-amt ${r.type === 'income' ? 'is-inc' : ''}">${money(r.amount)}</span><button class="mt-x" data-act="delrec" data-id="${r.id}" aria-label="ลบ ${esc(r.note)}">✕</button></div></li>`;
              })
              .join('')}</ul>`
          : '<p class="mt-empty">ยังไม่มีรายการประจำ</p>'
      }
    </section>`;
  }

  // ---------------- รายการ ----------------
  function listView() {
    // กรองตามทริป: ดูทุกรายการของทริปนั้น ไม่จำกัดรอบบัญชี
    let txs = st.tripF ? st.data.txs.filter((t) => t.trip === st.tripF) : cycleTxs();
    if (st.type !== 'all') txs = txs.filter((t) => t.type === st.type);
    if (st.cat) txs = txs.filter((t) => t.categoryId === st.cat);
    if (st.wallet) txs = txs.filter((t) => t.wallet === st.wallet);
    if (st.q) {
      const q = st.q.toLowerCase();
      txs = txs.filter((t) => t.note.toLowerCase().includes(q) || cat(t.categoryId).name.includes(q));
    }
    txs.sort(byNewest);
    const groups = {};
    for (const t of txs) (groups[t.date] ||= []).push(t);
    const s = summarize(txs);
    const chip = (v, l) => `<button class="mt-chip ${st.type === v ? 'is-on' : ''}" data-act="type" data-v="${v}">${l}</button>`;
    const mode = (v, l) => `<button class="${st.listMode === v ? 'is-on' : ''}" data-act="listmode" data-v="${v}">${l}</button>`;
    const modes = `<div class="mt-seg3">${mode('list', 'รายการ')}${mode('cal', 'ปฏิทิน')}${mode('slip', 'สลิป · ใบเสร็จ')}</div>`;
    if (st.listMode === 'cal') return `<div class="mt-row-h"><h2>ปฏิทิน</h2>${cycleSwitch()}</div>${modes}${calendarView(txs)}`;
    if (st.listMode === 'slip') return `<div class="mt-row-h"><h2>สลิป · ใบเสร็จ</h2>${cycleSwitch()}</div>${modes}${slipView(txs)}`;
    return `
      <div class="mt-row-h"><h2>รายการ</h2>${cycleSwitch()}</div>
      ${modes}
      <div class="mt-filters">
        <input id="mt-search" type="search" placeholder="ค้นหา เช่น กาแฟ" value="${esc(st.q)}" autocomplete="off">
        <div class="mt-chips">${chip('all', 'ทั้งหมด')}${chip('expense', 'รายจ่าย')}${chip('income', 'รายรับ')}
          ${st.cat ? `<button class="mt-chip is-on" data-act="filtercat" data-id="">${cat(st.cat).emoji} ${esc(cat(st.cat).name)} ✕</button>` : ''}
          ${st.wallet ? `<button class="mt-chip is-on" data-act="acctlist" data-id="">${wallet(st.wallet).emoji} ${esc(wallet(st.wallet).name)} ✕</button>` : ''}
          ${st.tripF && tripById(st.tripF) ? `<button class="mt-chip is-on" data-act="tripfilter" data-id="">${esc(tripById(st.tripF).emoji)} ${esc(tripById(st.tripF).name)} ✕</button>` : ''}
        </div>
      </div>
      <div class="mt-list-sum"><span class="mt-sub">${txs.length} รายการ · จ่าย <b class="num">${money(s.expense)}</b> · รับ <b class="num is-inc">${money(s.income)}</b></span><button class="mt-btn-s" data-act="add">+ จดรายการ</button></div>
      ${
        txs.length
          ? Object.entries(groups)
              .map(([d, list]) => {
                const dayExp = list.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
                return `<section class="mt-day"><h4><span>${TH_DAYS[weekday(d)]} ${thaiDate(d)}</span><span class="num">${dayExp ? money(dayExp) : ''}</span></h4><ul class="mt-txs">${list.map(txItem).join('')}</ul></section>`;
              })
              .join('')
          : '<p class="mt-empty">ไม่พบรายการ</p>'
      }`;
  }

  // ---------------- กระเป๋าเงิน ----------------
  const GROUPS = [
    { key: 'cash', label: 'เงินสด', types: ['cash'] },
    { key: 'bank', label: 'บัญชีธนาคาร', types: ['bank'] },
    { key: 'ewallet', label: 'e-Wallet', types: ['ewallet'] },
    { key: 'invest', label: 'ทอง · ลงทุน', types: ['invest'] },
    { key: 'receivable', label: 'ค้างรับ', types: ['receivable'] },
    { key: 'loan', label: 'หนี้สิน', types: ['loan'] },
    { key: 'card', label: 'บัตรเครดิต', types: ['card'] },
  ];
  const isLiab = (a) => a.type === 'card' || a.type === 'loan';
  const ASSET_NAMES = { gold: 'ทอง', fund: 'กองทุน', stock: 'หุ้น', crypto: 'คริปโต', other: 'ลงทุน' };
  /** ไอคอนธนาคาร: PNG จาก /assets/banks (โลโก้จริง) · เดโมใช้รูปที่ฝังไว้ (iconMap) · ไม่มีทั้งคู่ใช้ SVG ที่วาดเอง */
  const acctImg = (key, cls = '') => {
    const src = opts.iconMap?.[key] || (opts.iconBase ? `${opts.iconBase}/${key}.png` : '');
    return src ? `<img class="mt-ico ${cls}" src="${esc(src)}" alt="" loading="lazy">` : `<span class="mt-ico ${cls}">${badgeSvg(key)}</span>`;
  };

  /** ตัวเลขหลักของบัญชี: ยอดคงเหลือ / บัตร-หนี้ = ยอดค้าง */
  function acctFigure(a) {
    if (a.type === 'card') return a.known ? money(a.totalUsed) : money(a.spent || 0);
    if (isLiab(a)) return a.known ? money(a.used) : money(a.spent || 0);
    if (a.type === 'invest') return money(a.worth);
    return a.known ? money(a.balance) : 'ตั้งยอด';
  }
  function acctSub(a) {
    if (a.type === 'card') {
      if (!a.known) return 'รอบนี้รูดไป · ยังไม่ตั้งยอด';
      return [a.limit ? `เหลือ ${money(a.available)}` : 'ยอดค้างจ่าย', a.installments?.length ? `ผ่อน ${a.installments.length} รายการ` : '', a.payNow ? `ต้องจ่าย ${money(a.payNow)}${a.cycle?.due ? ` (${thaiDate(a.cycle.due, { year: false })})` : ''}` : ''].filter(Boolean).join(' · ');
    }
    if (a.type === 'loan') return [a.monthlyPayment ? `ผ่อน ${money(a.monthlyPayment)}/เดือน` : 'ยอดค้างจ่าย', a.rate ? `ดอก ${a.rate}%` : '', a.installments ? `งวด ${a.paidInstallments}/${a.installments}` : a.monthsLeft ? `อีก ${a.monthsLeft} งวด` : '', a.viaCard ? `ผ่านบัตร ${wallet(a.viaCard).name}` : ''].filter(Boolean).join(' · ');
    if (a.type === 'receivable') return 'ยังไม่ได้คืน';
    if (a.type === 'invest') return [`ต้นทุน ${money(a.balance)}`, a.gain ? `${a.gain > 0 ? 'กำไร' : 'ขาดทุน'} ${money(Math.abs(a.gain))}` : '', a.weight ? `${a.weight} กรัม` : ''].filter(Boolean).join(' · ');
    if (a.estimated) return 'คิดจากรายการที่จด · แตะเพื่อตั้งยอดจริง';
    return `รอบนี้ใช้ ${money(a.spent || 0)}`;
  }
  const cardTone = (p) => (p >= 0.9 ? 'var(--red)' : p >= 0.7 ? 'var(--amber)' : 'var(--ink)');
  const groupTotal = (list) => list.reduce((x, a) => x + (a.type === 'invest' ? a.worth : a.known ? (a.type === 'card' ? a.totalUsed : isLiab(a) ? a.used : a.balance) : 0), 0);
  // หนี้ที่ผ่อนผ่านบัตร แสดงอยู่ใต้บัตรใบนั้น ไม่แยกในกลุ่มหนี้สิน (กันนับซ้ำ)
  const inGroup = (g, a) => g.types.includes(a.type) && !(a.type === 'loan' && a.viaCard);

  /** แถบวงเงินบัตร: รูดค้าง | ผ่อน | เหลือ */
  function cardBar(a, lg = false) {
    if (!a.limit) return '';
    const w = (v) => `${Math.max(0, Math.min(100, (v / a.limit) * 100)).toFixed(1)}%`;
    return `<span class="mt-cbar ${lg ? 'is-lg' : ''}"><i style="width:${w(Math.max(0, a.used))}"></i><i class="is-inst" style="width:${w(a.instOwed || 0)}"></i></span>`;
  }

  /** รายละเอียดบัตร: วงเงิน รอบบิล ผ่อน งบรูด */
  function cardDetail(a) {
    const c = a.cycle;
    return `
      <div class="mt-card-big"><span class="mt-sub">วงเงินคงเหลือ</span><b class="num ${a.available < 0 ? 'is-neg' : ''}">${a.limit ? money(a.available) : '-'}</b><span class="mt-sub">จากวงเงิน ${a.limit ? money(a.limit) : '(ยังไม่ใส่)'}</span></div>
      ${cardBar(a, true)}
      <div class="mt-legend-i is-left"><span><i style="background:var(--ink)"></i>รูดค้าง ${money(Math.max(0, a.used))}</span><span><i style="background:var(--accent)"></i>ผ่อน ${money(a.instOwed || 0)}</span><span><i style="background:var(--track)"></i>เหลือ</span></div>
      <dl class="mt-kv">
        ${c ? `<div><dt>รูดรอบใหม่ (${thaiDate(c.from, { year: false })} - ${thaiDate(c.to, { year: false })}) · ไปบิลหน้า</dt><dd class="num">${money(a.cycleSpent || 0)}</dd></div>` : ''}
        <div><dt>ต้องจ่ายบิล${c?.due ? ` ภายใน ${thaiDate(c.due)}` : ''}</dt><dd class="num is-bad">${money(a.payNow || 0)}</dd></div>
        ${a.instDue ? `<div><dt>· ในนั้นเป็นค่างวดผ่อน</dt><dd class="num">${money(a.instDue)}</dd></div>` : ''}
        ${
          a.cycleBudget
            ? `<div><dt>งบรูดรอบนี้ ${money(a.cycleBudget)} · เหลือ</dt><dd class="num ${a.budgetLeft < 0 ? 'is-bad' : 'is-inc'}">${money(a.budgetLeft)}</dd></div>
               <div><dt>ใช้ได้อีกวันละ (${c?.daysLeft || 0} วันถึงวันตัดรอบ)</dt><dd class="num">${money(a.perDay || 0)}</dd></div>`
            : ''
        }
      </dl>
      ${a.cycleBudget ? bar(Math.min(1, (a.cycleSpent || 0) / a.cycleBudget), budgetTone((a.cycleSpent || 0) / a.cycleBudget)) : !c ? '<p class="mt-sub">ใส่ "วันตัดรอบบัญชี" ด้านล่าง เพื่อดูยอดรูดแต่ละรอบบิล</p>' : ''}
      <div class="mt-card-h"><h3>ผ่อนผ่านบัตรนี้</h3><button class="mt-link" type="button" data-act="newinst" data-id="${a.id}">+ เพิ่มผ่อนสินค้า</button></div>
      ${
        a.installments?.length
          ? `<ul class="mt-txs">${a.installments
              .map((l) => `<li><button class="mt-acct-row" type="button" data-act="acct" data-id="${l.id}">${acctImg('loan', 'is-sm')}<span class="mt-tx-main"><span class="mt-tx-note">${esc(l.name)}</span><span class="mt-sub">งวดละ ${money(l.monthlyPayment)}${l.installments ? ` · งวด ${l.paidInstallments}/${l.installments}` : ''}${l.monthsLeft ? ` · อีก ${l.monthsLeft} งวด` : ''}</span>${l.installments ? bar(l.paidInstallments / l.installments, 'var(--accent)') : ''}</span><span class="num mt-amt">${money(l.used)}</span></button></li>`)
              .join('')}</ul>`
          : '<p class="mt-empty">ไม่มี · ผ่อนสินค้า 0% ผ่านบัตร เพิ่มที่นี่ ระบบจะกันวงเงินและตัดค่างวดตอนจ่ายบัตรให้เอง</p>'
      }`;
  }

  /** การ์ดความมั่งคั่งสุทธิ (ดำ-ทอง) */
  function worthCard() {
    const t = st.data.accountTotals;
    return `<section class="mt-worth">
      <div class="mt-worth-top"><span>ความมั่งคั่งสุทธิ</span></div>
      <b class="num ${t.net < 0 ? 'is-neg' : ''}">${money(t.net)}</b>
      <div class="mt-worth-row">
        <div><span>เงินในบัญชี</span><b class="num">${money(t.cash)}</b></div>
        ${t.invest ? `<div><span>ทอง · ลงทุน</span><b class="num">${money(t.invest)}</b></div>` : ''}
        ${t.receivable || !t.invest ? `<div><span>ค้างรับ</span><b class="num">${money(t.receivable)}</b></div>` : ''}
        <div><span>หนี้รวม</span><b class="num is-debt">${money(t.debt)}</b></div>
      </div>
    </section>`;
  }

  /** ภาพรวมบัญชีแยกกลุ่ม (หน้าหลัก) */
  function walletStrip() {
    const t = st.data.accountTotals;
    const list = activeAccts();
    const rows = GROUPS.map((g) => ({ ...g, list: list.filter((a) => inGroup(g, a)) })).filter((g) => g.list.length);
    return `<section class="mt-card mt-card-stk">
      ${stkHead('wallet', 'กระเป๋าเงิน', '<button class="mt-link" data-act="tab" data-tab="wallets">ทั้งหมด ›</button>')}
      <div class="mt-tiles">
        <div>${sticker('cash', 40)}<span>เงินในบัญชี</span><b class="num">${money(t.cash)}</b></div>
        <div>${sticker('debt', 40)}<span>หนี้รวม</span><b class="num ${t.debt ? 'is-debt' : ''}">${money(t.debt)}</b></div>
        <div>${sticker('growth', 40)}<span>สุทธิ</span><b class="num">${money(t.net)}</b></div>
      </div>
      <ul class="mt-groups">${rows
        .map(
          (g) => `<li><button class="mt-group is-${g.key}" data-act="tab" data-tab="wallets">
            <span class="mt-group-n">${g.label}<small>${g.list.length > 1 ? ` · ${g.list.length}` : g.list[0].name === g.label ? '' : ` · ${esc(g.list[0].name)}`}</small></span>
            <span class="mt-group-icons">${g.list.slice(0, 4).map((a) => acctImg(a.icon, 'is-sm')).join('')}</span>
            <b class="num">${g.key === 'loan' || g.key === 'card' ? '−' : ''}${money(groupTotal(g.list))}</b>
          </button></li>`
        )
        .join('')}</ul>
    </section>`;
  }

  function acctRow(a) {
    const neg = !isLiab(a) && a.known && a.balance < 0;
    return `<li><button class="mt-acct-row" data-act="acct" data-id="${a.id}">
      ${acctImg(a.icon)}
      <span class="mt-tx-main"><span class="mt-tx-note">${esc(a.name)}</span><span class="mt-sub">${esc(acctSub(a))}${a.type === 'card' && a.dueDay ? ` · จ่ายวันที่ ${a.dueDay}` : ''}</span>
        ${a.type === 'card' && a.known && a.limit ? cardBar(a) : ''}
        ${a.type === 'loan' && a.principal ? `${bar(a.pctPaid, 'var(--ink)')}<span class="mt-sub">จ่ายแล้ว ${Math.round(a.pctPaid * 100)}% ของ ${money(a.principal)}</span>` : ''}</span>
      <span class="num mt-amt ${!a.known && !isLiab(a) ? 'is-unset' : ''} ${neg || a.type === 'loan' ? 'is-neg' : ''}">${acctFigure(a)}</span>
    </button></li>`;
  }

  /** สรุปหนี้: บัตร (รูดค้าง) · ผ่อนผ่านบัตร · หนี้อื่น · ต้องจ่ายเดือนนี้ */
  function debtCard() {
    const t = st.data.accountTotals;
    if (!t.debt && !t.payThisMonth) return '';
    const parts = [
      ['บัตรเครดิต (รูดค้าง)', t.cardDebt, 'var(--ink)'],
      ['ผ่อนสินค้าผ่านบัตร', t.instDebt, 'var(--accent)'],
      ['หนี้อื่น (ผ่อนรถ ยืม ฯลฯ)', t.loanDebt, 'var(--red)'],
    ].filter((x) => x[1] > 0);
    return `<section class="mt-card mt-card-stk">
      ${stkHead('debt', 'หนี้สินของฉัน', `<b class="num is-bad">${money(t.debt)}</b>`)}
      <span class="mt-stack">${parts.map(([, v, c]) => `<i style="width:${((v / (t.debt || 1)) * 100).toFixed(1)}%;background:${c}"></i>`).join('')}</span>
      <dl class="mt-kv">${parts.map(([l, v, c]) => `<div><dt><i class="mt-dot" style="background:${c}"></i> ${l}</dt><dd class="num">${money(v)}</dd></div>`).join('')}
        <div class="is-total"><dt>ต้องจ่ายเดือนนี้ (บิลบัตร + ค่างวด)</dt><dd class="num">${money(t.payThisMonth)}</dd></div></dl>
    </section>`;
  }

  /** ที่มาของยอดคงเหลือ: ยอดตั้งต้น + รับ − จ่าย ± โอน (และรายการที่ไม่ได้นับ) ให้ตรวจเทียบกับแอปธนาคารได้ */
  function balanceBreakdown(a) {
    const b = a.breakdown;
    const row = (l, v, cls = '') => `<div><dt>${l}</dt><dd class="num ${cls}">${v}</dd></div>`;
    // รายการที่ยังไม่ได้หัก/บวกในยอด (จดไว้ก่อนตั้งยอดแบบเดิม)
    const skipped = [
      ...st.data.txs.filter((t) => t.wallet === a.id && !countsIn(a, t)).map((t) => ({ note: t.note, date: t.date, v: t.type === 'income' ? t.amount : -t.amount })),
      ...st.data.transfers.filter((x) => (x.from === a.id || x.to === a.id) && !countsIn(a, x)).map((x) => ({ note: x.note, date: x.date, v: x.to === a.id ? x.amount : -x.amount })),
    ].sort((p, q) => (p.date < q.date ? 1 : -1));
    const label = b.setAt ? `ยอดตั้งต้น (ตั้งยอด ${money(b.setValue)} เมื่อ ${thaiDate(b.setAt.slice(0, 10))})` : b.since ? `ยอดที่ตั้งไว้ (${thaiDate(b.since)})` : 'เริ่มจาก (ยังไม่ได้ตั้งยอด)';
    return `<details class="mt-breakdown" ${skipped.length ? 'open' : ''}><summary>ยอดนี้มาจากไหน</summary>
      ${
        skipped.length
          ? `<div class="mt-skipbox"><b>⚠️ ยังไม่ได้${skipped.reduce((s, x) => s + x.v, 0) < 0 ? 'หัก' : 'นับ'} ${skipped.length} รายการ รวม ${money(Math.abs(skipped.reduce((s, x) => s + x.v, 0)))}</b>
              <ul>${skipped.slice(0, 8).map((x) => `<li><span>${thaiDate(x.date, { year: false })} · ${esc(x.note)}</span><span class="num">${x.v > 0 ? '+' : '−'}${money(Math.abs(x.v))}</span></li>`).join('')}${skipped.length > 8 ? `<li class="mt-sub">และอีก ${skipped.length - 8} รายการ</li>` : ''}</ul>
              <button class="mt-btn" type="button" data-act="countall" data-id="${a.id}">นับทั้งหมด → ยอดจะเป็น ${money(a.balance + skipped.reduce((s, x) => s + x.v, 0))}</button>
              <span class="mt-sub">รายการเหล่านี้จดไว้ก่อนตั้งยอด ระบบเดิมเลยไม่นับ ถ้ายอดที่ตั้งยังไม่ได้รวมรายการพวกนี้ กด "นับทั้งหมด"</span></div>`
          : ''
      }
      <dl class="mt-kv">
        ${row(label, money(b.opening))}
        ${b.txIn ? row('+ รายรับ', `+${money(b.txIn)}`, 'is-inc') : ''}
        ${b.txOut ? row('− รายจ่าย', `−${money(b.txOut)}`) : ''}
        ${b.xIn ? row('+ โอนเข้า', `+${money(b.xIn)}`, 'is-inc') : ''}
        ${b.xOut ? row('− โอนออก / จ่ายบัตร', `−${money(b.xOut)}`) : ''}
        ${row('<b>= ยอดคงเหลือ</b>', `<b>${money(a.balance)}</b>`)}
      </dl>
      ${(() => {
        // การโอนทั้งหมดของบัญชีนี้ (เห็นว่าเงินเข้า/ออกจากบัญชีไหน ลบได้ทันที)
        const xs = st.data.transfers.filter((x) => (x.from === a.id || x.to === a.id) && countsIn(a, x)).sort((p, q) => (p.date < q.date ? 1 : -1));
        if (!xs.length) return '';
        return `<details class="mt-xlist"><summary>ดูการโอนทั้งหมด ${xs.length} รายการ</summary><ul>${xs
          .map((x) => {
            const inn = x.to === a.id;
            const other = acctById(inn ? x.from : x.to);
            return `<li><span><span><b>${thaiDate(x.date, { year: false })}</b> · ${esc(x.note)}</span><small>${inn ? 'จาก' : 'ไป'} ${esc(other?.name || 'บัญชีที่ลบแล้ว')}${other?.archived ? ' (ลบแล้ว)' : ''}</small></span>
              <span class="num ${inn ? 'is-inc' : ''}">${inn ? '+' : '−'}${money(x.amount)}</span><button class="mt-x" type="button" data-act="delxfer" data-id="${x.id}" aria-label="ลบการโอนนี้">✕</button></li>`;
          })
          .join('')}</ul></details>`;
      })()}
      <p class="mt-sub">ทุกรายการที่จดในบัญชีนี้ หัก/บวกในยอดให้หมด ไม่ว่าจะจดย้อนหลังแค่ไหน · ลบรายการหรือการโอน ยอดคืนค่าทันที</p>
    </details>`;
  }

  // ---------------- เงินออม ----------------
  const SAVE_KIND = { spend: 'ใช้จ่าย', borrow: 'ยืมไปหมุน', withdraw: 'เบิกออก' };
  const savingsOf = (id) => (st.data.savings || []).find((s) => s.id === id);
  const monthLabel = (ym) => `${TH_MONTHS[Number(ym.slice(5, 7)) - 1]} ${String(Number(ym.slice(0, 4)) + 543).slice(2)}`;

  /** การ์ดสรุปเงินออมทุกบัญชี (หน้ากระเป๋า / งบ) */
  function savingsCard() {
    const list = st.data.savings || [];
    if (!list.length) return '';
    const total = list.reduce((a, s) => a + s.balance, 0);
    const owed = list.reduce((a, s) => a + s.owed, 0);
    return `<section class="mt-card mt-card-stk">
      ${stkHead('coin', 'เงินออม', `<b class="num">${money(total)}</b>`)}
      ${owed > 0 ? `<p class="mt-saveowed">ยืมเงินออมไปหมุน ต้องคืนรวม <b class="num">${money(owed)}</b></p>` : ''}
      <ul class="mt-catlist">${list
        .map(
          (s) => `<li><button class="mt-catrow" data-act="acct" data-id="${s.id}">${acctImg(s.icon, 'is-sm')}
          <span class="mt-catname">${esc(s.name)}<small class="mt-sub">${s.purpose ? `ออมเพื่อ ${esc(s.purpose)} · ` : ''}เดือนนี้ +${money(s.month.deposit + s.month.repay)} / −${money(s.month.spend + s.month.borrow + s.month.withdraw)}${s.owed > 0 ? ` · ค้างคืน ${money(s.owed)}` : ''}</small>
          ${s.goal ? bar(s.pct, 'var(--accent)') : ''}${s.plan && s.left > 0 ? `<small class="mt-sub">${s.plan.needThisMonth > 0 ? `เดือนนี้ต้องเก็บอีก ${money(s.plan.needThisMonth)}` : 'เดือนนี้เก็บครบแล้ว ✓'} · เดือนละ ${money(s.plan.perMonth)} ถึง ${thaiDate(s.plan.goalDate, { year: false })}</small>` : ''}</span>
          <b class="num">${money(s.balance)}${s.goal ? `<small class="mt-sub">/ ${money(s.goal)}</small>` : ''}</b></button></li>`
        )
        .join('')}</ul>
    </section>`;
  }

  /** แผนออม: ต้องเก็บเดือนละเท่าไร · เดือนนี้เก็บไปแล้ว/ขาดอีก (ต้องมีเป้า + วันที่ต้องใช้เงิน) */
  function savingsPlan(s) {
    if (!s.goal) return '';
    if (!s.plan) return '<p class="mt-sub">ใส่ "ต้องมีภายในวันที่" ในฟอร์มด้านล่าง ระบบจะคิดให้ว่าต้องเก็บเดือนละเท่าไร</p>';
    const p = s.plan;
    if (s.left <= 0) return `<div class="mt-saveplan is-done"><b>ถึงเป้าแล้ว 🎉</b><span class="mt-sub">ก่อนวันที่ ${thaiDate(p.goalDate)}</span></div>`;
    if (p.overdue) return `<div class="mt-saveplan is-late"><b>เลยวันที่ ${thaiDate(p.goalDate)} แล้ว ยังขาด ${money(s.left)}</b><span class="mt-sub">เลื่อนวันที่ หรือปรับเป้าในฟอร์มด้านล่าง</span></div>`;
    const done = Math.max(0, p.savedThisMonth);
    return `<div class="mt-saveplan ${p.needThisMonth > 0 ? '' : 'is-done'}">
      <div class="mt-saveplan-h"><span>ต้องเก็บเดือนละ</span><b class="num">${money(p.perMonth)}</b></div>
      <span class="mt-sub">อีก ${p.monthsLeft} เดือน (${p.daysLeft} วัน) ถึง ${thaiDate(p.goalDate)}</span>
      ${bar(p.perMonth ? done / p.perMonth : 1, p.needThisMonth > 0 ? 'var(--accent)' : 'var(--green)')}
      <span class="mt-saveplan-m">เดือนนี้เก็บแล้ว <b class="num">${money(done)}</b> · ${p.needThisMonth > 0 ? `ขาดอีก <b class="num">${money(p.needThisMonth)}</b>` : '<b>ครบแล้ว ✓</b>'}</span>
      ${p.needThisMonth > 0 ? `<button class="mt-btn-s" type="button" data-act="savedeposit" data-id="${s.id}" data-v="${p.needThisMonth}">ฝากเดือนนี้ ${money(p.needThisMonth)}</button>` : ''}
    </div>`;
  }

  /** รายละเอียดบัญชีเงินออม (ในหน้าบัญชี): เป้า · ค้างคืน · รายเดือน · เบิกไปใช้อะไร */
  function savingsDetail(id) {
    const s = savingsOf(id);
    if (!s) return '';
    return `<section class="mt-savedetail">
      <div class="mt-card-h"><h3>${sticker('coin', 26)} เงินออม${s.purpose ? ` · ${esc(s.purpose)}` : ''}</h3>${s.goal ? `<span class="mt-sub num">${Math.round(s.pct * 100)}% ของ ${money(s.goal)}</span>` : '<span class="mt-sub">ไม่ได้ตั้งเป้า</span>'}</div>
      ${s.goal ? `${bar(s.pct, 'var(--accent)', 'is-lg')}<p class="mt-sub">${s.left > 0 ? `ขาดอีก ${money(s.left)}` : 'ถึงเป้าแล้ว 🎉'}</p>` : ''}
      ${savingsPlan(s)}
      ${
        s.owed > 0
          ? `<div class="mt-saveowed"><span>ยืมไปหมุน ต้องคืน <b class="num">${money(s.owed)}</b></span><button class="mt-btn-s" type="button" data-act="savepay" data-id="${s.id}" data-v="${s.owed}">คืนเงินออม</button></div>`
          : ''
      }
      <h4 class="mt-sec">รายเดือน</h4>
      <table class="mt-savemonths"><thead><tr><th>เดือน</th><th>ฝาก/คืน</th><th>เบิกออก</th><th>สุทธิ</th></tr></thead><tbody>${
        s.months.length
          ? s.months
              .slice(0, 6)
              .map((m) => `<tr><td>${monthLabel(m.month)}</td><td class="num is-inc">+${money(m.deposit + m.repay)}</td><td class="num">−${money(m.spend + m.borrow + m.withdraw)}</td><td class="num ${m.net < 0 ? 'is-bad' : ''}">${m.net >= 0 ? '+' : ''}${money(m.net)}</td></tr>`)
              .join('')
          : '<tr><td colspan="4" class="mt-sub">ยังไม่มีรายการ</td></tr>'
      }</tbody></table>
      <h4 class="mt-sec">เบิกไปใช้อะไร</h4>
      ${
        s.outflows.length
          ? `<ul class="mt-saveout">${s.outflows
              .slice(0, 12)
              .map((o) => {
                const other = o.other ? acctById(o.other) : null;
                return `<li><span class="mt-saveout-t"><b>${esc(o.note)}</b><small>${thaiDate(o.date, { year: false })} · ${SAVE_KIND[o.kind]}${other ? ` → ${esc(other.name)}` : o.categoryId ? ` · ${esc(cat(o.categoryId).name)}` : ''}</small></span>
                  <b class="num">−${money(o.amount)}</b>
                  ${o.transfer && (o.kind === 'borrow' || o.kind === 'withdraw') ? `<button class="mt-link" type="button" data-act="saverepay" data-id="${o.id}" data-v="${o.kind === 'borrow' ? '1' : ''}">${o.kind === 'borrow' ? 'ไม่ต้องคืน' : 'นับเป็นยืม'}</button>` : ''}</li>`;
              })
              .join('')}</ul>`
          : '<p class="mt-empty">ยังไม่ได้เบิกเงินออมเลย เก่งมาก 🐷</p>'
      }
      <div class="mt-chips">
        <button class="mt-chip" type="button" data-act="savedeposit" data-id="${s.id}">+ ฝากเงินออม</button>
        <button class="mt-chip" type="button" data-act="xfer" data-id="${s.id}">− เบิก / ยืมไปหมุน</button>
      </div>
    </section>`;
  }

  function walletsView() {
    const t = st.data.accountTotals;
    const list = activeAccts();
    const hidden = st.data.accounts.filter((a) => a.archived);
    const xfers = [...st.data.transfers].sort(byNewest).slice(0, 8);
    const unset = list.filter((a) => !a.known).length;
    const est = list.filter((a) => a.estimated);
    const skipAcc = list.filter((a) => a.breakdown?.skipN);
    const sections = GROUPS.map((g) => ({ ...g, list: list.filter((a) => inGroup(g, a)) }));
    const addLabel = { cash: '+ เพิ่ม', bank: '+ เพิ่มบัญชี', ewallet: '+ เพิ่ม e-Wallet', receivable: '+ ให้ยืม', loan: '+ เพิ่มหนี้', card: '+ เพิ่มบัตร', invest: '+ เพิ่มบัญชีทอง / ลงทุน' };
    return `
      <div class="mt-row-h"><h2>กระเป๋าเงิน</h2><button class="mt-btn-s" data-act="xfer">⇄ โอน / จ่าย</button></div>
      ${worthCard()}
      ${debtCard()}
      ${unset ? `<p class="mt-sub mt-note">มี ${unset} บัญชีที่ยังไม่ได้ตั้งยอด แตะบัญชีแล้วใส่ยอดตอนนี้ ระบบจะคิดยอดให้ทุกครั้งที่จด</p>` : ''}
      ${skipAcc.map((a) => `<button class="mt-skipnote" data-act="acct" data-id="${a.id}">⚠️ ${esc(a.name)} ยังมี ${a.breakdown.skipN} รายการที่ไม่ได้หัก/บวกในยอด · แตะเพื่อตรวจและนับ ›</button>`).join('')}
      ${est.length ? `<p class="mt-sub mt-note">ยอดของ ${est.map((a) => esc(a.name)).join(', ')} คิดจากรายการที่จด (เริ่มจาก ฿0) ถ้าไม่ตรงกับในแอปธนาคาร แตะบัญชีแล้วใส่ยอดจริงตอนนี้</p>` : ''}
      ${sections
        .filter((g) => g.list.length || ['bank', 'card', 'loan', 'invest'].includes(g.key))
        .map(
          (g) => `<section class="mt-card mt-gsec is-${g.key}">
        <div class="mt-card-h"><h3>${acctImg(g.key, 'is-sm')} ${g.label}</h3><span class="mt-sub num">${g.list.length ? money(groupTotal(g.list)) : ''}</span></div>
        ${g.list.length ? `<ul class="mt-txs">${g.list.map(acctRow).join('')}</ul>` : `<p class="mt-empty">${g.key === 'loan' ? 'ไม่มีหนี้ 🎉' : g.key === 'invest' ? 'ยังไม่มี · ซื้อทอง/ออมทองไม่นับเป็นรายจ่าย เงินย้ายมาอยู่ที่นี่' : 'ยังไม่มี'}</p>`}
        <button class="mt-link" data-act="newacct" data-type="${g.key}">${addLabel[g.key]}</button>
      </section>`
        )
        .join('')}
      ${savingsCard()}
      <section class="mt-card mt-card-stk">
        ${stkHead('repeat', 'โอน · จ่ายบัตร · จ่ายหนี้', '<button class="mt-link" data-act="xfer">+ เพิ่ม</button>')}
        ${
          xfers.length
            ? `<ul class="mt-txs">${xfers
                .map(
                  (x) => {
                    // โอนย้อนหลังก่อนวันตั้งยอด → ไม่นับในยอดบัญชีนั้น (บอกให้รู้ + กดนับรวมได้)
                    const skip = [acctById(x.from), acctById(x.to)].filter((a) => a && !countsIn(a, x));
                    return `<li><div class="mt-tx">
                    <span class="mt-xfer">${acctImg(wallet(x.from).icon || 'bank', 'is-xs')}<i>→</i>${acctImg(wallet(x.to).icon || 'bank', 'is-xs')}</span>
                    <span class="mt-tx-main"><span class="mt-tx-note">${esc(x.note)}</span><span class="mt-sub">${thaiDate(x.date)} · ${esc(wallet(x.from).name)} → ${esc(wallet(x.to).name)}</span>${
                      skip.length
                        ? `<span class="mt-xskip">ไม่นับในยอด ${skip.map((a) => esc(a.name)).join(', ')} (ก่อนวันตั้งยอด) <button class="mt-chip" data-act="xfercount" data-id="${x.id}">นับรวมในยอด</button></span>`
                        : [acctById(x.from), acctById(x.to)].some((a) => a?.since && x.date < a.since)
                          ? `<span class="mt-xskip is-ok">จดย้อนหลัง · นับในยอดแล้ว <button class="mt-link" data-act="xferuncount" data-id="${x.id}">ไม่นับ (ยอดที่ตั้งรวมแล้ว)</button></span>`
                          : ''
                    }</span>
                    <span class="num mt-amt">${money(x.amount)}</span>
                    <button class="mt-x" data-act="delxfer" data-id="${x.id}" aria-label="ลบรายการนี้">✕</button></div></li>`;
                  }
                )
                .join('')}</ul>`
            : '<p class="mt-empty">ย้ายเงินระหว่างบัญชี เติม e-Wallet จ่ายบัตร จ่ายหนี้ ให้ยืม — ไม่นับเป็นรายรับรายจ่าย</p>'
        }
      </section>
      ${
        hidden.length
          ? `<section class="mt-card"><div class="mt-card-h"><h3>บัญชีที่ลบ (ซ่อนไว้)</h3></div>
              <p class="mt-sub">ยังเก็บประวัติไว้ การโอนกับบัญชีเหล่านี้ยังนับในยอดบัญชีอื่น แตะเพื่อลบถาวรพร้อมรายการ</p>
              <ul class="mt-txs">${hidden.map((a) => `<li><button class="mt-acct-row" data-act="acct" data-id="${a.id}">${acctImg(a.icon, 'is-sm')}<span class="mt-tx-main"><span class="mt-tx-note">${esc(a.name)}</span><span class="mt-sub">${a.count} รายการ</span></span><span class="mt-sub">ลบถาวร ›</span></button></li>`).join('')}</ul></section>`
          : ''
      }`;
  }

  // ---------------- ปฏิทิน ----------------
  function calendarView(txs) {
    const by = {};
    for (const t of txs) {
      const d = (by[t.date] ||= { inc: 0, exp: 0, n: 0 });
      d[t.type === 'income' ? 'inc' : 'exp'] += t.amount;
      d.n++;
    }
    const s = summarize(txs);
    const days = diffDays(st.cycle.from, st.cycle.to) + 1;
    const lead = (weekday(st.cycle.from) + 6) % 7; // เริ่มวันจันทร์
    const today = todayStr();
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<span class="is-pad"></span>');
    for (let i = 0; i < days; i++) {
      const d = addDays(st.cycle.from, i);
      const v = by[d];
      cells.push(`<button class="${d === st.day ? 'is-on' : ''} ${d === today ? 'is-today' : ''} ${d > today ? 'is-future' : ''}" data-act="day" data-v="${d}">
        <b>${Number(d.slice(8))}</b>${v?.exp ? `<small class="num is-exp">${short(v.exp)}</small>` : ''}${v?.inc ? `<small class="num is-inc">+${short(v.inc)}</small>` : ''}</button>`);
    }
    const sel = st.day && st.day >= st.cycle.from && st.day <= st.cycle.to ? st.day : '';
    const dayTxs = sel ? txs.filter((t) => t.date === sel).sort(byNewest) : [];
    return `
      <section class="mt-card">
        <dl class="mt-kv is-row"><div><dt>รายรับ</dt><dd class="num is-inc">${money(s.income)}</dd></div><div><dt>รายจ่าย</dt><dd class="num">${money(s.expense)}</dd></div><div><dt>คงเหลือ</dt><dd class="num ${s.net < 0 ? 'is-bad' : ''}">${money(s.net)}</dd></div></dl>
        <div class="mt-cal-h">${['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'].map((d) => `<span>${d}</span>`).join('')}</div>
        <div class="mt-cal">${cells.join('')}</div>
      </section>
      ${
        sel
          ? `<section class="mt-card"><div class="mt-card-h"><h3>${TH_DAYS[weekday(sel)]} ${thaiDate(sel)}</h3><button class="mt-btn-s" data-act="add" data-date="${sel}">+ จด</button></div>
          ${dayTxs.length ? `<ul class="mt-txs">${dayTxs.map(txItem).join('')}</ul>` : '<p class="mt-empty">วันนี้ไม่ได้ใช้เงิน 🏆</p>'}</section>`
          : '<p class="mt-sub mt-note">แตะวันที่เพื่อดูรายการของวันนั้น</p>'
      }`;
  }

  // ---------------- สลิป / ใบเสร็จ ----------------
  function slipView(txs) {
    const list = txs.filter((t) => t.attachment || t.source === 'slip').sort(byNewest);
    if (!list.length) return '<section class="mt-card"><p class="mt-empty">ยังไม่มีสลิปในรอบนี้ · ส่งรูปสลิปโอนเงินหรือใบเสร็จในแชท LINE ระบบจะอ่านยอดและเก็บรูปไว้ที่นี่</p></section>';
    return `<p class="mt-sub">${list.length} รายการจากสลิป · รวม <b class="num">${money(list.reduce((a, t) => a + (t.type === 'income' ? 0 : t.amount), 0))}</b></p>
      <div class="mt-slips">${list
        .map((t) => {
          const img = t.attachment && backend.fileUrl ? backend.fileUrl(t.attachment) : '';
          return `<button class="mt-slip" data-act="edit" data-id="${t.id}">
            ${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<span class="mt-slip-ph">🧾<small>${t.meta?.bank ? esc(t.meta.bank) : 'สลิป'}</small></span>`}
            <span class="mt-slip-b"><b class="num ${t.type === 'income' ? 'is-inc' : ''}">${t.type === 'income' ? '+' : ''}${money(t.amount)}</b><small>${esc(t.note)}</small><small>${thaiDate(t.date)}</small></span>
          </button>`;
        })
        .join('')}</div>`;
  }

  // ---------------- ตั้งค่า ----------------
  function settingsView() {
    const s = st.data.settings;
    const cmd = [
      ['ข้าว 50', 'จดรายจ่าย'],
      ['กาแฟ 45 ขนม 30', 'หลายรายการในข้อความเดียว'],
      ['+เงินเดือน 25000', 'จดรายรับ'],
      ['เมื่อวาน แท็กซี่ 120', 'จดย้อนหลัง'],
      ['ส่งรูปสลิป', 'AI อ่านยอดให้'],
      ['ส่งข้อความเสียง', 'พูดแทนพิมพ์'],
      ['ส่งไฟล์ PDF Statement', 'นำเข้าทั้งเดือน'],
      ['ส่งรูปตามหลังรายการ', 'แนบเป็นหลักฐาน'],
      ['รอบบัญชี 25', 'เริ่มรอบวันเงินเดือนออก'],
      ['ตั้งค่า', 'ตั้งค่าเริ่มต้นใหม่'],
      ['เชิญบอทเข้ากลุ่ม', 'จดบัญชีร่วมกับครอบครัว'],
      ['สรุป / สรุปเดือนนี้', 'ดูสรุป'],
      ['บัญชี', 'ดูยอดทุกบัญชีและบัตร'],
      ['ข้าว 50 กสิกร', 'ระบุบัญชีที่จ่าย'],
      ['ยอด กสิกร 12000', 'ตั้งยอดเงินในบัญชี'],
      ['โอน 500 กสิกร ไป ทรู', 'โอนระหว่างบัญชี'],
      ['จ่ายบัตร ktc 3000', 'ชำระบัตรเครดิต'],
      ['กดเงิน 2000 กสิกร', 'กดเงินสด'],
      ['งบ 15000', 'ตั้งงบทั้งเดือน'],
      ['งบ อาหาร 5000', 'ตั้งงบรายหมวด'],
      ['เป้า เที่ยวญี่ปุ่น 50000', 'สร้างเป้าหมาย'],
      ['ออม เที่ยวญี่ปุ่น 1000', 'หยอดกระปุก'],
      ['ประจำ ค่าเน็ต 599 ทุกวันที่ 5', 'รายการประจำ'],
      ['เตือน 21:00', 'เตือนจดทุกวัน'],
      ['หาร 900 3', 'หารบิล'],
      ['ลบ', 'ลบรายการล่าสุด'],
      ['ส่งออก', 'ดาวน์โหลด CSV'],
      ['ลบข้อมูล', 'ล้างรายการ / ลบบัญชี'],
    ];
    const menu = [
      ['tab', 'budget', 'budget', 'งบประมาณ', 'งบรวม · งบรายหมวด · เป้าหมายออม'],
      ['tab', 'wallets', 'wallets', 'กระเป๋าเงิน', 'บัญชี · บัตร · หนี้'],
      ['tab', 'analysis', 'analysis', 'วิเคราะห์', 'รายงาน · สุขภาพการเงิน'],
      ['opencal', '', 'cal', 'ปฏิทิน', 'รายรับรายจ่ายรายวัน'],
      ['obcats', '', 'list', 'หมวดหมู่', 'เลือกหมวดที่ใช้ · เพิ่มหมวดเอง'],
      ['obfull', '', 'gear', 'ติดตั้งครั้งแรก', 'ดูขั้นตอนตั้งค่าอีกครั้ง'],
      ['export', '', 'download', 'ส่งออกข้อมูล', 'CSV · Excel'],
    ];
    return `
      <div class="mt-row-h"><h2>เมนู</h2></div>
      ${profileCard()}
      <section class="mt-menu">${menu
        .map(([act, tab, ic, title, sub]) => `<button data-act="${act}" ${tab ? `data-tab="${tab}"` : ''}><i>${icon(ic)}</i><span><b>${title}</b><small>${sub}</small></span></button>`)
        .join('')}</section>
      <div class="mt-row-h"><h2>ตั้งค่า</h2></div>
      <section class="mt-card">
        <form class="mt-form" data-form="settings">
          <label for="mt-name">ชื่อที่ให้บอทเรียก</label>
          <input id="mt-name" name="name" value="${esc(st.data.user.name)}" maxlength="40">
          <label for="mt-reminder">เตือนจดรายจ่ายทุกวัน</label>
          <div class="mt-row"><input id="mt-reminder" name="reminder" type="time" value="${s.reminder || ''}"><span class="mt-sub">${s.reminder ? 'เปิดอยู่' : 'ปิดอยู่ (เว้นว่าง = ไม่เตือน)'}</span></div>
          <label for="mt-cycle">รอบงบเริ่มวันที่ (เช่น วันเงินเดือนออก)</label>
          <select id="mt-cycle" name="cycleStartDay">${Array.from({ length: 31 }, (_, i) => i + 1)
            .map((d) => `<option value="${d}" ${(s.cycleStartDay || 1) === d ? 'selected' : ''}>วันที่ ${d}${d === 1 ? ' (ต้นเดือน)' : ''}</option>`)
            .join('')}</select>
          <label class="mt-check"><input type="checkbox" id="mt-report" name="monthlyReport" ${s.monthlyReport !== false ? 'checked' : ''}> ส่งรายงานสรุปให้ทุกวันแรกของรอบ 09:00 น.</label>
          <label for="mt-wallet">บัญชีที่ใช้จ่ายบ่อยที่สุด (ค่าเริ่มต้น)</label>
          <select id="mt-wallet" name="defaultWallet">${walletOptions(s.defaultWallet)}</select>
          <span class="mt-sub">จดในแชทโดยไม่บอกบัญชี จะตัดจากบัญชีนี้ · <button type="button" class="mt-link" data-act="tab" data-tab="wallets">จัดการบัญชีและบัตร</button></span>
          <button class="mt-btn" type="submit">บันทึกการตั้งค่า</button>
        </form>
      </section>
      <section class="mt-card">
        <div class="mt-card-h"><h3>ข้อมูลของฉัน</h3><span class="mt-sub num">${st.data.txs.length} รายการ</span></div>
        <button class="mt-btn is-ghost" data-act="export">ส่งออก CSV (เปิดด้วย Excel ได้)</button>
        <a class="mt-btn is-ghost" href="/privacy/" target="_blank" rel="noopener">นโยบายความเป็นส่วนตัวและข้อตกลง</a>
        ${backend.reset ? '<button class="mt-btn is-ghost" data-act="reset">รีเซ็ตข้อมูลเดโม</button>' : ''}
      </section>
      ${
        backend.clearData
          ? `<section class="mt-card mt-danger">
        <div class="mt-card-h"><h3>ลบข้อมูล</h3></div>
        <p class="mt-sub">ลบแล้วกู้คืนไม่ได้ แนะนำให้ส่งออก CSV เก็บไว้ก่อน</p>
        <button class="mt-btn is-ghost" data-act="wipe" data-v="tx">🧹 ล้างรายการทั้งหมด (เก็บการตั้งค่าไว้)</button>
        <button class="mt-btn is-ghost is-danger-text" data-act="wipe" data-v="all">🗑 ลบบัญชีและข้อมูลทั้งหมด</button>
      </section>`
          : ''
      }
      <section class="mt-card">
        <h3>คำสั่งในแชท LINE</h3>
        <dl class="mt-cmds">${cmd.map(([c, d]) => `<div><dt>${esc(c)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl>
      </section>`;
  }

  // ---------------- sheets ----------------
  function sheetView() {
    const sh = st.sheet;
    if (!sh) return '';
    let inner = '';
    if (sh.kind === 'tx') {
      const t = sh.tx || { type: 'expense', amount: '', categoryId: 'food', note: '', date: todayStr(), wallet: st.data.settings.defaultWallet };
      const type = sh.type || t.type;
      const cats = st.data.categories.filter((c) => c.type === type && (!c.hidden || c.id === t.categoryId));
      const curCat = sh.cat || (cat(t.categoryId).type === type ? t.categoryId : cats[0].id);
      inner = `
        <form class="mt-form" data-form="tx">
          <div class="mt-seg2">
            <button type="button" class="${type === 'expense' ? 'is-on is-exp' : ''}" data-act="sheettype" data-v="expense">รายจ่าย</button>
            <button type="button" class="${type === 'income' ? 'is-on is-inc' : ''}" data-act="sheettype" data-v="income">รายรับ</button>
          </div>
          <label for="mt-amount" class="mt-vh">จำนวนเงิน</label>
          <div class="mt-amount"><span>฿</span><input id="mt-amount" name="amount" type="number" step="any" inputmode="decimal" min="0" required value="${sh.amount ?? t.amount}" placeholder="0"></div>
          <label for="mt-note">รายการ</label>
          <input id="mt-note" name="note" value="${esc(sh.note ?? t.note)}" placeholder="เช่น ข้าวมันไก่" maxlength="120">
          <span class="mt-label">หมวด</span>
          <div class="mt-catgrid">${cats.map((c) => `<button type="button" class="${c.id === curCat ? 'is-on' : ''}" data-act="sheetcat" data-v="${c.id}"><span>${catIcon(c, 30)}</span>${esc(c.name)}</button>`).join('')}</div>
          <input type="hidden" name="categoryId" value="${curCat}">
          <input type="hidden" name="type" value="${type}">
          <label for="mt-date">วันที่</label>
          ${datePicker('tx', 'mt-date', sh.date ?? t.date)}
          <span class="mt-label">${type === 'income' ? 'เข้าบัญชี' : 'จ่ายจากบัญชี'}</span>
          ${acctPicker('tx', 'wallet', sh.wallet ?? t.wallet, spendable(sh.wallet ?? t.wallet))}
          ${(() => {
            // จดย้อนหลังก่อนวันตั้งยอดบัญชี → นับเข้ายอดให้ (ค่าเริ่มต้น) เอาติ๊กออกได้ถ้ายอดที่ตั้งรวมไปแล้ว
            const w = acctById(sh.wallet ?? t.wallet);
            if (!w?.since || (sh.date ?? t.date) >= w.since) return '';
            const checked = sh.countIn ?? (sh.tx ? countsIn(w, sh.tx) : true);
            return `<label class="mt-check mt-backdate"><input type="checkbox" name="countIn" ${checked ? 'checked' : ''}> นับรวมในยอดคงเหลือ ${esc(w.name)}</label>
              <span class="mt-sub">จดย้อนหลังได้ตามสบาย ระบบนับเข้ายอดให้ · เอาติ๊กออกถ้ายอดที่ตั้งไว้เมื่อ ${thaiDate(w.since)} รวมเงินก้อนนี้แล้ว (กันนับซ้ำ)</span>`;
          })()}
          ${(() => {
            // ทริป: จดใหม่ระหว่างทริปที่กำลังเที่ยว → เลือกทริปนั้นไว้ให้
            const trips = (st.data.trips || []).filter((x) => x.active || x.id === (sh.trip ?? t.trip) || x.start >= addDays(todayStr(), -120)).slice(0, 12);
            if (!trips.length) return '';
            const cur = sh.trip ?? (sh.tx ? t.trip || '' : type === 'expense' ? activeTripOf()?.id || '' : '');
            const items = [{ v: '', ic: sticker('home', 28), label: 'ประจำวัน', sub: 'ไม่ใช่ค่าทริป' }, ...trips.map((x) => ({ v: x.id, ic: `<span class="mt-trip-e">${esc(x.emoji)}</span>`, label: esc(x.name), sub: x.active ? 'กำลังเที่ยว' : tripDates(x) }))];
            return `<span class="mt-label">ทริป</span>${dropdown('tx-trip', cur, items, 'picktrip')}<input type="hidden" name="trip" value="${esc(cur)}">`;
          })()}
          ${sh.tx?.by ? `<p class="mt-sub">จดโดย ${esc(sh.tx.by)}</p>` : ''}
          ${sh.tx?.attachment && backend.fileUrl ? `<a class="mt-attach" href="${esc(backend.fileUrl(sh.tx.attachment))}" target="_blank" rel="noopener"><img src="${esc(backend.fileUrl(sh.tx.attachment))}" alt="รูปหลักฐานของรายการนี้" loading="lazy"><span>📎 หลักฐาน · แตะเพื่อดูเต็ม</span></a>` : ''}
          <button class="mt-btn" type="submit">${sh.tx ? 'บันทึกการแก้ไข' : 'บันทึก'}</button>
          ${sh.tx && sh.tx.type === 'expense' && /ทอง|กองทุน|หุ้น|คริปโต|crypto/i.test(sh.tx.note || '') && !/ทองหยอด|ทองหยิบ|ฝอยทอง|ทองม้วน|ทองเอก/.test(sh.tx.note || '')
            ? `<div class="mt-investtip">${sticker('gold', 34)}<div><b>ซื้อทอง/ลงทุนไม่ใช่รายจ่าย</b><small>เงินแค่ย้ายไปอยู่ในทอง ยังเป็นทรัพย์สินของเรา เปลี่ยนเป็น "โอนเข้าบัญชี${/กองทุน/.test(sh.tx.note) ? 'กองทุน' : /หุ้น/.test(sh.tx.note) ? 'หุ้น' : /คริปโต|crypto/i.test(sh.tx.note) ? 'คริปโต' : 'ทอง'}" แล้วรายจ่ายจะลดลง</small></div>
              <button class="mt-btn" type="button" data-act="toinvest" data-id="${sh.tx.id}" data-v="${/กองทุน/.test(sh.tx.note) ? 'fund' : /หุ้น/.test(sh.tx.note) ? 'stock' : /คริปโต|crypto/i.test(sh.tx.note) ? 'crypto' : 'gold'}">เปลี่ยนเป็นการลงทุน</button></div>`
            : ''}
          ${sh.tx ? (sh.confirmDel ? `<button class="mt-btn is-danger" type="button" data-act="deltx" data-id="${sh.tx.id}">ยืนยันลบรายการนี้</button>` : `<button class="mt-btn is-ghost" type="button" data-act="askdel">ลบรายการ</button>`) : ''}
        </form>`;
    } else if (sh.kind === 'acct' || sh.kind === 'newacct') {
      const a = sh.kind === 'acct' ? acctById(sh.id) : null;
      const type = sh.type || a?.type || 'bank';
      const isCard = type === 'card';
      const isLoan = type === 'loan';
      const liab = isCard || isLoan;
      const provs = st.data.providers.filter((p) => (type === 'loan' ? p.types.includes('bank') || p.types.includes('card') : p.types.includes(type)));
      const prov = sh.provider ?? a?.provider ?? '';
      const figure = a ? (a.known ? (liab ? a.used : a.balance) : '') : '';
      const txs = a ? st.data.txs.filter((t) => t.wallet === a.id).sort(byNewest).slice(0, 6) : [];
      const typeBtn = (v, l) => `<button type="button" class="${type === v ? 'is-on' : ''}" data-act="accttype" data-v="${v}">${l}</button>`;
      inner = `
        ${
          a
            ? `<div class="mt-acct-head">${acctImg(a.icon, 'is-lg')}
                <div><b class="num ${a.type === 'loan' ? 'is-neg' : ''}">${acctFigure(a)}</b><span class="mt-sub">${esc(a.type === 'invest' ? (a.value != null ? `มูลค่าตอนนี้ · ${acctSub(a)}` : `ต้นทุน (ยังไม่ได้ใส่มูลค่าตอนนี้)${a.weight ? ` · ${a.weight} กรัม` : ''}`) : a.type === 'loan' || a.type === 'receivable' ? acctSub(a) : a.type === 'card' ? (a.known ? 'ยอดใช้รวม (รูดค้าง + ผ่อน)' : 'รูดรอบนี้ (ยังไม่ตั้งยอด)') : `${a.estimated ? 'ยอดจากรายการที่จด (ยังไม่ได้ตั้งยอดจริง)' : a.known ? 'ยอดคงเหลือ' : 'ยังไม่ได้ตั้งยอด'} · รอบนี้ใช้ ${money(a.spent || 0)}`)}</span></div></div>
              ${a.type === 'card' && a.known ? cardDetail(a) : ''}
              ${a.isSavings ? savingsDetail(a.id) : ''}
              ${a.breakdown && a.count ? balanceBreakdown(a) : ''}
              ${a.type === 'loan' && a.principal ? bar(a.pctPaid, 'var(--ink)', 'is-lg') : ''}`
            : ''
        }
        <form class="mt-form" data-form="acct">
          <span class="mt-label">ประเภท</span>
          <div class="mt-seg4">${typeBtn('bank', 'ธนาคาร')}${typeBtn('ewallet', 'e-Wallet')}${typeBtn('card', 'บัตรเครดิต')}${typeBtn('cash', 'เงินสด')}${typeBtn('loan', 'หนี้สิน')}${typeBtn('receivable', 'ค้างรับ')}${typeBtn('invest', 'ทอง/ลงทุน')}</div>
          <input type="hidden" name="type" value="${type}">
          ${
            type === 'invest'
              ? `<span class="mt-label">ลงทุนอะไร</span>
          <div class="mt-chips">${[['gold', '🪙 ทอง'], ['fund', '📊 กองทุน'], ['stock', '📈 หุ้น'], ['crypto', '🪙 คริปโต'], ['other', '💼 อื่นๆ']]
            .map(([v, l]) => `<button type="button" class="mt-chip ${(sh.asset ?? a?.asset ?? 'gold') === v ? 'is-on' : ''}" data-act="acctasset" data-v="${v}">${l}</button>`)
            .join('')}</div>
          <input type="hidden" name="asset" value="${esc(sh.asset ?? a?.asset ?? 'gold')}">`
              : type === 'cash' || type === 'receivable'
              ? ''
              : `<span class="mt-label">${isCard ? 'ธนาคาร/ผู้ออกบัตร' : type === 'ewallet' ? 'ผู้ให้บริการ' : isLoan ? 'กู้กับธนาคาร (ถ้ามี)' : 'ธนาคาร'}</span>
          <div class="mt-provs" role="radiogroup">${[{ id: '', short: 'อื่นๆ' }, ...provs]
            .map((p) => `<button type="button" role="radio" aria-checked="${p.id === prov}" class="${p.id === prov ? 'is-on' : ''}" data-act="acctprov" data-v="${p.id}">${acctImg(p.id || type)}<span>${esc(p.short || p.name)}</span></button>`)
            .join('')}</div>
          <input type="hidden" name="provider" value="${esc(prov)}">`
          }
          <label for="mt-acctname">ชื่อที่ใช้เรียก (พิมพ์ชื่อนี้ในแชทเพื่อเลือกบัญชี)</label>
          <input id="mt-acctname" name="name" value="${esc(sh.name ?? a?.name ?? '')}" placeholder="${isCard ? 'เช่น KTC, บัตรกสิกร' : type === 'ewallet' ? 'เช่น TrueMoney' : type === 'cash' ? 'เช่น เงินสด' : isLoan ? 'เช่น ผ่อนรถ, กยศ, ยืมแม่' : type === 'receivable' ? 'เช่น ต้น (ยืมไป)' : type === 'invest' ? 'เช่น ทอง, ออมทอง, กองทุน SSF' : 'เช่น กสิกร, SCB เงินเก็บ'}" maxlength="30">
          <label for="mt-bal">${isCard ? 'ยอดรูดที่ยังไม่ได้จ่าย (ไม่รวมยอดผ่อนสินค้า)' : isLoan ? 'ยอดหนี้คงค้างตอนนี้' : type === 'receivable' ? 'ยอดที่เขายังติดเราอยู่' : type === 'invest' ? (a ? 'ต้นทุนรวม (เงินที่ซื้อไปทั้งหมด − ที่ขายออก)' : 'ต้นทุนที่มีอยู่แล้ว (ซื้อไปก่อนเริ่มจด) ไม่มีใส่ 0') : 'ยอดเงินตอนนี้'}</label>
          <div class="mt-amount is-sm"><span>฿</span><input id="mt-bal" name="balance" type="number" inputmode="decimal" step="0.01" value="${sh.balance ?? figure}" placeholder="0"></div>
          ${
            type === 'invest'
              ? `<div class="mt-row2">
              <div><label for="mt-ivalue">มูลค่าตอนนี้ ฿ (ไม่ใส่ก็ได้)</label><input id="mt-ivalue" name="value" type="number" inputmode="decimal" step="0.01" min="0" value="${sh.value ?? a?.value ?? ''}" placeholder="ถ้าขายวันนี้ได้เท่าไร"></div>
              ${(sh.asset ?? a?.asset ?? 'gold') === 'gold' ? `<div><label for="mt-iweight">น้ำหนักทอง (กรัม)</label><input id="mt-iweight" name="weight" type="number" inputmode="decimal" step="0.001" min="0" value="${sh.weight ?? a?.weight ?? ''}" placeholder="1 บาท = 15.244 กรัม"></div>` : '<div></div>'}
            </div>
            <span class="mt-sub">ซื้อทอง/ลงทุนไม่นับเป็นรายจ่าย: ซื้อเพิ่ม = โอนเงินเข้าบัญชีนี้ · ขาย = โอนออก · ใส่มูลค่าตอนนี้เพื่อดูกำไร/ขาดทุน</span>`
              : ''
          }
          ${
            ['bank', 'ewallet', 'cash'].includes(type)
              ? `<div class="mt-savebox">
              <label class="mt-check"><input type="checkbox" name="isSavings" ${sh.isSavings ?? a?.isSavings ? 'checked' : ''}> ${sticker('coin', 24)} บัญชีเงินออม</label>
              <span class="mt-sub">ดูยอดออม เป้าหมาย เงินเข้า/ออกรายเดือน และเบิกไปใช้อะไรบ้าง · โอนออกไปบัญชีอื่นของเรานับเป็น "ยืมไปหมุน" ต้องคืน</span>
              <div class="mt-savefields">
                <div class="mt-row2">
                  <div><label for="mt-goal">เป้าหมาย (ไม่ใส่ก็ได้)</label><input id="mt-goal" name="goal" type="number" step="any" inputmode="decimal" min="0" value="${sh.goal ?? a?.goal ?? ''}" placeholder="เช่น 30000"></div>
                  <div><label for="mt-purpose">ออมเพื่อ</label><input id="mt-purpose" name="purpose" value="${esc(sh.purpose ?? a?.purpose ?? '')}" placeholder="เช่น ค่าเทอม" maxlength="40"></div>
                </div>
                <label for="mt-goaldate">ต้องมีภายในวันที่ (ไม่ใส่ก็ได้)</label>
                <input id="mt-goaldate" name="goalDate" type="date" value="${sh.goalDate ?? a?.goalDate ?? ''}" min="${todayStr()}">
                <span class="mt-sub">ใส่วันที่ต้องใช้เงิน (เช่น วันจ่ายค่าเทอม) ระบบจะบอกว่าต้องเก็บเดือนละเท่าไร</span>
              </div>
            </div>`
              : ''
          }
          ${
            isCard
              ? `<div class="mt-row2">
            <div><label for="mt-limit">วงเงินบัตร</label><input id="mt-limit" name="limit" type="number" step="any" inputmode="decimal" min="0" value="${sh.limit ?? a?.limit ?? ''}" placeholder="เช่น 20000"></div>
            <div><label for="mt-cbud">งบรูดต่อรอบ (ไม่ใส่ก็ได้)</label><input id="mt-cbud" name="cycleBudget" type="number" step="any" inputmode="decimal" min="0" value="${sh.cycleBudget ?? a?.cycleBudget ?? ''}" placeholder="เช่น 5000"></div>
          </div>
          <div class="mt-row2">
            <div><label for="mt-sday">วันตัดรอบบัญชี</label><input id="mt-sday" name="statementDay" type="number" inputmode="numeric" min="1" max="28" value="${sh.statementDay ?? a?.statementDay ?? ''}" placeholder="เช่น 18"></div>
            <div><label for="mt-due">ชำระภายในวันที่</label><input id="mt-due" name="dueDay" type="number" inputmode="numeric" min="1" max="31" value="${sh.dueDay ?? a?.dueDay ?? ''}" placeholder="เช่น 1"></div>
          </div>`
              : ''
          }
          ${
            isLoan
              ? `<div class="mt-row2">
            <div><label for="mt-pay">ค่างวดต่อเดือน</label><input id="mt-pay" name="monthlyPayment" type="number" step="any" inputmode="decimal" min="0" value="${sh.monthlyPayment ?? a?.monthlyPayment ?? ''}" placeholder="เช่น 6500"></div>
            <div><label for="mt-rate">ดอกเบี้ยต่อปี (%)</label><input id="mt-rate" name="rate" type="number" inputmode="decimal" min="0" step="0.01" value="${sh.rate ?? a?.rate ?? ''}" placeholder="เช่น 3.5"></div>
          </div>
          <div class="mt-row2">
            <div><label for="mt-principal">ยอดกู้ตั้งต้น</label><input id="mt-principal" name="principal" type="number" step="any" inputmode="decimal" min="0" value="${sh.principal ?? a?.principal ?? ''}" placeholder="ไว้ดู % ที่จ่ายแล้ว"></div>
            <div><label for="mt-due">จ่ายทุกวันที่</label><input id="mt-due" name="dueDay" type="number" inputmode="numeric" min="1" max="31" value="${sh.dueDay ?? a?.dueDay ?? ''}" placeholder="เช่น 5"></div>
          </div>
          <div class="mt-inst">
            <b>ผ่อนเป็นงวด (เช่น ผ่อนสินค้า 0%)</b>
            <label for="mt-via">ผ่อนผ่านบัตรเครดิต</label>
            <select id="mt-via" name="viaCard"><option value="">ไม่ผ่านบัตร (ผ่อนกับร้าน/ไฟแนนซ์/ธนาคาร)</option>${st.data.accounts
              .filter((c) => c.type === 'card' && !c.archived)
              .map((c) => `<option value="${c.id}" ${(sh.viaCard ?? a?.viaCard ?? '') === c.id ? 'selected' : ''}>💳 ${esc(c.name)}</option>`)
              .join('')}</select>
            <div class="mt-row2">
              <div><label for="mt-ninst">จำนวนงวดทั้งหมด</label><input id="mt-ninst" name="installments" type="number" inputmode="numeric" min="0" max="360" value="${sh.installments ?? a?.installments ?? ''}" placeholder="เช่น 36"></div>
              <div><label for="mt-billinst">งวดบนบิลล่าสุด</label><input id="mt-billinst" name="billInstallment" type="number" inputmode="numeric" min="0" max="360" value="${sh.billInstallment ?? (a?.installments ? Math.min(a.installments, (a.paidInstallments || 0) + 1) : '')}" placeholder="เช่น 12 (จาก 12/36)"></div>
            </div>
            <label class="mt-check"><input type="checkbox" name="billPaid" ${sh.billPaid ? 'checked' : ''}> จ่ายบิลงวดนั้นไปแล้ว</label>
            <span class="mt-sub">ใส่ ค่างวด + จำนวนงวด + งวดบนบิล ระบบคิดยอดคงเหลือให้เอง (ไม่ต้องกรอกยอดหนี้ด้านบน)</span>
          </div>`
              : ''
          }
          <p class="mt-sub">${a ? 'แก้ยอดเมื่อไรก็ได้ ระบบจะนับรายการต่อจากยอดใหม่' : 'ใส่ยอดตอนนี้ แล้วทุกรายการที่จดจะตัด/เพิ่มยอดให้อัตโนมัติ'}</p>
          <button class="mt-btn" type="submit">${a ? 'บันทึก' : 'เพิ่มบัญชี'}</button>
        </form>
        ${
          a
            ? `<div class="mt-card-h"><h3>รายการล่าสุดของบัญชีนี้</h3>${txs.length ? `<button class="mt-link" data-act="acctlist" data-id="${a.id}">ดูทั้งหมด</button>` : ''}</div>
              ${txs.length ? `<ul class="mt-txs">${txs.map(txItem).join('')}</ul>` : '<p class="mt-empty">ยังไม่มีรายการ</p>'}
              <button class="mt-btn is-ghost" type="button" data-act="xfer" data-id="${a.id}">${{ card: '💳 จ่ายบัตรนี้', loan: '🧾 จ่ายหนี้ / ผ่อนงวด', receivable: '💚 บันทึกการได้เงินคืน', invest: '🪙 ซื้อเพิ่ม (โอนเงินเข้า)' }[a.type] || '⇄ โอนเงินจากบัญชีนี้'}</button>${a.type === 'invest' ? `<button class="mt-btn is-ghost" type="button" data-act="xfer" data-id="${a.id}" data-v="sell">💰 ขาย (โอนเงินออก)</button>` : ''}
              ${
                sh.confirmDel
                  ? a.count
                    ? `<button class="mt-btn is-danger" type="button" data-act="delacct" data-id="${a.id}" data-purge="1">ลบพร้อมรายการทั้งหมด ${a.count} รายการ</button>
                       <span class="mt-sub">เหมือนไม่เคยมีบัญชีนี้ การโอนเข้า/ออกกับบัญชีอื่นจะถูกลบด้วย ยอดบัญชีอื่นคืนค่า</span>
                       <button class="mt-btn is-ghost" type="button" data-act="delacct" data-id="${a.id}">แค่ซ่อนบัญชี (เก็บประวัติไว้ ยอดบัญชีอื่นไม่เปลี่ยน)</button>`
                    : `<button class="mt-btn is-danger" type="button" data-act="delacct" data-id="${a.id}">ยืนยันลบ</button>`
                  : `<button class="mt-btn is-ghost is-danger-text" type="button" data-act="askdelacct">ลบบัญชีนี้</button>`
              }`
            : ''
        }`;
    } else if (sh.kind === 'xfer') {
      const list = activeAccts();
      let to = sh.to ?? (list.find((a) => a.type === 'card')?.id || list[1]?.id || '');
      const from = sh.from ?? (list.find((a) => a.type === 'bank' && a.id !== to)?.id || list.find((a) => a.id !== to)?.id || '');
      if (to === from) to = list.find((a) => a.id !== from)?.id || '';
      const toAcc = acctById(to);
      const suggest = toAcc?.type === 'card' && toAcc.known && toAcc.payNow > 0 ? toAcc.payNow : toAcc?.type === 'loan' ? toAcc.monthlyPayment || '' : '';
      inner = `
        <form class="mt-form" data-form="xfer">
          <p class="mt-sub">ย้ายเงินระหว่างบัญชีของเรา เช่น โอนเข้าบัญชีเก็บ เติม e-Wallet กดเงินสด หรือจ่ายบัตรเครดิต · ไม่นับเป็นรายรับรายจ่าย</p>
          <span class="mt-label">จากบัญชี</span>
          ${acctPicker('xfer', 'from', from, list)}
          <span class="mt-label">ไปบัญชี</span>
          ${acctPicker('xfer', 'to', to, list.filter((a) => a.id !== from))}
          ${
            acctById(from)?.isSavings && toAcc && ['bank', 'ewallet', 'cash', 'card'].includes(toAcc.type)
              ? `<label class="mt-check mt-backdate"><input type="checkbox" name="borrow" ${sh.borrow ?? true ? 'checked' : ''}> ยืมเงินออมไปหมุน (ต้องคืนภายหลัง)</label>
                 <span class="mt-sub">เอาติ๊กออกถ้าเบิกไปใช้จริง ไม่ต้องคืน · ตอนคืน ให้โอนกลับเข้า ${esc(acctById(from).name)} ระบบหักยอดค้างให้เอง</span>`
              : ''
          }
          <label for="mt-xamt" class="mt-vh">จำนวนเงิน</label>
          <div class="mt-amount"><span>฿</span><input id="mt-xamt" name="amount" type="number" step="any" inputmode="decimal" min="0" required value="${sh.amount ?? suggest}" placeholder="0"></div>
          ${toAcc && isLiab(toAcc) ? `<p class="mt-sub">${esc(toAcc.name)} ${toAcc.known ? (toAcc.type === 'card' ? `ต้องจ่ายบิล ${money(toAcc.payNow)}${toAcc.instDue ? ` (รวมค่างวดผ่อน ${money(toAcc.instDue)} ระบบตัดให้เอง)` : ''}` : `ยอดค้างจ่าย ${money(toAcc.used)}`) : 'ยังไม่ได้ตั้งยอด'}</p>` : ''}
          <label for="mt-xdate">วันที่</label>
          ${datePicker('xfer', 'mt-xdate', sh.date ?? todayStr(), 'data-change="xfer"')}
          <label for="mt-xnote">บันทึก</label><input id="mt-xnote" name="note" value="${esc(sh.note ?? '')}" placeholder="ไม่ใส่ก็ได้" maxlength="80">
          ${(() => {
            const d = sh.date ?? todayStr();
            const before = [acctById(from), toAcc].filter((a) => a?.since && d < a.since);
            if (!before.length) return '';
            return `<label class="mt-check mt-backdate"><input type="checkbox" name="countIn" ${sh.countIn ?? true ? 'checked' : ''}> นับรวมในยอด ${before.map((a) => esc(a.name)).join(', ')}</label>
              <span class="mt-sub">โอนย้อนหลังได้ ระบบนับเข้ายอดให้ · เอาติ๊กออกถ้ายอดที่ตั้งไว้รวมการโอนนี้แล้ว (กันนับซ้ำ)</span>`;
          })()}
          <button class="mt-btn" type="submit">${toAcc?.type === 'card' ? 'บันทึกการจ่ายบัตร' : toAcc?.type === 'loan' ? 'บันทึกการจ่ายหนี้' : 'บันทึกการโอน'}</button>
        </form>`;
    } else if (sh.kind === 'catbudget') {
      const c = cat(sh.id);
      const spent = summarize(cycleTxs()).cats.find((x) => x.id === c.id)?.total || 0;
      const lim = st.data.settings.catBudgets?.[c.id] || '';
      inner = `<form class="mt-form" data-form="catbudget"><input type="hidden" name="id" value="${c.id}">
        <p class="mt-sub">รอบนี้ใช้ไป <b class="num">${money(spent)}</b>${lim ? ` จากงบ <b class="num">${money(lim)}</b>` : ''}</p>
        ${lim ? bar(spent / lim, budgetTone(spent / lim), 'is-lg') : ''}
        <label for="mt-catlim">งบหมวดนี้ต่อเดือน (เว้นว่าง = ไม่ตั้ง)</label>
        <input id="mt-catlim" name="limit" type="number" step="any" inputmode="numeric" min="0" value="${lim}" placeholder="เช่น 5000">
        <button class="mt-btn" type="submit">บันทึกงบ</button>
        <button class="mt-btn is-ghost" type="button" data-act="filtercat" data-id="${c.id}">ดูรายการในหมวดนี้</button></form>`;
    } else if (sh.kind === 'total') {
      inner = `<form class="mt-form" data-form="total">
        <label for="mt-total">งบรวมต่อเดือน (บาท)</label>
        <input id="mt-total" name="total" type="number" step="any" inputmode="numeric" min="0" value="${st.data.settings.monthlyBudget || ''}" placeholder="เช่น 15000">
        <div class="mt-chips">${[10000, 15000, 20000, 30000].map((v) => `<button type="button" class="mt-chip" data-act="preset" data-v="${v}">${money(v)}</button>`).join('')}</div>
        <button class="mt-btn" type="submit">บันทึกงบ</button></form>`;
    } else if (sh.kind === 'cycle') {
      inner = `<form class="mt-form" data-form="cycle">
        <p class="mt-sub">สรุป งบ และรายงานประจำเดือนจะนับตามรอบนี้ แนะนำให้ตั้งเป็นวันที่เงินเดือนออก</p>
        <label for="mt-cycle2">รอบงบเริ่มวันที่</label>
        <select id="mt-cycle2" name="day">${Array.from({ length: 31 }, (_, i) => i + 1)
          .map((d) => `<option value="${d}" ${(st.data.settings.cycleStartDay || 1) === d ? 'selected' : ''}>วันที่ ${d}</option>`)
          .join('')}</select>
        <button class="mt-btn" type="submit">บันทึกรอบงบ</button></form>`;
    } else if (sh.kind === 'goal') {
      inner = `<form class="mt-form" data-form="goal">
        <label for="mt-goal-name">ชื่อเป้าหมาย</label><input id="mt-goal-name" name="name" required placeholder="เช่น เที่ยวญี่ปุ่น" maxlength="40">
        <label for="mt-goal-target">ยอดเป้าหมาย (บาท)</label><input id="mt-goal-target" name="target" type="number" step="any" inputmode="numeric" min="1" required placeholder="50000">
        <label for="mt-goal-emoji">ไอคอน</label><select id="mt-goal-emoji" name="emoji">${['🎯', '🗾', '✈️', '🏠', '🚗', '💍', '🛟', '📱', '🎓'].map((e) => `<option>${e}</option>`).join('')}</select>
        <button class="mt-btn" type="submit">สร้างเป้าหมาย</button></form>`;
    } else if (sh.kind === 'deposit') {
      inner = `<form class="mt-form" data-form="deposit"><input type="hidden" name="id" value="${sh.id}">
        <label for="mt-dep">จำนวนเงิน (ใส่ลบเพื่อถอน)</label><input id="mt-dep" name="amount" type="number" step="any" inputmode="decimal" required placeholder="1000">
        <button class="mt-btn" type="submit">หยอดกระปุก</button></form>`;
    } else if (sh.kind === 'rec') {
      inner = `<form class="mt-form" data-form="rec">
        <div class="mt-seg"><label><input type="radio" name="type" value="expense" checked> รายจ่าย</label><label><input type="radio" name="type" value="income"> รายรับ</label></div>
        <label for="mt-rec-note">รายการ</label><input id="mt-rec-note" name="note" required placeholder="เช่น ค่าเน็ต" maxlength="60">
        <div class="mt-row2"><div><label for="mt-rec-amount">จำนวนเงิน</label><input id="mt-rec-amount" name="amount" type="number" step="any" inputmode="decimal" min="1" required placeholder="599"></div>
        <div><label for="mt-rec-day">ทุกวันที่</label><input id="mt-rec-day" name="day" type="number" min="1" max="31" required value="1"></div></div>
        <label for="mt-rec-cat">หมวด</label><select id="mt-rec-cat" name="categoryId">${st.data.categories.filter((c) => !c.hidden).map((c) => `<option value="${c.id}">${c.emoji} ${esc(c.name)} (${c.type === 'income' ? 'รับ' : 'จ่าย'})</option>`).join('')}</select>
        <label for="mt-rec-wallet">บัญชี</label><select id="mt-rec-wallet" name="wallet">${walletOptions(st.data.settings.defaultWallet)}</select>
        <button class="mt-btn" type="submit">เพิ่มรายการประจำ</button></form>`;
    } else if (sh.kind === 'wipe') {
      const all = sh.mode === 'all';
      inner = `<form class="mt-form" data-form="wipe">
        <p class="mt-sub">${
          all
            ? 'จะลบทุกอย่างของบัญชีนี้: รายรับรายจ่าย เป้าหมาย รายการประจำ การตั้งค่า และรูปสลิปที่แนบไว้'
            : `จะลบรายรับรายจ่าย ${st.data.txs.length} รายการ เป้าหมาย และรายการประจำ แต่เก็บงบ รอบบัญชี และเวลาเตือนไว้`
        }</p>
        <label for="mt-wipe">พิมพ์คำว่า <b>ลบ</b> เพื่อยืนยัน</label>
        <input id="mt-wipe" name="confirm" autocomplete="off" placeholder="ลบ" required>
        <button class="mt-btn is-danger" type="submit">${all ? 'ลบบัญชีถาวร' : 'ล้างรายการทั้งหมด'}</button>
        <button class="mt-btn is-ghost" type="button" data-act="close">ยกเลิก</button></form>`;
    } else if (sh.kind === 'trip') {
      const t = sh.id ? tripById(sh.id) : null;
      inner = `<form class="mt-form" data-form="trip">
          <p class="mt-sub">รายจ่ายที่จดตั้งแต่วันเริ่ม จนกว่าจะกด "จบทริป" จะติดป้ายทริปนี้ให้เอง ยังอยู่หมวดเดิม (อาหาร น้ำมัน ที่พัก) แต่สรุปแยกเป็นค่าทริปได้</p>
          <div class="mt-row2"><div><label for="mt-tripemo">ไอคอน</label><input id="mt-tripemo" name="emoji" value="${esc(t?.emoji || '🧳')}" maxlength="4"></div>
          <div><label for="mt-tripname">ชื่อทริป</label><input id="mt-tripname" name="name" value="${esc(t?.name || '')}" placeholder="เช่น เชียงใหม่, งานแต่งเพื่อน" maxlength="30" required></div></div>
          <div class="mt-emo-pick">${['🧳', '✈️', '🏖️', '⛰️', '🏕️', '🚗', '🏯', '🎡', '💒', '🎓', '🏥', '🎉', '🍜', '🗼'].map((e) => `<button type="button" data-act="pickemo" data-v="${e}">${e}</button>`).join('')}</div>
          <div class="mt-row2"><div><label for="mt-tripstart">เริ่มวันที่</label><input id="mt-tripstart" name="start" type="date" value="${t?.start || todayStr()}"></div>
          <div><label for="mt-tripend">ถึงวันที่ (ว่าง = ยังเที่ยวอยู่)</label><input id="mt-tripend" name="end" type="date" value="${t?.end || ''}"></div></div>
          <label for="mt-tripbud">งบทริป (ไม่ใส่ก็ได้)</label>
          <div class="mt-amount is-sm"><span>฿</span><input id="mt-tripbud" name="budget" type="number" step="any" inputmode="decimal" min="0" value="${t?.budget || ''}" placeholder="0"></div>
          <button class="mt-btn" type="submit">${t ? 'บันทึก' : 'เริ่มทริป'}</button>
          ${t ? (sh.confirmDel ? `<button class="mt-btn is-danger" type="button" data-act="deltrip" data-id="${t.id}">ยืนยันลบทริป (รายการยังอยู่ แค่เอาป้ายทริปออก)</button>` : '<button class="mt-btn is-ghost is-danger-text" type="button" data-act="askdeltrip">ลบทริป</button>') : ''}
        </form>`;
    } else if (sh.kind === 'csv') {
      inner = `<p class="mt-sub">ในเดโมนี้ดาวน์โหลดไฟล์ไม่ได้ คัดลอกข้อความด้านล่างไปวางใน Excel หรือ Google Sheets แทนได้ (ตัวจริงบนเซิร์ฟเวอร์ดาวน์โหลดเป็นไฟล์ .csv)</p>
        <textarea id="mt-csv" class="mt-csv" readonly rows="10">${esc(sh.csv.replace(/^﻿/, ''))}</textarea>
        <button class="mt-btn" type="button" data-act="copycsv">คัดลอกทั้งหมด</button>`;
    }
    const titles = {
      acct: sh.kind === 'acct' ? acctById(sh.id)?.name || 'บัญชี' : '',
      newacct: 'เพิ่มบัญชี · บัตร · หนี้',
      xfer: 'โอนระหว่างบัญชี / จ่ายบัตร',
      csv: 'ส่งออกข้อมูล (CSV)',
      wipe: sh.mode === 'all' ? 'ลบบัญชีและข้อมูลทั้งหมด' : 'ล้างรายการทั้งหมด',
      tx: sh.tx ? 'แก้ไขรายการ' : 'จดรายการ',
      catbudget: sh.id ? `งบหมวด${cat(sh.id).name}` : '',
      total: 'งบรวมต่อเดือน',
      cycle: 'รอบงบ',
      goal: 'เป้าหมายใหม่',
      deposit: 'หยอดกระปุก',
      rec: 'รายการประจำใหม่',
      trip: sh.id ? 'แก้ไขทริป' : 'เริ่มทริปใหม่',
    };
    return `<div class="mt-scrim" data-act="close"></div>
      <div class="mt-sheet" role="dialog" aria-modal="true" aria-label="${esc(titles[sh.kind])}">
        <div class="mt-sheet-h"><h3>${esc(titles[sh.kind])}</h3><button class="mt-x" data-act="close" aria-label="ปิด">✕</button></div>${inner}</div>`;
  }

  function nav() {
    const on = st.tab === 'report' ? 'analysis' : ['budget', 'settings'].includes(st.tab) ? 'home' : st.tab;
    const itemFull = (tab, label, ic) => `<button class="${st.tab === tab ? 'is-on' : ''}" data-act="tab" data-tab="${tab}">${icon(ic)}<span>${label}</span></button>`;
    const item = (tab, label, ic = tab) => `<button class="${on === tab ? 'is-on' : ''}" data-act="tab" data-tab="${tab}" aria-label="${label}">${icon(ic)}<span>${label}</span></button>`;
    // จอเล็ก: แถบล่าง 5 ช่อง ปุ่มจดตรงกลาง · จอใหญ่ (CSS): แถบด้านซ้าย ปุ่มจดอยู่บนสุด และมีเมนู/งบเพิ่ม
    return `<nav class="mt-nav">
      <div class="mt-nav-brand">${opts.logoUrl ? `<img src="${esc(opts.logoUrl)}" alt="">` : ''}<b>หมุนตังค์</b></div>
      ${item('home', 'หน้าหลัก')}${item('list', 'รายการ')}<button class="mt-nav-add" data-act="add" aria-label="จดรายการ"><span>${icon('plus')}</span><em>จดรายการ</em></button>${item('analysis', 'วิเคราะห์')}${item('wallets', 'กระเป๋า')}
      <div class="mt-nav-more">${itemFull('budget', 'งบประมาณ', 'budget')}${itemFull('settings', 'เมนู · ตั้งค่า', 'settings')}</div>
    </nav>`;
  }

  let renderedSheet = null; // ชีตที่วาดไว้รอบก่อน (ใช้คงตำแหน่งเลื่อน)
  function render() {
    if (st.error && !st.data) {
      root.innerHTML = '<div class="mt-loading"><p></p></div>';
      root.querySelector('p').textContent = st.error;
      return;
    }
    if (!st.data) return;
    const searchFocused = document.activeElement?.id === 'mt-search';
    const scroller = root.querySelector('.mt-main');
    const scrollTop = scroller?.scrollTop || 0;
    // ชีตเดิม (แค่กดเลือกวัน/บัญชี/หมวด) → คงตำแหน่งเลื่อนไว้ ไม่เด้งกลับขึ้นบน
    const sheetEl = root.querySelector('.mt-sheet');
    const sheetScroll = sheetEl && st.sheet && st.sheet === renderedSheet ? sheetEl.scrollTop : null;
    if (st.ob) {
      root.innerHTML = `<main class="mt-main ob-main">${onboardHTML(st.ob, st.data, opts)}</main>${st.toast ? `<div class="mt-toast" role="status">${esc(st.toast)}</div>` : ''}`;
      root.dataset.tab = 'onboard';
      return;
    }
    const views = { home: homeView, analysis: analysisView, budget: budgetView, list: listView, settings: settingsView, wallets: walletsView, report: analysisView };
    root.innerHTML = `<main class="mt-main">${views[st.tab]()}</main>${nav()}${sheetView()}${st.toast ? `<div class="mt-toast" role="status">${esc(st.toast)}</div>` : ''}`;
    const main = root.querySelector('.mt-main');
    if (main && root.dataset.tab === st.tab) main.scrollTop = scrollTop;
    const newSheet = root.querySelector('.mt-sheet');
    if (newSheet && sheetScroll != null) {
      newSheet.style.animation = 'none'; // ไม่เล่นแอนิเมชันเปิดชีตซ้ำ
      const scrim = root.querySelector('.mt-scrim');
      if (scrim) scrim.style.animation = 'none';
      newSheet.scrollTop = sheetScroll;
      // เปิด dropdown → เลื่อนให้เห็นรายการทั้งหมด (เท่าที่จำเป็น)
      if (st.dd) root.querySelector('.mt-dd.is-open .mt-dd-list')?.scrollIntoView({ block: 'nearest' });
    }
    renderedSheet = st.sheet;
    root.dataset.tab = st.tab;
    root.dataset.an = st.tab === 'analysis' || st.tab === 'report' ? st.an : '';
    if (searchFocused) {
      const s = root.querySelector('#mt-search');
      s.focus();
      s.setSelectionRange(s.value.length, s.value.length);
    }
  }

  // ---------------- events ----------------
  async function onboardClick(a, b) {
    const ob = st.ob;
    const res = onboardAction(ob, a, b, st.data, root);
    if (res === 'close') st.ob = null;
    if (res === 'finish') {
      const mode = ob.mode;
      st.ob = null;
      st.tab = mode === 'cats' ? 'settings' : 'home';
      render();
      if (mode !== 'cats') toast('🌀 พร้อมใช้งาน ลองจดรายการแรกเลย');
      return;
    }
    render();
    if (res === 'focus') root.querySelector('.ob-add input[name=name]')?.focus();
    if (res === 'render' || res === 'save') root.querySelector('.mt-main')?.scrollTo(0, 0);
    if (res === 'save') {
      const started = Date.now();
      try {
        await backend.saveSettings(onboardPayload(ob));
        // ให้เห็นนายหัวหมุนหมุนแป๊บนึง
        await new Promise((r) => setTimeout(r, Math.max(0, 700 - (Date.now() - started))));
        ob.i++;
      } catch (e) {
        ob.i--;
        toast(`บันทึกไม่สำเร็จ: ${e.message}`);
      }
      await refresh();
    }
  }

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !root.contains(b)) return;
    const a = b.dataset.act;
    const sh = st.sheet;
    const keepForm = () => {
      // เก็บค่าที่พิมพ์ไว้ก่อน re-render ชีต
      const f = root.querySelector('form[data-form="tx"]');
      if (!f) return;
      const fd = new FormData(f);
      Object.assign(sh, { amount: fd.get('amount'), note: fd.get('note'), date: fd.get('date'), wallet: fd.get('wallet'), ...(fd.has('trip') ? { trip: fd.get('trip') } : {}), ...(fd.has('countIn') || f.querySelector('[name=countIn]') ? { countIn: fd.get('countIn') === 'on' } : {}) });
    };
    if (st.ob) return onboardClick(a, b);
    switch (a) {
      case 'obcats':
      case 'obfull':
        st.ob = newOnboard(st.data, a === 'obcats' ? 'cats' : 'full');
        render();
        root.querySelector('.mt-main')?.scrollTo(0, 0);
        break;
      case 'tab':
        st.tab = b.dataset.tab;
        st.sheet = null;
        render();
        root.querySelector('.mt-main')?.scrollTo(0, 0);
        break;
      case 'month':
        st.cycle = { ...shiftCycle(st.cycle, Number(b.dataset.d), st.cycle.startDay), startDay: st.cycle.startDay };
        render();
        break;
      case 'more':
        st.more = !st.more;
        render();
        break;
      case 'side':
        st.side = b.dataset.v;
        render();
        break;
      case 'filtercat':
        st.cat = b.dataset.id;
        st.tab = 'list';
        st.sheet = null;
        render();
        break;
      case 'type':
        st.type = b.dataset.v;
        render();
        break;
      case 'antab':
        st.an = b.dataset.v;
        render();
        break;
      case 'opentrip':
        st.tab = 'analysis';
        st.an = 'trip';
        st.trip = b.dataset.id || '';
        st.sheet = null;
        render();
        root.querySelector('.mt-main')?.scrollTo(0, 0);
        break;
      case 'tripfilter':
        st.tripF = b.dataset.id || '';
        if (st.tripF) {
          // ดูรายการของทริป: ล้างตัวกรองอื่นที่ค้างอยู่ (บัญชี หมวด ประเภท คำค้น) จะได้เห็นครบ
          // ยกเว้นกดจากแถว "จ่ายจากบัญชี" ที่ส่งบัญชีมาด้วย
          st.wallet = b.dataset.wallet || '';
          st.cat = '';
          st.type = 'all';
          st.q = '';
          st.tab = 'list';
          st.listMode = 'list';
        }
        render();
        break;
      case 'newtrip':
      case 'edittrip':
        st.sheet = { kind: 'trip', id: b.dataset.id || '' };
        render();
        break;
      case 'pickemo': {
        const i = root.querySelector('#mt-tripemo');
        if (i) i.value = b.dataset.v;
        break;
      }
      case 'askdeltrip':
        sh.confirmDel = true;
        render();
        break;
      case 'deltrip':
        st.trip = '';
        act(() => backend.deleteTrip(b.dataset.id), 'ลบทริปแล้ว รายการยังอยู่ครบ');
        break;
      case 'endtrip':
        act(() => backend.updateTrip(b.dataset.id, { end: 'today' }), '🏠 จบทริปแล้ว รายจ่ายต่อจากนี้เป็นประจำวัน');
        break;
      case 'rptab':
        st.rp.tab = b.dataset.v;
        render();
        break;
      case 'rpperiod':
        st.rp.period = b.dataset.v;
        st.rp.offset = 0;
        if (b.closest('.mt-quick')) {
          st.rp.tab = 'overview';
          root.querySelector('.mt-main')?.scrollTo(0, 0);
        }
        render();
        break;
      case 'rpnav':
        st.rp.offset = Math.min(0, st.rp.offset + Number(b.dataset.d));
        render();
        break;
      case 'rpshow':
        st.rp.show[b.dataset.v] = !st.rp.show[b.dataset.v];
        render();
        break;
      case 'rpchart':
        st.rp.chart = b.dataset.v;
        render();
        break;
      case 'opencal':
        st.tab = 'list';
        st.listMode = 'cal';
        render();
        root.querySelector('.mt-main')?.scrollTo(0, 0);
        break;
      case 'listmode':
        st.listMode = b.dataset.v;
        render();
        break;
      case 'day':
        st.day = st.day === b.dataset.v ? '' : b.dataset.v;
        render();
        break;
      case 'acct':
        st.sheet = { kind: 'acct', id: b.dataset.id };
        render();
        break;
      case 'newacct':
        st.sheet = { kind: 'newacct', type: b.dataset.type === 'cash' || !b.dataset.type ? b.dataset.type || 'bank' : b.dataset.type, ...(b.dataset.type === 'invest' ? { name: 'ทอง' } : {}) };
        render();
        break;
      case 'acctprov': {
        const f = root.querySelector('form[data-form="acct"]');
        if (f) {
          const fd = new FormData(f);
          for (const k of ['value', 'weight', 'name', 'balance', 'limit', 'cycleBudget', 'statementDay', 'dueDay', 'monthlyPayment', 'rate', 'principal', 'installments', 'billInstallment', 'viaCard', 'goal', 'purpose', 'goalDate']) if (fd.has(k)) sh[k] = fd.get(k);
          if (f.querySelector('[name=isSavings]')) sh.isSavings = fd.get('isSavings') === 'on';
          // ชื่อยังว่าง → ใช้ชื่อธนาคารที่เลือก
          const p = st.data.providers.find((x) => x.id === b.dataset.v);
          if (p && !String(sh.name || '').trim()) sh.name = p.short;
        }
        sh.provider = b.dataset.v;
        render();
        break;
      }
      case 'acctasset': {
        const f = root.querySelector('form[data-form="acct"]');
        if (f) {
          const fd = new FormData(f);
          for (const k of ['name', 'balance', 'value', 'weight']) if (fd.has(k)) sh[k] = fd.get(k);
        }
        const prev = ASSET_NAMES[sh.asset ?? acctById(sh.id)?.asset ?? 'gold'];
        sh.asset = b.dataset.v;
        if (!sh.name || sh.name === prev) sh.name = ASSET_NAMES[sh.asset];
        render();
        break;
      }
      case 'accttype': {
        const f = root.querySelector('form[data-form="acct"]');
        if (f) {
          const fd = new FormData(f);
          Object.assign(sh, { name: fd.get('name'), balance: fd.get('balance') });
        }
        // ชื่อที่เติมให้อัตโนมัติจากธนาคารเดิม ล้างทิ้งเมื่อเปลี่ยนประเภท
        const autoName = st.data.providers.find((x) => x.id === (sh.provider ?? ''))?.short;
        if (autoName && sh.name === autoName) sh.name = '';
        sh.type = b.dataset.v;
        sh.provider = '';
        if (sh.type === 'invest' && !sh.name) sh.name = ASSET_NAMES[sh.asset || 'gold'];
        render();
        break;
      }
      case 'newinst':
        st.sheet = { kind: 'newacct', type: 'loan', viaCard: b.dataset.id };
        render();
        break;
      case 'askdelacct':
        sh.confirmDel = true;
        render();
        break;
      case 'delacct':
        act(() => backend.deleteAccountItem(b.dataset.id, !!b.dataset.purge), b.dataset.purge ? 'ลบบัญชีและรายการทั้งหมดแล้ว ยอดบัญชีอื่นคืนค่าแล้ว' : 'ซ่อนบัญชีแล้ว');
        break;
      case 'xfer': {
        const a = b.dataset.id ? acctById(b.dataset.id) : null;
        st.sheet = { kind: 'xfer', ...(a ? (isLiab(a) || (a.type === 'invest' && b.dataset.v !== 'sell') ? { to: a.id, amount: a.type === 'loan' && a.monthlyPayment ? a.monthlyPayment : undefined } : { from: a.id }) : {}) };
        render();
        break;
      }
      case 'savepay':
      case 'savedeposit': {
        // คืนเงินออม / ฝากเพิ่ม = โอนเข้าบัญชีเงินออม (จากบัญชีหลัก)
        const to = b.dataset.id;
        const from = activeAccts().find((x) => x.id === st.data.settings.defaultWallet && ['bank', 'ewallet'].includes(x.type) && x.id !== to)?.id || activeAccts().find((x) => x.type === 'bank' && x.id !== to && !x.isSavings)?.id;
        st.sheet = { kind: 'xfer', to, from, amount: b.dataset.v || undefined, note: a === 'savepay' ? 'คืนเงินออม' : 'ฝากเงินออม' };
        render();
        break;
      }
      case 'saverepay':
        act(() => backend.updateTransfer(b.dataset.id, { noRepay: !!b.dataset.v }), b.dataset.v ? 'บันทึกว่าเบิกไปใช้ ไม่ต้องคืนแล้ว' : 'นับเป็นยืมไปหมุน ต้องคืนแล้ว');
        break;
      case 'countall':
        act(() => backend.countAll(b.dataset.id), 'นับรายการที่ค้างเข้ายอดแล้ว');
        break;
      case 'delxfer':
        act(() => backend.deleteTransfer(b.dataset.id), 'ลบรายการโอนแล้ว');
        break;
      case 'xfercount':
      case 'xferuncount':
        act(() => backend.updateTransfer(b.dataset.id, { countIn: a === 'xfercount', countOut: a !== 'xfercount' }), a === 'xfercount' ? 'นับรวมในยอดแล้ว ยอดทั้งสองบัญชีอัปเดตแล้ว' : 'ไม่นับรายการนี้ในยอดแล้ว');
        break;
      case 'acctlist':
        st.wallet = b.dataset.id || '';
        st.tab = 'list';
        st.sheet = null;
        render();
        root.querySelector('.mt-main')?.scrollTo(0, 0);
        break;
      case 'add':
        st.sheet = { kind: 'tx', ...(b.dataset.date ? { date: b.dataset.date } : {}), ...(b.dataset.trip ? { trip: b.dataset.trip } : {}) };
        render();
        root.querySelector('#mt-amount')?.focus();
        break;
      case 'edit':
        st.sheet = { kind: 'tx', tx: st.data.txs.find((t) => t.id === b.dataset.id) };
        render();
        break;
      case 'editcat':
        st.sheet = { kind: 'catbudget', id: b.dataset.id };
        render();
        break;
      case 'edittotal':
        st.sheet = { kind: 'total' };
        render();
        break;
      case 'editcycle':
        st.sheet = { kind: 'cycle' };
        render();
        break;
      case 'preset':
        root.querySelector('#mt-total').value = b.dataset.v;
        break;
      case 'sheettype': {
        keepForm();
        // จดใหม่: ถ้ายังไม่ได้เลือกบัญชีเอง ให้รายรับเข้าธนาคาร รายจ่ายออกจากบัญชีจ่ายประจำ
        const def = (v) => (v === 'income' ? st.data.incomeWallet || st.data.settings.defaultWallet : st.data.settings.defaultWallet);
        if (!sh.tx && sh.wallet === def(sh.type || 'expense')) sh.wallet = def(b.dataset.v);
        sh.type = b.dataset.v;
        sh.cat = null;
        render();
        break;
      }
      case 'expand':
        backend.openExternal?.();
        break;
      case 'ddtoggle': {
        // เก็บค่าที่พิมพ์ไว้ก่อนวาดใหม่
        const xf = root.querySelector('form[data-form="xfer"]');
        if (xf && sh?.kind === 'xfer') {
          const fd = Object.fromEntries(new FormData(xf));
          Object.assign(sh, { from: fd.from, to: fd.to, amount: fd.amount, date: fd.date, note: fd.note });
        } else keepForm();
        st.dd = st.dd === b.dataset.dd ? '' : b.dataset.dd;
        render();
        break;
      }
      case 'pickacct':
      case 'pickdate': {
        st.dd = '';
        const field = a === 'pickdate' ? 'date' : b.dataset.field;
        if (b.dataset.form === 'xfer') {
          const f = root.querySelector('form[data-form="xfer"]');
          const fd = Object.fromEntries(new FormData(f));
          Object.assign(sh, { from: fd.from, to: fd.to, amount: fd.amount, date: fd.date, note: fd.note });
          if (field === 'to') sh.amount = undefined; // ยอดแนะนำตามบัญชีปลายทางใหม่
          sh[field] = b.dataset.v;
          if (field === 'from' && sh.to === sh.from) sh.to = undefined;
        } else {
          keepForm();
          sh[field] = b.dataset.v;
        }
        render();
        break;
      }
      case 'picktrip':
        st.dd = '';
        keepForm();
        sh.trip = b.dataset.v;
        render();
        break;
      case 'sheetcat':
        keepForm();
        sh.cat = b.dataset.v;
        sh.catPicked = true; // เลือกเองแล้ว ไม่ต้องเดาหมวดจากชื่อรายการอีก
        render();
        break;
      case 'askdel':
        keepForm();
        sh.confirmDel = true;
        render();
        break;
      case 'deltx':
        act(() => backend.deleteTx(b.dataset.id), 'ลบรายการแล้ว');
        break;
      case 'toinvest':
        act(() => backend.txToInvest(b.dataset.id, b.dataset.v), '🪙 เปลี่ยนเป็นการลงทุนแล้ว ไม่นับเป็นรายจ่าย');
        break;
      case 'close':
        st.sheet = null;
        st.dd = '';
        render();
        break;
      case 'newgoal':
        st.sheet = { kind: 'goal' };
        render();
        break;
      case 'newrec':
        st.sheet = { kind: 'rec' };
        render();
        break;
      case 'deposit':
        act(() => backend.deposit(b.dataset.id, Number(b.dataset.v)), `🐷 หยอดกระปุก ${money(Number(b.dataset.v))} แล้ว`).then((ok) => ok && coinBurst());
        break;
      case 'depositcustom':
        st.sheet = { kind: 'deposit', id: b.dataset.id };
        render();
        break;
      case 'delgoal':
        if (b.dataset.confirm) act(() => backend.deleteGoal(b.dataset.id), 'ลบเป้าหมายแล้ว');
        else {
          b.dataset.confirm = '1';
          b.textContent = 'ยืนยันลบ?';
          b.classList.add('is-danger');
        }
        break;
      case 'delrec':
        act(() => backend.deleteRecurring(b.dataset.id), 'ลบรายการประจำแล้ว');
        break;
      case 'export': {
        if (backend.exportCSV) {
          st.sheet = { kind: 'csv', csv: await backend.exportCSV() };
          render();
          break;
        }
        const url = await backend.exportUrl();
        const link = document.createElement('a');
        link.href = url;
        link.download = `muntang-${todayStr()}.csv`;
        link.target = '_blank';
        link.rel = 'noopener';
        document.body.append(link);
        link.click();
        link.remove();
        toast('เริ่มดาวน์โหลดไฟล์แล้ว');
        break;
      }
      case 'wipe':
        st.sheet = { kind: 'wipe', mode: b.dataset.v };
        render();
        break;
      case 'copycsv': {
        const ta = root.querySelector('#mt-csv');
        try {
          await navigator.clipboard.writeText(ta.value);
          toast('คัดลอกแล้ว');
        } catch {
          ta.select();
          toast('เลือกข้อความแล้ว กดคัดลอกได้เลย');
        }
        break;
      }
      case 'reset':
        if (b.dataset.confirm) act(() => backend.reset(), 'รีเซ็ตข้อมูลเดโมแล้ว');
        else {
          b.dataset.confirm = '1';
          b.textContent = 'แตะอีกครั้งเพื่อยืนยันรีเซ็ต';
        }
        break;
    }
  });

  root.addEventListener('input', (e) => {
    if (e.target.id === 'mt-search') {
      st.q = e.target.value;
      render();
    }
    // พิมพ์ชื่อรายการ → เดาหมวดให้เหมือนในแชท (จนกว่าจะกดเลือกหมวดเอง) ไม่วาดใหม่ทั้งชีต ช่องพิมพ์จะได้ไม่หลุดโฟกัส
    if (e.target.id === 'mt-note' && st.sheet?.kind === 'tx' && !st.sheet.catPicked) {
      const f = e.target.form;
      const type = f.querySelector('[name=type]').value;
      const cats = st.data.categories;
      const g = guessCategory(e.target.value, {}, { settings: { customCats: cats.filter((c) => c.custom), hiddenCats: cats.filter((c) => c.hidden).map((c) => c.id) } });
      if (!g || g.type !== type || !f.querySelector(`[data-act=sheetcat][data-v="${g.id}"]`)) return;
      st.sheet.cat = g.id;
      f.querySelector('[name=categoryId]').value = g.id;
      for (const btn of f.querySelectorAll('[data-act=sheetcat]')) btn.classList.toggle('is-on', btn.dataset.v === g.id);
    }
  });

  root.addEventListener('change', (e) => {
    if (st.ob && e.target.dataset.change === 'obcycle') {
      st.ob.cycle = Number(e.target.value);
      render();
      return;
    }
    if (st.ob && e.target.dataset.change === 'obbudget') {
      // ไม่วาดใหม่ตอนพิมพ์ (ช่องกำลังโฟกัสอยู่) แค่จำค่าไว้
      st.ob.budget = Math.max(0, Math.round(Number(e.target.value) * 100) / 100 || 0);
      return;
    }
    // เปลี่ยนวันที่/บัญชีในฟอร์มจด → วาดใหม่ เพื่อโชว์ตัวเลือก "นับรวมในยอด" ของรายการย้อนหลัง
    if (st.sheet?.kind === 'tx' && ['date', 'wallet'].includes(e.target.name)) {
      const fd = new FormData(e.target.form);
      Object.assign(st.sheet, { amount: fd.get('amount'), note: fd.get('note'), date: fd.get('date'), wallet: fd.get('wallet') });
      render();
      return;
    }
    if (e.target.dataset.change === 'xfer' && st.sheet?.kind === 'xfer') {
      const fd = Object.fromEntries(new FormData(e.target.form));
      const box = e.target.form.querySelector('[name=countIn]');
      Object.assign(st.sheet, { from: fd.from, to: fd.to, amount: e.target.name === 'to' ? undefined : fd.amount, date: fd.date, note: fd.note, countIn: box ? box.checked : undefined });
      render();
      return;
    }
    if (e.target.dataset.change === 'mode') act(() => backend.saveSettings({ budgetMode: e.target.value }), e.target.value === 'category' ? 'ใช้งบแยกหมวดแล้ว' : 'ใช้งบรวมทั้งเดือนแล้ว');
  });

  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const fd = Object.fromEntries(new FormData(f));
    switch (f.dataset.form) {
      case 'obcat':
        onboardAddCat(st.ob, fd);
        render();
        break;
      case 'tx': {
        // มีช่องติ๊ก "นับรวมในยอด" (จดย้อนหลัง) → ส่งค่าที่เลือก ไม่มีก็ไม่ต้องแตะ
        const hasCount = !!f.querySelector('[name=countIn]');
        const body = { ...fd, amount: Number(fd.amount), ...(hasCount ? { countIn: fd.countIn === 'on', countOut: fd.countIn !== 'on' } : {}) };
        if (st.sheet.tx) act(() => backend.updateTx(st.sheet.tx.id, body), 'บันทึกการแก้ไขแล้ว');
        else act(() => backend.addTx(body), `🪙 จดแล้ว ${money(body.amount)}`).then((ok) => ok && coinBurst());
        break;
      }
      case 'catbudget': {
        const catBudgets = { ...(st.data.settings.catBudgets || {}) };
        if (Number(fd.limit) > 0) catBudgets[fd.id] = Number(fd.limit);
        else delete catBudgets[fd.id];
        act(() => backend.saveSettings({ catBudgets }), 'บันทึกงบหมวดแล้ว');
        break;
      }
      case 'total':
        act(() => backend.saveSettings({ monthlyBudget: Number(fd.total) || 0 }), 'บันทึกงบรวมแล้ว');
        break;
      case 'wipe':
        if (fd.confirm.trim() !== 'ลบ') {
          toast('พิมพ์คำว่า "ลบ" ให้ตรงก่อนนะ');
          break;
        }
        if (st.sheet.mode === 'all') {
          backend
            .deleteAccount()
            .then(() => {
              if (backend.reset) return act(() => Promise.resolve(), 'ลบบัญชีแล้ว (เดโมเริ่มข้อมูลตัวอย่างใหม่)');
              st.data = null;
              root.innerHTML = `<div class="mt-loading">${opts.logoUrl ? `<img src="${esc(opts.logoUrl)}" alt="">` : ''}<p>ลบบัญชีและข้อมูลทั้งหมดแล้ว<br>ขอบคุณที่ใช้หมุนตังค์ 🙏</p></div>`;
            })
            .catch((e) => toast(`ลบไม่สำเร็จ: ${e.message}`));
        } else act(() => backend.clearData(), '🧹 ล้างรายการทั้งหมดแล้ว');
        break;
      case 'cycle':
        act(() => backend.saveSettings({ cycleStartDay: Number(fd.day) }), 'บันทึกรอบงบแล้ว');
        break;
      case 'settings':
        act(
          () =>
            backend.saveSettings({
              name: fd.name,
              reminder: fd.reminder || null,
              defaultWallet: fd.defaultWallet,
              cycleStartDay: Number(fd.cycleStartDay),
              monthlyReport: fd.monthlyReport === 'on',
            }),
          'บันทึกการตั้งค่าแล้ว'
        );
        break;
      case 'acct': {
        const body = { type: fd.type, name: fd.name, provider: fd.provider ?? '' };
        if (fd.balance !== '') body.balance = Number(fd.balance);
        if (f.querySelector('[name=isSavings]')) Object.assign(body, { isSavings: fd.isSavings === 'on', goal: Number(fd.goal) || 0, purpose: fd.purpose || '', goalDate: fd.goalDate || '' });
        if (fd.type === 'invest') Object.assign(body, { asset: fd.asset || 'gold', value: fd.value ?? '', weight: fd.weight ?? '' });
        if (fd.type === 'card') Object.assign(body, { limit: Number(fd.limit) || 0, dueDay: fd.dueDay ? Number(fd.dueDay) : null, statementDay: fd.statementDay ? Number(fd.statementDay) : null, cycleBudget: Number(fd.cycleBudget) || 0 });
        if (fd.type === 'loan') {
          Object.assign(body, { monthlyPayment: Number(fd.monthlyPayment) || 0, rate: Number(fd.rate) || 0, principal: Number(fd.principal) || 0, dueDay: fd.dueDay ? Number(fd.dueDay) : null, viaCard: fd.viaCard || null, installments: Number(fd.installments) || 0 });
          // งวดบนบิล 12/36 ที่ยังไม่จ่าย = จ่ายไปแล้ว 11 งวด
          if (Number(fd.installments) > 0 && fd.billInstallment !== '') body.paidInstallments = Math.max(0, Number(fd.billInstallment) - (fd.billPaid ? 0 : 1));
        }
        if (st.sheet.kind === 'acct') act(() => backend.updateAccount(st.sheet.id, body), 'บันทึกบัญชีแล้ว');
        else act(() => backend.addAccount(body), `เพิ่ม${fd.name ? ` ${fd.name}` : 'บัญชี'}แล้ว`);
        break;
      }
      case 'xfer':
        act(() => backend.addTransfer({ ...fd, amount: Number(fd.amount), ...(f.querySelector('[name=borrow]') ? { noRepay: fd.borrow !== 'on' } : {}), ...(f.querySelector('[name=countIn]') ? { countIn: fd.countIn === 'on', countOut: fd.countIn !== 'on' } : {}) }), fd.to && acctById(fd.to)?.type === 'card' ? '💳 บันทึกการจ่ายบัตรแล้ว' : '⇄ บันทึกการโอนแล้ว');
        break;
      case 'trip': {
        const body = { name: fd.name, emoji: fd.emoji, start: fd.start, end: fd.end || null, budget: Number(fd.budget) || 0 };
        if (st.sheet.id) act(() => backend.updateTrip(st.sheet.id, body), 'บันทึกทริปแล้ว');
        else
          act(async () => {
            const r = await backend.addTrip(body);
            st.an = 'trip';
            st.trip = r.trip?.id || '';
          }, `🧳 เริ่มทริป ${fd.name} แล้ว รายจ่ายจากนี้เข้าค่าทริปให้เอง`);
        break;
      }
      case 'goal':
        act(() => backend.addGoal({ name: fd.name, target: Number(fd.target), emoji: fd.emoji }), 'สร้างเป้าหมายแล้ว');
        break;
      case 'deposit':
        act(() => backend.deposit(fd.id, Number(fd.amount)), 'อัปเดตกระปุกแล้ว');
        break;
      case 'rec':
        act(() => backend.addRecurring({ ...fd, amount: Number(fd.amount), day: Number(fd.day) }), 'เพิ่มรายการประจำแล้ว');
        break;
    }
  });

  // tooltip กราฟ
  root.addEventListener('pointerover', (e) => {
    const g = e.target.closest?.('.mt-bar');
    const tip = root.querySelector('.mt-tip');
    if (!tip) return;
    if (!g) {
      tip.hidden = true;
      return;
    }
    tip.textContent = g.dataset.tip;
    tip.hidden = false;
    const chart = tip.parentElement.getBoundingClientRect();
    const r = g.getBoundingClientRect();
    tip.style.left = `${Math.min(chart.width - 90, Math.max(90, r.left - chart.left + r.width / 2))}px`;
  });
  root.addEventListener('pointerleave', () => {
    const tip = root.querySelector('.mt-tip');
    if (tip) tip.hidden = true;
  });

  return {
    refresh,
    show(view, editId) {
      // view อาจมีพารามิเตอร์ต่อท้าย เช่น "wallets&acct=<id>" (ลิงก์จากการ์ดบัญชีในแชท)
      const [tab, ...rest] = String(view || '').split('&');
      const q = new URLSearchParams(rest.join('&'));
      const acct = q.get('acct');
      if (q.get('trip')) {
        st.an = 'trip';
        st.trip = q.get('trip');
      }
      if (tab === 'onboard' && st.data) st.ob = newOnboard(st.data);
      if (TABS.includes(tab)) st.tab = tab;
      if (acct && st.data && acctById(acct)) st.sheet = { kind: 'acct', id: acct };
      if (editId) {
        const tx = st.data?.txs.find((t) => t.id === editId);
        if (tx) st.sheet = { kind: 'tx', tx };
      }
      render();
    },
  };
}

/** วงแหวนกระปุกออมสิน */
function ring(p, emoji) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.min(1, Math.max(0, p)));
  return `<div class="mt-ring" aria-hidden="true"><svg viewBox="0 0 62 62">
    <circle cx="31" cy="31" r="${r}" fill="none" stroke="var(--track)" stroke-width="5"></circle>
    <circle cx="31" cy="31" r="${r}" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}"></circle>
  </svg><span>${esc(emoji)}</span></div>`;
}

function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
function short(v) {
  return v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : String(Math.round(v));
}
// แท่งกราฟมุมบนโค้ง 4px ฐานตรง
function roundTop(x, y, w, h) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
