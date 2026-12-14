import { store, api } from './store.js';
import { html, raw, icon, $, $$, sheet, toast, closeAllSheets, initials, mountCharts, fitText, fdatetime, emptyState } from './ui.js';
import { computeAlerts, readAlerts, markRead, searchAll } from './alerts.js';
import { QUICK_ADD } from './forms.js';
import dashboard from './views/dashboard.js';
import members from './views/members.js';
import spaces from './views/spaces.js';
import bookings from './views/bookings.js';
import leads from './views/leads.js';
import billing from './views/billing.js';
import finance from './views/finance.js';
import tasks from './views/tasks.js';
import facility from './views/facility.js';
import community from './views/community.js';
import meetings from './views/meetings.js';
import goals from './views/goals.js';
import vault from './views/vault.js';
import { settingsView, activityView } from './views/settings.js';

const ROUTES = { '': dashboard, members, spaces, bookings, leads, billing, finance, tasks, facility, community, meetings, goals, vault, settings: settingsView, activity: activityView };
const NAV = [
  ['', [['', 'Dashboard', 'home']]],
  ['Operations', [['members', 'Members', 'users'], ['spaces', 'Spaces & seats', 'grid'], ['bookings', 'Bookings', 'cal'], ['leads', 'Leads', 'funnel']]],
  ['Money', [['billing', 'Billing', 'receipt'], ['finance', 'Finance', 'wallet']]],
  ['Team', [['tasks', 'Tasks', 'checks'], ['meetings', 'Founder meetings', 'chat'], ['goals', 'Goals & review', 'target']]],
  ['Place', [['facility', 'Facility', 'tool'], ['community', 'Community', 'spark']]],
  ['Admin', [['vault', 'Documents vault', 'lock'], ['activity', 'Activity log', 'history'], ['settings', 'Settings', 'settings']]],
];
const BOTTOM = [['', 'Home', 'home'], ['members', 'Members', 'users'], ['bookings', 'Bookings', 'cal'], ['leads', 'Leads', 'funnel']];
const viewState = {};

// ---------- theme ----------
export function applyTheme(t = localStorage.getItem('cos_theme') || 'dark') {
  const theme = t === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : t;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'light' ? '#FFFFFF' : '#0A0A0A');
}
applyTheme();

// ---------- routing ----------
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || '', params: parts.slice(1).map(decodeURIComponent), query: new URLSearchParams(qs || '') };
}
let current = null;
function ctxFor(route) {
  return {
    store, params: route.params, query: route.query, name: route.name,
    state: (viewState[route.name] ||= {}),
    rerender: () => render(false),
    go: h => { location.hash = h; },
  };
}
function render(fresh = true) {
  if (!store.me) return;
  const route = parseHash();
  const view = ROUTES[route.name] || dashboard;
  const main = $('main');
  const ctx = ctxFor(route);
  current = { view, ctx, route };
  // preserve focus for inputs bound with data-model
  const ae = document.activeElement; const model = ae?.dataset?.model; const sel = model ? [ae.selectionStart, ae.selectionEnd] : null;
  const y = window.scrollY;
  const title = typeof view.title === 'function' ? view.title(ctx) : view.title;
  $('.topbar h1').innerHTML = html`${title}<span class="sync-dot" title="Sync status"></span>`.s;
  document.title = `${title} · ${store.settings.company_name || 'Cowork OS'}`;
  main.innerHTML = view.render(ctx).s;
  if (fresh) { main.classList.remove('fade'); void main.offsetWidth; main.classList.add('fade'); window.scrollTo(0, 0); } else window.scrollTo(0, y);
  view.mount?.(main, ctx);
  mountCharts(main);
  fitText(main);
  if (model) { const el = main.querySelector(`[data-model="${model}"]`); if (el) { el.focus(); try { el.setSelectionRange(...sel); } catch {} } }
  $$('.sidebar a, .bottomnav a').forEach(a => a.classList.toggle('on', a.dataset.route === route.name));
  updateChrome();
}
let raf = 0;
function rerenderSoon() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => render(false)); }

