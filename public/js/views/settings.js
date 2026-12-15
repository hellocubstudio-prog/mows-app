import { SYNC_ENTITIES, ENTITIES } from '../../shared/schema.js';
import { html, raw, icon, fdate, fdatetime, toast, sheet, emptyState, promptSheet } from '../ui.js';
import { api } from '../store.js';
import { registerPasskey, applyTheme } from '../app.js';

const COMPANY = [['company_name', 'Trading name'], ['legal_name', 'Legal name'], ['gstin', 'GSTIN'], ['state', 'State'], ['address', 'Address'], ['phone', 'Phone'], ['email', 'Email'], ['upi_id', 'UPI ID'], ['bank_details', 'Bank details (printed on invoices)'], ['invoice_prefix', 'Invoice prefix'], ['member_prefix', 'Member ID prefix'], ['invoice_due_days', 'Invoice due in (days)']];

function clearDataSheet(ctx) {
  const n = e => ctx.store.all(e).length;
  const s = sheet({
    title: 'Clear sample data',
    body: html`<div class="stack" style="gap:12px">
      <div class="small">This permanently removes <b>${n('members')} members, ${n('bookings')} bookings, ${n('leads')} leads, ${n('invoices')} invoices, ${n('transactions')} transactions</b>, tasks, events, meetings, goals, the activity log and the sample company details, on every device.</div>
      <div class="small muted">Stays: founder logins, PINs, Face ID, checklists and backups. A backup is taken first, so nothing is lost for good.</div>
      <label class="check"><input type="checkbox" data-keep><span>Keep membership plans, desks & rooms, and bank/cash accounts (${n('plans')} plans · ${n('spaces')} spaces · ${n('accounts')} accounts)</span></label>
      <div class="field"><label>Vault PIN to confirm</label><input class="input" type="password" inputmode="numeric" maxlength="6" autocomplete="off" data-pin></div>
      <div class="small danger-text" data-err></div></div>`,
    footer: html`<button class="btn" data-x>Cancel</button><button class="btn danger" data-ok>${icon('trash')} Clear everything</button>`,
  });
  const q = x => s.el.querySelector(x);
  q('[data-x]').onclick = () => s.close();
  q('[data-ok]').onclick = async () => {
    const pin = q('[data-pin]').value;
    if (!/^\d{6}$/.test(pin)) return (q('[data-err]').textContent = 'Enter the 6-digit vault PIN');
    if (!ctx.store.online) return (q('[data-err]').textContent = 'You need to be online to do this');
    q('[data-ok]').disabled = true; q('[data-err]').textContent = '';
    try {
      await ctx.store.sync();
      await api('/api/admin/clear-data', { method: 'POST', body: { vault_pin: pin, keep_setup: q('[data-keep]').checked } });
      await ctx.store.sync({ full: true });
      Object.keys(localStorage).filter(k => k === 'cos_read_alerts').forEach(k => localStorage.removeItem(k));
      s.close(); toast('Sample data cleared — add your company details below');
      ctx.rerender();
    } catch (e) { q('[data-ok]').disabled = false; q('[data-err]').textContent = e.message; }
  };
}

function pinSheet(title, url) {
  const s = sheet({
    title, body: html`<div class="form-grid"><div class="field full"><label>Current PIN</label><input class="input" type="password" inputmode="numeric" maxlength="6" data-cur></div><div class="field"><label>New 6-digit PIN</label><input class="input" type="password" inputmode="numeric" maxlength="6" data-new></div><div class="field"><label>Repeat new PIN</label><input class="input" type="password" inputmode="numeric" maxlength="6" data-rep></div><div class="full small danger-text" data-err></div></div>`,
    footer: html`<button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Change PIN</button>`,
  });
  const q = x => s.el.querySelector(x);
  q('[data-x]').onclick = () => s.close();
  q('[data-ok]').onclick = async () => {
    if (!/^\d{6}$/.test(q('[data-new]').value)) return (q('[data-err]').textContent = 'PIN must be 6 digits');
    if (q('[data-new]').value !== q('[data-rep]').value) return (q('[data-err]').textContent = 'PINs do not match');
    try { await api(url, { method: 'POST', body: { current: q('[data-cur]').value, next: q('[data-new]').value } }); s.close(); toast('PIN changed'); }
    catch (e) { q('[data-err]').textContent = e.message; }
  };
}

