// UI toolkit: escaping templates, formatting, icons, sheets, toasts, forms, charts.
import { ENTITIES, fieldLabel, optionLabel, validateRecord } from '../shared/schema.js';
import { applyRules, todayIST, daysBetween } from '../shared/logic.js';

// ---------- safe templating ----------
export class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = s => new Raw(s);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toStr = v => v == null || v === false ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(toStr).join('') : esc(String(v));
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s; if (i < vals.length) out += toStr(vals[i]); });
  return new Raw(out);
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- formatting (INR, Indian grouping, DD MMM YYYY, Asia/Kolkata) ----------
const inr0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const n1 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
export const inr = v => { const n = Number(v) || 0; return (Math.round(n * 100) % 100 === 0 ? inr0 : inr2).format(n); };
export const inrExact = v => inr2.format(Number(v) || 0);
export const num = v => n0.format(Number(v) || 0);
export const num1 = v => n1.format(Number(v) || 0);
export function inrShort(v) {
  const n = Number(v) || 0, a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1e7) return `${s}₹${n1.format(a / 1e7)}Cr`;
  if (a >= 1e5) return `${s}₹${n1.format(a / 1e5)}L`;
  if (a >= 1e3) return `${s}₹${n1.format(a / 1e3)}k`;
  return `${s}₹${n0.format(a)}`;
}
export const pct = v => `${n0.format(Number(v) || 0)}%`;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const fdate = s => s ? `${s.slice(8, 10)} ${MON[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}` : '—';
export const fdateShort = s => s ? `${s.slice(8, 10)} ${MON[+s.slice(5, 7) - 1]}` : '—';
export const fmonth = k => k ? `${MON[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}` : '';
export const fdow = s => DOW[new Date(s + 'T00:00:00Z').getUTCDay()];
export function ftime(t) { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; }
export function fdatetime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const day = todayIST(d);
  const t = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${fdate(day)}, ${ftime(t)}`;
}
export function rel(s, today = todayIST()) {
  if (!s) return '';
  const n = daysBetween(today, s);
  if (n === 0) return 'today'; if (n === 1) return 'tomorrow'; if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}
export const initials = name => String(name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
export const plural = (n, w, p = w + 's') => `${num(n)} ${n === 1 ? w : p}`;

// ---------- icons (simple stroke set) ----------
const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  users: 'M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35M15 4.15a3.5 3.5 0 0 1 0 6.7',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  cal: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 2v4M16 2v4',
  funnel: 'M3 4h18l-7 8.5V19l-4 2v-8.5z',
  receipt: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6M9 16h3',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2M16 14.5h.01',
  check: 'M4 12.5 9 17.5 20 6.5', checks: 'M9 11l3 3 8-8M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9',
  tool: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 12h.01',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M20 20l-4-4',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
  plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6 6 18', menu: 'M4 7h16M4 12h16M4 17h16',
  chevR: 'M9 6l6 6-6 6', chevL: 'M15 6l-6 6 6 6', chevD: 'M6 9l6 6 6-6',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4', trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6', eyeoff: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.5 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.8 9.8 0 0 0 4.4-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  drag: 'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01', resize: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6', wa: 'M3 21l1.6-4.8A8.5 8.5 0 1 1 7.8 19.4zM9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2z',
  download: 'M12 4v12M7 11l5 5 5-5M5 20h14', upload: 'M12 20V8M7 13l5-5 5 5M5 4h14',
  printer: 'M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z',
  door: 'M5 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18M14 12h.01', logout: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H4',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8', finger: 'M12 11v3a8 8 0 0 1-1.5 4.7M8 21a12 12 0 0 0 2-7v-3a2 2 0 1 1 4 0v1M5 18a15 15 0 0 0 1-5v-2a6 6 0 0 1 12 0v2c0 1.6-.1 3.2-.4 4.7M18.5 21a20 20 0 0 0 .5-3',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 3', file: 'M14 3H6v18h12V7zM14 3v4h4', alert: 'M12 9v4M12 17h.01M10.3 3.9 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0',
  arrowR: 'M5 12h14M13 6l6 6-6 6', refresh: 'M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4', walk: 'M13 4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M9 21l2-7 3 3v5M7 11l3-4 4 1 2 4h3M10 7l-1 5',
};
export const icon = (name, cls = '') => raw(`<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[name] || P.spark}"/></svg>`);