// Delegated events: data-go, data-act (view actions), data-model (state binding)
document.addEventListener('click', e => {
  const go = e.target.closest('[data-go]');
  if (go) { e.preventDefault(); location.hash = go.dataset.go; return; }
  const act = e.target.closest('[data-act]');
  if (act && current?.view.actions?.[act.dataset.act]) { e.preventDefault(); current.view.actions[act.dataset.act](act, current.ctx, e); }
});
document.addEventListener('input', e => {
  const m = e.target.dataset?.model;
  if (m && current && e.target.closest('main')) { current.ctx.state[m] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; rerenderSoon(); }
});
document.addEventListener('change', e => {
  const m = e.target.dataset?.model;
  if (m && current && e.target.tagName === 'SELECT' && e.target.closest('main')) { current.ctx.state[m] = e.target.value; rerenderSoon(); }
});

// ---------- shell ----------
function shell() {
  const me = store.me;
  document.body.innerHTML = html`<div class="app">
    <nav class="sidebar" aria-label="Main">
      <div class="brand"><div class="logo">${initials(store.settings.company_name || 'CO')}</div><span class="ellipsis">${store.settings.company_name || 'Cowork OS'}</span></div>
      ${NAV.map(([g, items]) => html`${g ? html`<div class="grp">${g}</div>` : ''}${items.map(([r, label, ic]) => html`<a href="#/${r}" data-route="${r}">${icon(ic)}<span>${label}</span></a>`)}`)}
      <div class="me"><div class="avatar sm solid">${me.initials || initials(me.name)}</div><div class="grow ellipsis small"><b>${me.name}</b><div class="tiny muted">${me.role === 'founder' ? 'Founder' : 'Front desk · read-only'}</div></div><button class="icon-btn" data-logout aria-label="Sign out">${icon('logout')}</button></div>
    </nav>
    <div class="content">
      <header class="topbar"><button class="icon-btn menu-btn" data-menu aria-label="Menu">${icon('menu')}</button><h1></h1>
        <button class="icon-btn" data-search aria-label="Search">${icon('search')}</button>
        <button class="icon-btn" data-bell aria-label="Notifications">${icon('bell')}<span class="badge hidden"></span></button></header>
      <main></main>
    </div>
    <nav class="bottomnav" aria-label="Quick">${BOTTOM.map(([r, l, ic]) => html`<a href="#/${r}" data-route="${r}">${icon(ic)}<span>${l}</span></a>`)}<a href="#" data-more>${icon('grid')}<span>More</span></a></nav>
    ${store.canWrite() ? html`<button class="fab" data-fab aria-label="Quick add">${icon('plus')}</button>` : ''}
  </div>`.s;
  $('[data-menu]').onclick = openMenu; $('[data-more]').onclick = e => { e.preventDefault(); openMenu(); };
  $('[data-search]').onclick = openSearch; $('[data-bell]').onclick = openAlerts;
  $('[data-logout]').onclick = logout;
  $('[data-fab]')?.addEventListener('click', openQuickAdd);
  const top = $('.topbar');
  addEventListener('scroll', () => top.classList.toggle('scrolled', scrollY > 6), { passive: true });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => fitText($('main')), 150); });
}
function updateChrome() {
  const dot = $('.sync-dot');
  if (dot) {
    dot.className = 'sync-dot' + (store.status === 'syncing' ? ' busy' : '') + (!store.online || store.status === 'offline' ? ' off' : '');
    dot.title = !store.online ? `Offline — ${store.outbox.length} change(s) waiting` : store.outbox.length ? `${store.outbox.length} change(s) syncing` : `Synced ${store.lastSync ? fdatetime(store.lastSync) : ''}`;
  }
  const badge = $('[data-bell] .badge');
  if (badge) {
    const read = readAlerts(); const alerts = computeAlerts(store).filter(a => !read.has(a.key));
    badge.textContent = alerts.length > 99 ? '99+' : alerts.length; badge.classList.toggle('hidden', !alerts.length);
    badge.classList.toggle('danger', alerts.some(a => a.danger));
  }
}

