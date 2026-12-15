import { SYNC_ENTITIES, ENTITIES } from '../../shared/schema.js';
import { html, raw, icon, fdate, fdatetime, toast, sheet, emptyState, promptSheet } from '../ui.js';
import { api } from '../store.js';
import { FILES, parseCSV, detectFile, guessMapping, buildImport } from '../zoho.js';
import { registerPasskey, applyTheme } from '../app.js';

const COMPANY = [['company_name', 'Trading name'], ['legal_name', 'Legal name'], ['gstin', 'GSTIN'], ['state', 'State'], ['address', 'Address'], ['phone', 'Phone'], ['email', 'Email'], ['upi_id', 'UPI ID'], ['bank_details', 'Bank details (printed on invoices)'], ['invoice_prefix', 'Invoice prefix'], ['member_prefix', 'Member ID prefix'], ['invoice_due_days', 'Invoice due in (days)']];

function zohoSheet(ctx) {
  const { store } = ctx;
  const files = []; // { name, headers, rows, type, map }
  let result = null; let busy = false;
  const plans = store.all('plans').filter(p => !p.deleted);
  const accounts = store.all('accounts').filter(a => !a.deleted);
  const s = sheet({
    title: 'Import from Zoho Books', wide: true,
    body: html`<div class="stack" style="gap:14px">
      <div class="small"><b>1. Export from Zoho Books</b> (on a laptop): open each list below, click the <b>⋯</b> menu at the top right → <b>Export</b> → choose <b>CSV</b> → Export. Pick "All" for the date range.
        <ul class="small" style="margin:6px 0 0 18px;padding:0">${Object.values(FILES).map(f => html`<li><b>${f.zoho}</b></li>`)}</ul>
        <div class="tiny muted" style="margin-top:6px">Or Settings → Data Backup in Zoho gives all of them in one ZIP; unzip it first. Any file can be left out.</div></div>
      <div class="field"><label><b>2. Choose the CSV files</b> (you can pick several at once)</label><input class="input" type="file" accept=".csv,text/csv" multiple data-files></div>
      <div data-filelist></div>
      <div class="form-grid">
        <div class="field"><label>Plan for imported members</label><select class="input" data-plan>${plans.map(p => html`<option value="${p.id}">${p.name} · ₹${p.price}/${p.billing_cycle}</option>`)}<option value="">New plan "Imported from Zoho" (₹0 — set prices later)</option></select></div>
        <div class="field"><label>Money account when Zoho doesn't say</label><select class="input" data-acc>${accounts.map(a => html`<option value="${a.id}">${a.name}</option>`)}<option value="">New account "Bank"</option></select></div>
        <label class="check full"><input type="checkbox" data-paid checked><span>If no payments file is chosen, record invoices that are paid in Zoho as paid</span></label>
      </div>
      <div data-preview></div></div>`,
    footer: html`<button class="btn" data-x>Close</button><button class="btn primary" data-run disabled>Import</button>`,
  });
  const q = x => s.el.querySelector(x);
  q('[data-x]').onclick = () => s.close();
  const chosen = () => {
    const out = {};
    for (const f of files) if (f.type && !out[f.type]) out[f.type] = { rows: f.rows, map: f.map };
    return out;
  };
  const renderFiles = () => {
    q('[data-filelist]').innerHTML = files.map((f, i) => {
      const spec = f.type && FILES[f.type];
      const missing = spec ? spec.fields.filter(x => x.req && !f.map[x.k]) : [];
      return html`<div class="card" style="padding:12px 14px;margin-bottom:8px"><div class="row" style="gap:8px;flex-wrap:wrap"><div class="grow"><b class="small">${f.name}</b><div class="tiny muted">${f.rows.length} rows</div></div>
        <select class="input" style="width:auto" data-type="${i}"><option value="">Don't import</option>${Object.entries(FILES).map(([k, v]) => html`<option value="${k}" ${f.type === k ? raw('selected') : ''}>${v.label}</option>`)}</select></div>
        ${missing.length ? html`<div class="small danger-text" style="margin-top:6px">Couldn't find: ${missing.map(x => x.label).join(', ')} — pick the column below.</div>` : ''}
        ${spec ? html`<details ${missing.length ? raw('open') : ''} style="margin-top:6px"><summary class="tiny muted" style="cursor:pointer;min-height:32px;display:flex;align-items:center">Columns used</summary><div class="form-grid" style="margin-top:6px">${spec.fields.map(x => html`<div class="field"><label class="tiny">${x.label}${x.req ? ' *' : ''}</label><select class="input" data-map="${i}" data-k="${x.k}"><option value="">—</option>${f.headers.map(h => html`<option ${f.map[x.k] === h ? raw('selected') : ''}>${h}</option>`)}</select></div>`)}</div></details>` : ''}</div>`.s;
    }).join('');
  };
  const preview = async () => {
    const box = q('[data-preview]'); result = null; q('[data-run]').disabled = true;
    const ch = chosen();
    if (!Object.keys(ch).length) { box.innerHTML = ''; return; }
    for (const f of files) if (f.type && FILES[f.type].fields.some(x => x.req && !f.map[x.k])) { box.innerHTML = html`<div class="small muted">Pick the missing columns above to continue.</div>`.s; return; }
    try {
      result = await buildImport(ch, store, { planId: q('[data-plan]').value || null, accountId: q('[data-acc]').value || null, paidFromStatus: q('[data-paid]').checked });
    } catch (e) { box.innerHTML = html`<div class="small danger-text">Could not read the files: ${e.message}</div>`.s; return; }
    const c = result.counts;
    const sample = result.ops.filter(o => o.entity === 'invoices').slice(0, 3);
    box.innerHTML = html`<div class="card" style="padding:14px"><h3 style="margin-bottom:8px">${icon('check')} Ready to import</h3>
      <div class="kpis" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px">${[['Members', `${c.members}`, `${c.active} active`], ['Invoices', c.invoices], ['Payments', c.payments], ['Expenses', c.expenses]].map(([l, v, sub]) => html`<div><div class="tiny muted">${l}</div><div style="font-size:22px;font-weight:700" class="num">${v}</div>${sub ? html`<div class="tiny muted">${sub}</div>` : ''}</div>`)}</div>
      ${sample.length ? html`<div class="tiny muted" style="margin-top:10px">Example: ${sample.map(o => `${o.data.number} · ${o.data.issue_date} · ${o.data.items.length} line(s) · GST ${o.data.gst_rate}%`).join('  |  ')}</div>` : ''}
      ${result.warn.length ? html`<ul class="small" style="margin:10px 0 0 18px;padding:0">${result.warn.map(w => html`<li>${w}</li>`)}</ul>` : ''}
      <div class="tiny muted" style="margin-top:10px">Members get the chosen plan and price; check each one's plan, seat and price afterwards. Automatic invoicing will be switched off so old months aren't billed twice — turn it back on in Settings when ready. A backup is taken first.</div></div>`.s;
    q('[data-run]').disabled = !result.ops.length;
  };
  q('[data-files]').onchange = async e => {
    for (const file of e.target.files) {
      if (file.size > 20 * 1024 * 1024) { toast(`${file.name} is too large`, { error: true }); continue; }
      const { headers, rows } = parseCSV(await file.text());
      const type = detectFile(headers);
      files.push({ name: file.name, headers, rows, type, map: type ? guessMapping(type, headers) : {} });
    }
    e.target.value = '';
    renderFiles(); preview();
  };
  s.el.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.type !== undefined) { const f = files[+t.dataset.type]; f.type = t.value || null; f.map = f.type ? guessMapping(f.type, f.headers) : {}; renderFiles(); }
    else if (t.dataset.map !== undefined) files[+t.dataset.map].map[t.dataset.k] = t.value || undefined;
    else if (!t.matches('[data-plan],[data-acc],[data-paid]')) return;
    if (t.dataset.map !== undefined) renderFiles();
    preview();
  });
  q('[data-run]').onclick = async () => {
    if (!result || busy) return;
    if (!store.online) return toast('You need to be online to import', { error: true });
    busy = true; q('[data-run]').disabled = true; q('[data-x]').disabled = true;
    const ORDER = ['plans', 'accounts', 'members', 'invoices', 'payments', 'transactions'];
    const ops = result.ops.slice().sort((a, b) => ORDER.indexOf(a.entity) - ORDER.indexOf(b.entity));
    const totals = { created: {}, skipped: 0 }; const errors = [];
    const box = q('[data-preview]'); const CH = 150;
    const autoOff = ops.some(o => o.entity === 'members' && o.data.status === 'active' && o.data.price > 0) && store.settings.auto_invoice !== false;
    try {
      await store.sync();
      for (let i = 0; i < ops.length; i += CH) {
        box.innerHTML = html`<div class="card" style="padding:14px"><div class="small">Importing… ${Math.min(i, ops.length)} of ${ops.length}</div><div style="height:6px;border-radius:3px;background:var(--line);margin-top:8px;overflow:hidden"><div style="height:100%;width:${Math.round(i / ops.length * 100)}%;background:var(--text)"></div></div><div class="tiny muted" style="margin-top:6px">Keep this screen open.</div></div>`.s;
        const last = i + CH >= ops.length;
        const r = await api('/api/import', { method: 'POST', body: { ops: ops.slice(i, i + CH), first: i === 0, last: false, source: 'Zoho Books' } });
        for (const [k, n] of Object.entries(r.created)) totals.created[k] = (totals.created[k] || 0) + n;
        totals.skipped += r.skipped; errors.push(...r.errors);
        if (last) await api('/api/import', { method: 'POST', body: { ops: [], last: true, totals, source: 'Zoho Books', auto_invoice_off: autoOff } });
      }
      await store.sync();
      const t = totals.created;
      box.innerHTML = html`<div class="card" style="padding:14px"><h3>${icon('check')} Import finished</h3>
        <div class="small">Added ${t.members || 0} members, ${t.invoices || 0} invoices, ${t.payments || 0} payments, ${t.transactions || 0} expenses${t.accounts ? `, ${t.accounts} accounts` : ''}.${totals.skipped ? ` ${totals.skipped} were already there and were skipped.` : ''}</div>
        ${autoOff ? html`<div class="small" style="margin-top:6px">Automatic invoicing is now <b>off</b>. Check members' plans and prices, then switch it on in Settings → Company & invoices.</div>` : ''}
        ${errors.length ? html`<div class="small danger-text" style="margin-top:8px">${errors.length} record(s) could not be imported:</div><ul class="tiny" style="margin:4px 0 0 18px;padding:0">${errors.slice(0, 20).map(e => html`<li>${e.label}: ${e.error}</li>`)}</ul>` : ''}</div>`.s;
      toast('Zoho import finished');
    } catch (e) {
      box.innerHTML = html`<div class="small danger-text">Import stopped: ${e.message}. What was imported so far is saved; run the import again to continue — nothing is added twice.</div>`.s;
    } finally { busy = false; q('[data-x]').disabled = false; q('[data-run]').textContent = 'Done'; q('[data-run]').disabled = false; q('[data-run]').onclick = () => { s.close(); ctx.rerender(); }; }
  };
}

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
      ${store.canWrite() ? html`<div class="card"><h3>${icon('upload')} Import from Zoho Books</h3><div class="tiny muted" style="margin-bottom:10px">Bring in your customers, invoices, payments and expenses from Zoho Books CSV exports. Safe to run again — records already imported are skipped.</div><button class="btn" data-act="zoho">${icon('upload')} Import from Zoho</button></div>` : ''}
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
    zoho: (_el, ctx) => zohoSheet(ctx),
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