// ---------- status pills ----------
const PILL = {
  filled: ['active', 'paid', 'done', 'won', 'confirmed', 'resolved', 'held', 'occupied', 'present', 'ok'],
  outlined: ['sent', 'todo', 'open', 'new', 'tour_booked', 'toured', 'proposal', 'pending', 'upcoming', 'refunded', 'high'],
  dashed: ['draft', 'free', 'low', 'medium'],
  striped: ['paused', 'reserved', 'cancelled', 'adjusted'],
  half: ['part-paid', 'in_progress'],
  danger: ['overdue', 'urgent'],
  quiet: ['ended', 'lost', 'void'],
};
const PILL_OF = Object.fromEntries(Object.entries(PILL).flatMap(([k, arr]) => arr.map(v => [v, k])));
const PILL_TEXT = { tour_booked: 'Tour booked', proposal: 'Proposal sent', in_progress: 'In progress', todo: 'To do', new: 'New enquiry', 'part-paid': 'Part-paid' };
export const pill = (status, text) => html`<span class="pill ${PILL_OF[status] || 'outlined'}">${text || PILL_TEXT[status] || optionLabel(null, status)}</span>`;

// ---------- toast with undo ----------
let toastsEl;
export function toast(msg, { undo, error = false, ms } = {}) {
  toastsEl ||= Object.assign(document.body.appendChild(document.createElement('div')), { className: 'toasts' });
  const el = document.createElement('div');
  el.className = 'toast' + (error ? ' err' : '');
  el.setAttribute('role', 'status');
  el.innerHTML = html`<span class="msg">${msg}</span>${undo ? html`<button type="button">Undo</button>` : ''}`.s;
  toastsEl.appendChild(el);
  const kill = () => { el.style.transition = 'opacity .2s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 220); };
  const timer = setTimeout(kill, ms || (undo ? 7000 : error ? 6000 : 3200));
  if (undo) el.querySelector('button').onclick = () => { clearTimeout(timer); kill(); undo(); };
  return kill;
}

// ---------- sheets / dialogs ----------
const openSheets = [];
export function sheet({ title, body, footer, wide = false, onClose }) {
  const ov = document.createElement('div'); ov.className = 'overlay';
  const el = document.createElement('div'); el.className = 'sheet' + (wide ? ' wide' : '');
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  el.innerHTML = html`<div class="grab"></div><header><h2>${title}</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></header><div class="body">${body}</div>${footer ? html`<footer>${footer}</footer>` : ''}`.s;
  document.body.append(ov, el);
  document.body.style.overflow = 'hidden';
  const api = {
    el, body: el.querySelector('.body'),
    close() {
      ov.remove(); el.remove(); openSheets.splice(openSheets.indexOf(api), 1);
      if (!openSheets.length) document.body.style.overflow = '';
      onClose?.();
    },
    setBody(b) { api.body.innerHTML = toStr(b); },
  };
  openSheets.push(api);
  ov.onclick = api.close;
  el.querySelector('[data-close]').onclick = api.close;
  // swipe down to close on phones
  let y0 = null;
  el.querySelector('.grab').addEventListener('pointerdown', e => { y0 = e.clientY; });
  el.addEventListener('pointerup', e => { if (y0 != null && e.clientY - y0 > 80) api.close(); y0 = null; });
  setTimeout(() => el.querySelector('input:not([type=hidden]):not([type=checkbox]), select, textarea')?.focus({ preventScroll: true }), 60);
  return api;
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && openSheets.length) openSheets.at(-1).close(); });
export const closeAllSheets = () => [...openSheets].forEach(s => s.close());