export const settingsView = {
  title: 'Settings',
  render(ctx) {
    const { store } = ctx; const st = store.settings; const me = store.me;
    const theme = localStorage.getItem('cos_theme') || 'dark';
    const thisDevice = localStorage.getItem('cos_passkey_' + me.id) === '1';
    return html`<div class="split"><div class="stack">
      <div class="card"><h3>${icon('users')} Your account</h3><div class="row"><div class="avatar solid">${me.initials}</div><div class="grow"><b>${me.name}</b><div class="tiny muted">${me.role === 'founder' ? 'Founder · full access' : 'Front desk · read-only'}</div></div></div>
        <div class="btns" style="margin-top:14px"><button class="btn" data-act="pin">Change PIN</button><button class="btn" data-act="passkey">${icon('finger')} ${thisDevice ? 'Re-register Face ID' : 'Turn on Face ID / fingerprint'}</button></div>
        ${(me.passkeys || []).length ? html`<div class="list" style="margin-top:10px">${me.passkeys.map(p => html`<div class="li" style="cursor:default"><div class="main"><div class="small">${p.device_name}</div><div class="tiny muted">Added ${fdatetime(p.created_at)}</div></div><button class="btn sm" data-act="rmkey" data-id="${p.id}">Remove</button></div>`)}</div>` : ''}</div>
      <div class="card"><h3>${icon('sun')} Appearance</h3><div class="tabs" style="margin:0">${[['dark', 'Dark'], ['light', 'Light'], ['system', 'System']].map(([k, l]) => html`<button class="${theme === k ? 'on' : ''}" data-act="theme" data-v="${k}">${l}</button>`)}</div></div>
      <div class="card"><h3>${icon('settings')} Company & invoices</h3><form class="form-grid" data-company>${COMPANY.map(([k, l]) => html`<div class="field ${['address', 'bank_details'].includes(k) ? 'full' : ''}"><label>${l}</label>${['address', 'bank_details'].includes(k) ? html`<textarea class="input" name="${k}" style="min-height:70px">${st[k] || ''}</textarea>` : html`<input class="input" name="${k}" value="${st[k] ?? ''}" ${k === 'invoice_due_days' ? raw('inputmode="numeric"') : ''}>`}<div class="err"></div></div>`)}
        <label class="check full"><input type="checkbox" name="auto_invoice" ${st.auto_invoice !== false ? raw('checked') : ''}><span>Create invoices automatically each billing cycle</span></label></form>
        ${store.canWrite() ? html`<button class="btn primary" style="margin-top:12px" data-act="savecompany">Save company settings</button>` : ''}</div>
      <div class="card"><h3>${icon('check')} Daily checklists</h3><div class="form-grid"><div class="field"><label>Opening (one per line)</label><textarea class="input" data-cl="open" style="min-height:150px">${(st.checklist_open || []).join('\n')}</textarea></div><div class="field"><label>Closing (one per line)</label><textarea class="input" data-cl="close" style="min-height:150px">${(st.checklist_close || []).join('\n')}</textarea></div></div>${store.canWrite() ? html`<button class="btn" style="margin-top:12px" data-act="savecl">Save checklists</button>` : ''}</div>
    </div><div class="stack">
      <div class="card"><h3>${icon('users')} People</h3><div class="list">${store.founders.filter(f => !f.deleted).map(f => html`<div class="li" style="cursor:default"><div class="avatar sm">${f.initials}</div><div class="main"><div class="t">${f.name}</div><div class="s">${f.role === 'founder' ? `Founder · ${f.equity_pct || 0}% equity` : 'Front desk · read-only'}</div></div>${store.canWrite() && f.role !== 'founder' ? html`<button class="btn sm" data-act="rmuser" data-id="${f.id}">Remove</button>` : ''}</div>`)}</div>
        ${store.canWrite() ? html`<button class="btn sm" style="margin-top:10px" data-act="adduser">${icon('plus')} Add front-desk login</button>` : ''}</div>
      <div class="card"><h3>${icon('refresh')} Sync</h3><dl class="kv"><dt>Status</dt><dd>${store.online ? 'Online' : 'Offline'}</dd><dt>Waiting to sync</dt><dd>${store.outbox.length} change(s)</dd><dt>Last sync</dt><dd>${store.lastSync ? fdatetime(store.lastSync) : '—'}</dd></dl><div class="btns" style="margin-top:12px"><button class="btn sm" data-act="sync">Sync now</button><button class="btn sm" data-act="fullsync">Re-download everything</button></div>
        <div class="tiny muted" style="margin-top:10px">Works offline. Each record carries a version; a device with an older copy can never overwrite a newer change — it gets the newer version instead.</div></div>
      <div class="card"><h3>${icon('download')} Export</h3><div class="btns"><a class="btn sm" href="/api/export.xlsx">${icon('download')} Everything (Excel)</a></div><div class="field" style="margin-top:12px"><label>One table as CSV</label><div class="row"><select class="input" data-exp>${SYNC_ENTITIES.map(e => html`<option value="${e}">${ENTITIES[e].label}</option>`)}</select><button class="btn" data-act="csv">CSV</button></div></div></div>
      <div class="card"><h3>${icon('history')} Backups</h3><div class="tiny muted" style="margin-bottom:8px">A backup is taken automatically every day; the last 14 are kept.</div><div class="list" data-backups><div class="muted small">Loading…</div></div>${store.canWrite() ? html`<button class="btn sm" style="margin-top:10px" data-act="backup">Back up now</button>` : ''}</div>
      <div class="card"><h3>${icon('lock')} Documents vault</h3><button class="btn sm" data-act="vaultpin">Change vault PIN</button></div>
      ${store.canWrite() ? html`<div class="card"><h3>${icon('trash')} Start fresh</h3><div class="tiny muted" style="margin-bottom:10px">Remove the sample members, desks, bookings, leads, invoices and money so you can enter your real data. Founder logins, PINs and Face ID stay.</div><button class="btn danger" data-act="cleardata">${icon('trash')} Clear sample data</button></div>` : ''}
    </div></div>`;
  },
  async mount(el) {
    const box = el.querySelector('[data-backups]');
    try { const rows = await api('/api/backups'); box.innerHTML = rows.length ? rows.map(b => html`<div class="li" style="cursor:default"><div class="main"><div class="small">${fdatetime(b.created_at)}</div><div class="tiny muted">${Math.round(b.size / 1024)} KB</div></div><a class="btn sm" href="/api/backups/${b.id}">${icon('download')}</a></div>`.s).join('') : '<div class="muted small">No backups yet</div>'; }
    catch { box.innerHTML = '<div class="muted small">Available when online</div>'; }
  },
  actions: {
    pin: () => pinSheet('Change your PIN', '/api/auth/pin'),
    vaultpin: () => pinSheet('Change vault PIN', '/api/auth/vault/pin'),
    cleardata: (_el, ctx) => clearDataSheet(ctx),
    passkey: async (_el, ctx) => { if (await registerPasskey()) { ctx.store.me = await api('/api/auth/me'); ctx.rerender(); } },
    rmkey: async (el, ctx) => { await api(`/api/auth/webauthn/${encodeURIComponent(el.dataset.id)}`, { method: 'DELETE' }); localStorage.removeItem('cos_passkey_' + ctx.store.me.id); ctx.store.me = await api('/api/auth/me'); ctx.rerender(); toast('Removed'); },
    theme: (el, ctx) => { localStorage.setItem('cos_theme', el.dataset.v); applyTheme(el.dataset.v); ctx.rerender(); },
    savecompany: async (_el, ctx) => {
      const f = document.querySelector('[data-company]'); const body = {};
      for (const [k] of COMPANY) { let v = f.elements[k].value.trim(); if (k === 'invoice_due_days') v = Number(v); if (['gstin', 'invoice_prefix', 'member_prefix'].includes(k)) v = v.toUpperCase(); body[k] = v; }
      body.auto_invoice = f.elements.auto_invoice.checked;
      f.querySelectorAll('.err').forEach(e => { e.textContent = ''; });
      try { const r = await api('/api/settings', { method: 'PUT', body }); ctx.store.settings = r.settings; ctx.store.persistSoon(); toast('Settings saved'); }
      catch (e) { for (const [k, m] of Object.entries(e.data?.errors || {})) { const box = f.elements[k]?.closest('.field')?.querySelector('.err'); if (box) box.textContent = m; } toast(e.message, { error: true }); }
    },
    savecl: async (_el, ctx) => {
      const get = k => document.querySelector(`[data-cl="${k}"]`).value.split('\n').map(s => s.trim()).filter(Boolean);
      try { const r = await api('/api/settings', { method: 'PUT', body: { checklist_open: get('open'), checklist_close: get('close') } }); ctx.store.settings = r.settings; ctx.store.persistSoon(); toast('Checklists saved'); }
      catch (e) { toast(e.message, { error: true }); }
    },
    adduser: async (_el, ctx) => {
      const name = await promptSheet('Front-desk login', { label: 'Name', okLabel: 'Next' }); if (!name) return;
      const pin = await promptSheet(`PIN for ${name}`, { label: '6-digit PIN', type: 'password', inputmode: 'numeric', okLabel: 'Create login', hint: 'Front desk can see everything but cannot change anything.' }); if (!pin) return;
      try { await api('/api/users', { method: 'POST', body: { name, role: 'frontdesk', pin } }); await ctx.store.sync(); toast('Front-desk login created'); } catch (e) { toast(e.message, { error: true }); }
    },
    rmuser: async (el, ctx) => { try { await api(`/api/users/${el.dataset.id}`, { method: 'DELETE' }); await ctx.store.sync(); toast('Removed'); } catch (e) { toast(e.message, { error: true }); } },
    sync: async (_el, ctx) => { await ctx.store.sync(); toast('Synced'); },
    fullsync: async (_el, ctx) => { await ctx.store.sync({ full: true }); toast('Everything re-downloaded'); },
    csv: () => { location.href = `/api/export/${document.querySelector('[data-exp]').value}.csv`; },
    backup: async (_el, ctx) => { try { await api('/api/backups', { method: 'POST', body: {} }); toast('Backup done'); ctx.rerender(); } catch (e) { toast(e.message, { error: true }); } },
  },
};