function openMenu() {
  const s = sheet({
    title: 'All modules',
    body: html`<div class="list">${NAV.flatMap(([, items]) => items).map(([r, l, ic]) => html`<a class="li" href="#/${r}" data-close-sheet>${icon(ic)}<div class="main"><div class="t">${l}</div></div>${icon('chevR', 'muted')}</a>`)}
      <button class="li" data-theme-toggle>${icon(document.documentElement.dataset.theme === 'light' ? 'moon' : 'sun')}<div class="main"><div class="t">${document.documentElement.dataset.theme === 'light' ? 'Dark mode' : 'Light mode'}</div></div></button>
      <button class="li" data-logout2>${icon('logout')}<div class="main"><div class="t">Sign out</div><div class="s">${store.me.name}</div></div></button></div>`,
  });
  s.el.addEventListener('click', e => { if (e.target.closest('[data-close-sheet]')) s.close(); });
  s.el.querySelector('[data-theme-toggle]').onclick = () => { const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; localStorage.setItem('cos_theme', t); applyTheme(t); s.close(); };
  s.el.querySelector('[data-logout2]').onclick = () => { s.close(); logout(); };
}
function openQuickAdd() {
  const s = sheet({ title: 'Quick add', body: html`<div class="grid two">${QUICK_ADD.map(q => html`<button class="card tight row" style="cursor:pointer;min-height:64px" data-q="${q.key}">${icon(q.icon)}<span style="font-weight:600;text-align:left">${q.label}</span></button>`)}</div>` });
  s.el.addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (!b) return; s.close(); QUICK_ADD.find(q => q.key === b.dataset.q).open(store); });
}
function openSearch() {
  const s = sheet({ title: 'Search', wide: true, body: html`<div class="search">${icon('search')}<input class="input" type="search" placeholder="Members, leads, invoices, tasks…" autocomplete="off"></div><div class="list" data-results style="margin-top:8px"></div>` });
  const inp = s.el.querySelector('input'); const box = s.el.querySelector('[data-results]');
  inp.addEventListener('input', () => {
    const res = searchAll(store, inp.value);
    let g = '';
    box.innerHTML = res.length ? res.map(r => { const head = r.group !== g ? html`<div class="tiny muted" style="margin:12px 0 2px;text-transform:uppercase;letter-spacing:.06em">${(g = r.group)}</div>` : ''; return html`${head}<a class="li" href="${r.href}"><div class="main"><div class="t">${r.title}</div><div class="s">${r.sub}</div></div>${icon('chevR', 'muted')}</a>`.s; }).join('') : (inp.value.trim().length > 1 ? emptyState('Nothing found', 'search').s : '');
  });
  box.addEventListener('click', e => { if (e.target.closest('a')) s.close(); });
}
function openAlerts() {
  const alerts = computeAlerts(store); const read = readAlerts();
  let g = '';
  const s = sheet({
    title: 'Notifications', wide: true,
    body: alerts.length ? html`<div class="list notif">${alerts.map(a => html`${a.kind !== g ? html`<div class="tiny muted" style="margin:14px 0 2px;text-transform:uppercase;letter-spacing:.06em">${(g = a.kind)}</div>` : ''}<a class="li" href="${a.href}" style="${read.has(a.key) ? 'opacity:.55' : ''}">${icon(a.icon, a.danger ? 'danger-text' : '')}<div class="main"><div class="t">${a.title}</div><div class="s">${a.sub}</div></div>${!read.has(a.key) ? raw('<span class="pill quiet">New</span>') : ''}</a>`)}</div>` : emptyState('All clear. Nothing needs attention.', 'bell'),
    footer: alerts.length ? html`<button class="btn" data-readall>Mark all as read</button>` : '',
  });
  s.el.addEventListener('click', e => { if (e.target.closest('a')) s.close(); });
  s.el.querySelector('[data-readall]')?.addEventListener('click', () => { markRead(alerts.map(a => a.key)); s.close(); updateChrome(); });
}