export function confirmSheet(title, text, okLabel = 'Confirm', danger = false) {
  return new Promise(resolve => {
    let done = false;
    const s = sheet({
      title, body: html`<p class="sec">${text}</p>`,
      footer: html`<button class="btn" data-no>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${okLabel}</button>`,
      onClose: () => { if (!done) resolve(false); },
    });
    s.el.querySelector('[data-no]').onclick = () => s.close();
    s.el.querySelector('[data-yes]').onclick = () => { done = true; s.close(); resolve(true); };
  });
}
export function promptSheet(title, { label, type = 'text', value = '', inputmode, okLabel = 'Save', hint } = {}) {
  return new Promise(resolve => {
    let done = false;
    const s = sheet({
      title, body: html`<div class="field"><label>${label}</label><input class="input" type="${type}" ${inputmode ? raw(`inputmode="${inputmode}"`) : ''} value="${value}" autocomplete="off">${hint ? html`<div class="tiny muted">${hint}</div>` : ''}</div>`,
      footer: html`<button class="btn" data-no>Cancel</button><button class="btn primary" data-yes>${okLabel}</button>`,
      onClose: () => { if (!done) resolve(null); },
    });
    const inp = s.el.querySelector('input');
    const ok = () => { done = true; const v = inp.value; s.close(); resolve(v); };
    s.el.querySelector('[data-no]').onclick = () => s.close();
    s.el.querySelector('[data-yes]').onclick = ok;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
  });
}

// ---------- schema-driven form ----------
// opts: { store, fields: [names] | null, values, title, onSaved(rec), extraBody(Raw), customFields: {name: {render(value) → Raw, read(el) → value}} }
export function inputFor(name, def, value, store) {
  const id = `f_${name}`;
  const v = value ?? '';
  const common = `id="${id}" name="${name}"`;
  switch (def.type) {
    case 'textarea': return html`<textarea class="input" ${raw(common)} maxlength="${def.max || 4000}">${v}</textarea>`;
    case 'enum': return html`<select class="input" ${raw(common)}>${def.required ? '' : html`<option value="">—</option>`}${def.options.map(o => html`<option value="${o}" ${o === v ? raw('selected') : ''}>${optionLabel(def, o)}</option>`)}</select>`;
    case 'ref': {
      const opts = store.options(def.ref);
      return html`<select class="input" ${raw(common)}><option value="">—</option>${opts.map(o => html`<option value="${o.id}" ${o.id === v ? raw('selected') : ''}>${o.label}</option>`)}</select>`;
    }
    case 'bool': return html`<label class="check"><input type="checkbox" ${raw(common)} ${v ? raw('checked') : ''}><span>${fieldLabel(name, def)}</span></label>`;
    case 'date': return html`<input class="input" type="date" ${raw(common)} value="${v}">`;
    case 'time': return html`<input class="input" type="time" ${raw(common)} value="${v}" step="900">`;
    case 'int': return html`<input class="input" type="number" inputmode="numeric" step="1" ${raw(common)} value="${v}">`;
    case 'number': return html`<input class="input" type="number" inputmode="decimal" step="any" ${raw(common)} value="${v}">`;
    case 'money': return html`<input class="input num" type="text" inputmode="decimal" ${raw(common)} value="${v === '' ? '' : v}" placeholder="0">`;
    case 'email': return html`<input class="input" type="email" autocomplete="off" ${raw(common)} value="${v}">`;
    case 'phone': return html`<input class="input" type="tel" ${raw(common)} value="${v}">`;
    default: return html`<input class="input" type="text" ${raw(common)} value="${v}" maxlength="${def.max || 200}" ${def.type === 'gstin' ? raw('style="text-transform:uppercase"') : ''}>`;
  }
}
export function readField(el, def) {
  if (!el) return undefined;
  if (def.type === 'bool') return el.checked;
  const v = el.value;
  if (v === '') return null;
  if (['int', 'number'].includes(def.type)) return Number(v);
  if (def.type === 'money') return Number(String(v).replace(/[,₹\s]/g, ''));
  return v;
}