export const activityView = {
  title: 'Activity log',
  render(ctx) {
    const { store, state } = ctx;
    return html`<div class="chips"><button class="chip ${!state.who ? 'on' : ''}" data-act="who" data-v="">Everyone</button>${store.founders.filter(f => !f.deleted).map(f => html`<button class="chip ${state.who === f.id ? 'on' : ''}" data-act="who" data-v="${f.id}">${f.name.split(' ')[0]}</button>`)}<button class="chip ${state.who === 'system' ? 'on' : ''}" data-act="who" data-v="system">System</button></div>
      <div class="card pad-0" style="padding:4px 14px"><div class="list timeline" data-log>${(state.rows || []).length ? state.rows.map(r => html`<div class="li"><div class="avatar sm">${store.get('founders', r.user_id)?.initials || 'SY'}</div><div class="main"><div class="small" style="white-space:normal">${r.summary}</div><div class="tiny muted">${store.title('founders', r.user_id) || 'System'} · ${fdatetime(r.at)}</div></div></div>`) : state.loaded ? emptyState('No activity', 'history') : html`<div class="muted small" style="padding:12px 0">Loading…</div>`}</div>
      ${state.more ? html`<button class="btn block ghost" data-act="more">Load more</button>` : ''}</div>`;
  },
  async mount(_el, ctx) { if (!ctx.state.loaded) await load(ctx); },
  actions: {
    who: async (el, ctx) => { ctx.state.who = el.dataset.v || null; ctx.state.rows = []; ctx.state.loaded = false; await load(ctx); },
    more: (_el, ctx) => load(ctx, true),
  },
};
async function load(ctx, more = false) {
  const { state } = ctx;
  const before = more && state.rows?.length ? state.rows.at(-1).id : '';
  try {
    const rows = await api(`/api/activity?limit=50${before ? '&before=' + before : ''}${state.who ? '&user_id=' + state.who : ''}`);
    state.rows = more ? state.rows.concat(rows) : rows; state.more = rows.length === 50;
  } catch { state.rows = state.rows || []; }
  state.loaded = true; ctx.rerender();
}