async function logout() {
  if (store.outbox.length && store.online) await store.flush();
  if (store.outbox.length && !confirm(`${store.outbox.length} change(s) have not synced yet and will be lost. Sign out anyway?`)) return;
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  await store.wipe(); closeAllSheets();
  location.hash = ''; location.reload();
}

// ---------- login ----------
const hasWebAuthn = () => !!window.PublicKeyCredential && !!window.SimpleWebAuthnBrowser;
async function loginScreen(msg) {
  let users = [];
  try { users = await api('/api/auth/users'); } catch { msg = 'You are offline. Connect to the internet to sign in.'; }
  const company = store.settings.company_name || 'Cowork OS';
  document.body.innerHTML = html`<div class="login"><div class="box">
    <div class="logo">${initials(company)}</div><h1>${company}</h1><div class="sec">Business OS · sign in</div>
    ${msg ? html`<div class="banner" style="margin-top:16px">${msg}</div>` : ''}
    <div class="who">${users.map(u => html`<button class="card" data-user="${u.id}"><div class="avatar">${u.initials}</div><span>${u.name}</span>${u.role !== 'founder' ? html`<span class="tiny muted">Front desk</span>` : ''}</button>`)}</div>
  </div></div>`.s;
  $$('[data-user]').forEach(b => b.onclick = () => pinScreen(users.find(u => u.id === b.dataset.user), users));
  const last = localStorage.getItem('cos_last_user');
  if (last && users.some(u => u.id === last)) pinScreen(users.find(u => u.id === last), users, true);
}
function pinScreen(user, users, auto = false) {
  const passkeyHere = localStorage.getItem('cos_passkey_' + user.id) === '1' && hasWebAuthn();
  let pin = '';
  const box = $('.login .box');
  box.innerHTML = html`<div class="avatar" style="width:64px;height:64px;border-radius:20px;margin:0 auto 12px;font-size:20px">${user.initials}</div><h1>${user.name}</h1><div class="sec">Enter your 6-digit PIN</div>
    <div class="dots">${[0, 1, 2, 3, 4, 5].map(() => raw('<i></i>'))}</div><div class="small danger-text" data-err style="min-height:20px"></div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => html`<button data-k="${n}">${n}</button>`)}<button class="ghost" data-k="bio" ${passkeyHere ? '' : raw('style="visibility:hidden"')} aria-label="Face ID or fingerprint">${icon('finger')}</button><button data-k="0">0</button><button class="ghost" data-k="del" aria-label="Delete">⌫</button></div>
    <button class="btn ghost" style="margin-top:18px" data-switch>${users.length > 1 ? 'Not you? Switch user' : ''}</button>`.s;
  const dots = $$('.dots i'), err = $('[data-err]');
  const paint = () => dots.forEach((d, i) => d.classList.toggle('f', i < pin.length));
  const submit = async () => {
    try {
      await api('/api/auth/login', { method: 'POST', body: { user_id: user.id, pin } });
      localStorage.setItem('cos_last_user', user.id);
      await afterLogin(true);
    } catch (e) {
      pin = ''; paint(); err.textContent = e.message; const d = $('.dots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake');
    }
  };
  const press = k => {
    if (k === 'del') pin = pin.slice(0, -1);
    else if (k === 'bio') return bioLogin(user);
    else if (/^\d$/.test(k) && pin.length < 6) pin += k;
    err.textContent = ''; paint();
    if (pin.length === 6) submit();
  };
  box.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); });
  const onKey = e => { if (!document.body.contains(box)) return removeEventListener('keydown', onKey); if (/^\d$/.test(e.key)) press(e.key); if (e.key === 'Backspace') press('del'); };
  addEventListener('keydown', onKey);
  $('[data-switch]').onclick = () => { localStorage.removeItem('cos_last_user'); removeEventListener('keydown', onKey); loginScreen(); };
  if (auto && passkeyHere) bioLogin(user);
}
async function bioLogin(user) {
  try {
    const opts = await api('/api/auth/webauthn/login/options', { method: 'POST', body: { user_id: user.id } });
    const { key, ...optionsJSON } = opts;
    const response = await window.SimpleWebAuthnBrowser.startAuthentication({ optionsJSON });
    await api('/api/auth/webauthn/login/verify', { method: 'POST', body: { key, response } });
    localStorage.setItem('cos_last_user', user.id);
    await afterLogin(true);
  } catch (e) { if (e.name !== 'NotAllowedError') toast(e.message || 'Face ID failed — use your PIN', { error: true }); }
}
export async function registerPasskey() {
  if (!hasWebAuthn()) return toast('This browser does not support Face ID / fingerprint sign-in', { error: true });
  try {
    const optionsJSON = await api('/api/auth/webauthn/register/options', { method: 'POST', body: {} });
    const response = await window.SimpleWebAuthnBrowser.startRegistration({ optionsJSON });
    const device = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone / iPad' : /Android/.test(navigator.userAgent) ? 'Android phone' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'This device';
    await api('/api/auth/webauthn/register/verify', { method: 'POST', body: { response, device_name: device } });
    localStorage.setItem('cos_passkey_' + store.me.id, '1');
    toast('Face ID / fingerprint is on for this device');
    return true;
  } catch (e) { if (e.name !== 'NotAllowedError') toast(e.message, { error: true }); return false; }
}