export function formSheet(entity, opts) {
  const { store } = opts;
  const spec = ENTITIES[entity];
  const rec = opts.record || null;
  // Defaults (opts.values) apply only to new records; for edits only explicit opts.edits override stored values.
  const values = rec ? { ...rec, ...(opts.edits || {}) } : { ...(opts.values || {}) };
  const fields = (opts.fields || Object.keys(spec.fields)).filter(f => spec.fields[f] && !spec.fields[f].computed && !spec.fields[f].hidden);
  const custom = opts.customFields || {};
  const fieldHtml = f => {
    const def = spec.fields[f];
    if (custom[f]) return html`<div class="field full" data-f="${f}"><label>${fieldLabel(f, def)}</label>${custom[f].render(values[f])}<div class="err"></div></div>`;
    const full = ['textarea', 'json'].includes(def.type) || def.type === 'bool';
    return html`<div class="field ${full ? 'full' : ''}" data-f="${f}">${def.type === 'bool' ? '' : html`<label for="f_${f}">${fieldLabel(f, def)}${(def.required && !def.auto) || (opts.required || []).includes(f) ? '' : html` <span class="muted">(optional)</span>`}</label>`}${inputFor(f, def, values[f] ?? (rec ? '' : def.default ?? ''), store)}<div class="err"></div></div>`;
  };
  const canDelete = rec && opts.allowDelete !== false && store.canWrite();
  const s = sheet({
    title: opts.title || (rec ? `Edit ${spec.label.toLowerCase()}` : `New ${spec.label.toLowerCase()}`), wide: opts.wide,
    body: html`<form class="form-grid" novalidate>${opts.before || ''}${fields.map(fieldHtml)}${opts.after || ''}<div class="err full" data-f="_"></div></form>`,
    footer: html`${canDelete ? html`<button type="button" class="btn danger" data-del>${icon('trash')}</button>` : ''}<button type="button" class="btn" data-cancel>Cancel</button><button type="button" class="btn primary" data-save ${store.canWrite() ? '' : raw('disabled')}>${opts.saveLabel || 'Save'}</button>`,
  });
  const form = s.el.querySelector('form');
  opts.onMount?.(s, form);
  const collect = () => {
    const data = {};
    for (const f of fields) {
      if (custom[f]) { data[f] = custom[f].read(form.querySelector(`[data-f="${f}"]`)); continue; }
      data[f] = readField(form.elements[f], spec.fields[f]);
    }
    return { ...(opts.fixed || {}), ...data };
  };
  const showErrors = errors => {
    s.el.querySelectorAll('.field').forEach(x => x.classList.remove('bad'));
    s.el.querySelectorAll('.err').forEach(x => { x.textContent = ''; });
    let first = null;
    for (const [k, m] of Object.entries(errors)) {
      const box = form.querySelector(`[data-f="${k}"]`) || form.querySelector('[data-f="_"]');
      box.classList.add('bad');
      const e = box.classList.contains('err') ? box : box.querySelector('.err');
      e.textContent = (e.textContent ? e.textContent + ' ' : '') + m;
      first ||= box;
    }
    first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  s.el.querySelector('[data-cancel]').onclick = () => s.close();
  form.addEventListener('submit', e => e.preventDefault());
  s.el.querySelector('[data-save]').onclick = async () => {
    const data = collect();
    if (opts.beforeSave) { const extra = await opts.beforeSave(data); if (extra && Object.keys(extra).length) return showErrors(extra); }
    const res = await store.save(entity, data, rec);
    if (!res.ok) return showErrors(res.errors);
    s.close();
    toast(opts.savedText || `${spec.label} ${rec ? 'updated' : 'added'}`);
    opts.onSaved?.(res.record);
  };
  if (canDelete) s.el.querySelector('[data-del]').onclick = () => { s.close(); store.removeWithUndo(entity, rec); opts.onDeleted?.(); };
  return s;
}

// Validate a record locally using the shared schema and rules (same code the server runs).
export async function validateLocal(entity, data, existing, ctx) {
  const { value, errors } = validateRecord(entity, data, { isCreate: !existing });
  if (Object.keys(errors).length) return { errors };
  const rec = { ...(existing || {}), ...value };
  const rules = await applyRules(entity, rec, ctx);
  return { errors: rules, rec };
}

// ---------- charts ----------
// Charts are drawn at mount time at the container's real pixel width, so text is never stretched.
const FMT = { inr: inrExact, pct: v => `${num1(v)}%`, num };
const AXIS = { inr: v => inrShort(v), pct: v => `${Math.round(v)}%`, num: v => num(v) };
const fmtKey = f => (f === pct ? 'pct' : f === num ? 'num' : 'inr');
export function lineChart(series, { height = 180, format = inr, ghost = null } = {}) {
  return raw(`<div class="chart" data-spec='${esc(JSON.stringify({ kind: 'line', series, ghost, height, fmt: fmtKey(format) }))}' style="min-height:${height}px"></div>`);
}
export function barChart(series, { height = 160, format = inr } = {}) {
  return raw(`<div class="chart" data-spec='${esc(JSON.stringify({ kind: 'bar', series, height, fmt: fmtKey(format) }))}' style="min-height:${height}px"></div>`);
}
const niceCeil = v => { if (v <= 0) return 0; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
function buildChart(spec, W) {
  const { kind, series, ghost, height: H, fmt } = spec;
  const padL = 48, padR = 8, padT = 10, padB = 22;
  const vals = series.map(s => s.value).concat(ghost || []);
  let max = niceCeil(Math.max(0, ...vals)), min = -niceCeil(Math.max(0, ...vals.map(v => -v)));
  if (max === min) max = min + 1;
  const iw = W - padL - padR;
  const y = v => padT + (max - v) * (H - padT - padB) / (max - min);
  const ticks = [0, 1, 2, 3].map(i => min + (max - min) * i / 3);
  const every = Math.ceil(series.length / Math.max(1, Math.floor(iw / 46)));
  let body = '', pts;
  const grid = ticks.map(t => `<line class="grid-l" x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${padL - 8}" y="${y(t) + 3.5}" text-anchor="end">${esc(AXIS[fmt](t))}</text>`).join('');
  if (kind === 'line') {
    const x = i => padL + (series.length === 1 ? iw / 2 : i * iw / (series.length - 1));
    pts = series.map((s, i) => [x(i), y(s.value)]);
    const smooth = p => p.map((pt, i) => { if (!i) return `M${pt[0]},${pt[1]}`; const [x0, y0] = p[i - 1]; const cx = (x0 + pt[0]) / 2; return `C${cx},${y0} ${cx},${pt[1]} ${pt[0]},${pt[1]}`; }).join(' ');
    const line = smooth(pts); const base = y(Math.max(min, 0));
    const id = 'g' + Math.random().toString(36).slice(2, 8);
    body = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--chart-line)" stop-opacity="0.30"/><stop offset="1" stop-color="var(--chart-line)" stop-opacity="0"/></linearGradient></defs>
      ${min < 0 ? `<line class="zero" x1="${padL}" x2="${W - padR}" y1="${y(0)}" y2="${y(0)}"/>` : ''}
      <path d="${line} L${pts.at(-1)[0]},${base} L${pts[0][0]},${base} Z" fill="url(#${id})"/>
      ${ghost ? `<path class="line ghost" d="${smooth(ghost.map((v, i) => [x(i), y(v)]))}"/>` : ''}<path class="line" d="${line}"/>
      ${series.map((s, i) => (i % every === 0 || i === series.length - 1) ? `<text class="axis" x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(s.label)}</text>` : '').join('')}
      <line class="cursor" x1="0" x2="0" y1="${padT}" y2="${H - padB}" style="display:none"/><circle class="dot" r="4" style="display:none"/>`;
  } else {
    const bw = iw / series.length;
    pts = series.map((s, i) => [padL + i * bw + bw / 2, Math.min(y(s.value), y(0))]);
    body = `${min < 0 ? `<line class="zero" x1="${padL}" x2="${W - padR}" y1="${y(0)}" y2="${y(0)}"/>` : ''}${series.map((s, i) => { const top = Math.min(y(s.value), y(0)); const h = Math.max(1, Math.abs(y(s.value) - y(0))); return `<rect class="bar ${s.value < 0 ? 'neg' : ''}" x="${padL + i * bw + bw * 0.22}" y="${top}" width="${bw * 0.56}" height="${h}" rx="4"/>${(i % every === 0) ? `<text class="axis" x="${padL + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(s.label)}</text>` : ''}`; }).join('')}`;
  }
  return { svg: `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Chart">${grid}${body}</svg>`, pts };
}

// Draw charts at their real width and attach hover / touch tooltips. Redraws on resize.
export function mountCharts(root) {
  for (const c of root.querySelectorAll('.chart[data-spec]')) {
    const spec = JSON.parse(c.dataset.spec);
    const draw = () => {
      const W = Math.max(200, Math.floor(c.clientWidth));
      if (c._w === W) return; c._w = W;
      const { svg, pts } = buildChart(spec, W);
      c.innerHTML = svg + '<div class="tip" style="display:none"></div>';
      c._pts = pts;
    };
    draw();
    if (!c._ro) { c._ro = new ResizeObserver(() => draw()); c._ro.observe(c); }
    const fmt = FMT[spec.fmt];
    const show = e => {
      const r = c.getBoundingClientRect(); const px = e.clientX - r.left;
      const pts = c._pts; let best = 0; pts.forEach((p, i) => { if (Math.abs(p[0] - px) < Math.abs(pts[best][0] - px)) best = i; });
      const [x, y] = pts[best]; const svg = c.querySelector('svg'); const tip = c.querySelector('.tip');
      const dot = svg.querySelector('.dot'), cur = svg.querySelector('.cursor');
      if (dot) { dot.style.display = ''; dot.setAttribute('cx', x); dot.setAttribute('cy', y); }
      if (cur) { cur.style.display = ''; cur.setAttribute('x1', x); cur.setAttribute('x2', x); }
      const s = spec.series[best];
      tip.style.display = ''; tip.style.left = `${Math.min(Math.max(x, 70), r.width - 70)}px`; tip.style.top = `${y}px`;
      tip.innerHTML = html`<span>${s.tip || s.label}</span><b>${fmt(s.value)}</b>${spec.ghost ? html`<span>Expenses ${fmt(spec.ghost[best])}</span>` : ''}`.s;
    };
    const hide = () => { const t = c.querySelector('.tip'); if (t) t.style.display = 'none'; c.querySelectorAll('.dot,.cursor').forEach(n => { n.style.display = 'none'; }); };
    if (!c._ev) { c._ev = true; c.addEventListener('pointermove', show); c.addEventListener('pointerdown', show); c.addEventListener('pointerleave', hide); }
  }
}

// Shrink big numbers until they fit their box (amounts never collide or wrap).
export function fitText(root) {
  for (const el of root.querySelectorAll('.stat .value, .fit')) {
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize), guard = 0;
    while (el.scrollWidth > el.clientWidth + 1 && size > 13 && guard++ < 20) { size -= 1.5; el.style.fontSize = size + 'px'; }
  }
}

export function emptyState(text, ic = 'spark') { return html`<div class="empty">${icon(ic)}<div>${text}</div></div>`; }
export function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