async function afterLogin(fresh) {
  store.me = await api('/api/auth/me');
  await store.sync({ full: !store.lastSync });
  start();
  if (fresh && hasWebAuthn() && localStorage.getItem('cos_passkey_' + store.me.id) !== '1' && !localStorage.getItem('cos_passkey_asked_' + store.me.id) && matchMedia('(max-width: 1023px)').matches) {
    localStorage.setItem('cos_passkey_asked_' + store.me.id, '1');
    const ok = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.();
    if (ok) {
      const s = sheet({ title: 'Faster sign-in', body: html`<p class="sec">Use Face ID or your fingerprint to sign in on this phone. Your PIN keeps working too.</p>`, footer: html`<button class="btn" data-no>Not now</button><button class="btn primary" data-yes>${icon('finger')} Turn on</button>` });
      s.el.querySelector('[data-no]').onclick = () => s.close();
      s.el.querySelector('[data-yes]').onclick = async () => { s.close(); await registerPasskey(); };
    }
  }
}

let started = false;
function start() {
  if (started) { render(); return; }
  started = true;
  shell();
  render();
  addEventListener('hashchange', () => { closeAllSheets(); render(true); });
  document.fonts?.ready.then(() => fitText($('main')));
  store.addEventListener('change', rerenderSoon);
  store.addEventListener('status', updateChrome);
  store.addEventListener('auth', () => { started = false; store.me = null; loginScreen('Your session ended. Please sign in again.'); });
  setInterval(() => { if (document.visibilityState === 'visible') store.sync(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') store.sync(); });
}

async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  await store.load();
  if (!navigator.onLine && store.me) { start(); toast('Offline — changes will sync when you are back online'); return; }
  try {
    store.me = await api('/api/auth/me');
    start();
    store.sync({ full: !store.lastSync });
  } catch (e) {
    if (e.status === 401) return loginScreen(); // keep cached data + unsynced outbox; it syncs after sign-in
    if (store.me) { start(); toast('Server unreachable — working offline'); return; }
    loginScreen();
  }
}
boot();
