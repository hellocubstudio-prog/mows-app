import { todayIST, daysBetween } from '../../shared/logic.js';
import { html, raw, icon, fdate, pill, emptyState, toast, sheet, download, rel } from '../ui.js';
import { api } from '../store.js';

// Vault token lives only in memory and expires after 10 minutes.
let token = null, expires = 0, docs = null;
const CATS = ['lease', 'licence', 'agreement', 'kyc', 'tax', 'insurance', 'other'];
const LABEL = { lease: 'Lease', licence: 'Licences', agreement: 'Agreements', kyc: 'Member KYC', tax: 'Tax', insurance: 'Insurance', other: 'Other' };
const unlocked = () => token && Date.now() < expires;
const lock = () => { token = null; docs = null; };

async function load(ctx) {
  try { docs = await api('/api/vault/docs', { headers: { 'x-vault-token': token } }); }
  catch (e) { if (e.status === 423) lock(); toast(e.message, { error: true }); }
  ctx.rerender();
}

export default {
  title: 'Documents vault',
  render(ctx) {
    const { store, query } = ctx;
    if (!unlocked()) {
      lock();
      return html`<div class="card" style="max-width:420px;margin:24px auto;text-align:center"><div class="avatar solid" style="margin:4px auto 12px;width:56px;height:56px;border-radius:18px">${icon('lock')}</div><div class="display" style="font-size:20px">Vault is locked</div><p class="sec small">Lease, licences, agreements and member KYC. Enter the vault PIN (separate from your sign-in PIN).</p>
        <input class="input" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="••••••" style="text-align:center;letter-spacing:.5em;font-size:22px" data-vpin><div class="small danger-text" data-verr style="min-height:20px;margin-top:6px"></div><button class="btn primary block" data-act="unlock">Unlock</button>
        ${!store.online ? html`<div class="tiny muted" style="margin-top:10px">The vault needs a connection — files are never stored on the device.</div>` : ''}</div>`;
    }
    if (!docs) return html`<div class="muted">Loading…</div>`;
    const member = query.get('member');
    const T = todayIST();
    const list = member ? docs.filter(d => d.member_id === member) : docs;
    return html`<div class="page-head"><div class="grow sec small">${member ? html`KYC for <b>${store.title('members', member)}</b> · <a href="#/vault">show all</a>` : `${docs.length} documents`} · locks in ${Math.max(1, Math.round((expires - Date.now()) / 60000))} min</div>
        <button class="btn" data-act="lock">${icon('lock')} Lock</button>${store.canWrite() ? html`<button class="btn primary" data-act="upload">${icon('upload')} Upload</button>` : ''}</div>
      ${CATS.map(c => { const rows = list.filter(d => d.category === c); return rows.length ? html`<div class="card"><h3>${LABEL[c]} <span class="muted">${rows.length}</span></h3><div class="list">${rows.map(d => html`<div class="li"><div class="avatar sm">${icon('file')}</div><div class="main" data-act="open" data-id="${d.id}"><div class="t">${d.title}</div><div class="s">${d.file_name} · ${Math.max(1, Math.round(d.size / 1024))} KB · ${fdate(d.created_at.slice(0, 10))}${d.member_id ? ' · ' + store.title('members', d.member_id) : ''}</div></div><div class="end">${d.expires_on ? pill(d.expires_on < T ? 'overdue' : daysBetween(T, d.expires_on) < 60 ? 'pending' : 'active', d.expires_on < T ? 'Expired' : 'Exp. ' + fdate(d.expires_on)) : ''}${store.canWrite() ? html`<button class="icon-btn" data-act="del" data-id="${d.id}" aria-label="Delete">${icon('trash')}</button>` : ''}</div></div>`)}</div></div>` : ''; })}
      ${list.length ? '' : emptyState(member ? 'No KYC files for this member yet' : 'No documents yet', 'file')}`;
  },
  mount(el, ctx) {
    const inp = el.querySelector('[data-vpin]');
    if (inp) { inp.focus(); inp.addEventListener('keydown', e => { if (e.key === 'Enter') el.querySelector('[data-act=unlock]').click(); }); }
    if (unlocked() && !docs) load(ctx);
  },
  actions: {
    unlock: async (_el, ctx) => {
      const pin = document.querySelector('[data-vpin]').value;
      try { const r = await api('/api/auth/vault/unlock', { method: 'POST', body: { pin } }); token = r.token; expires = Date.now() + r.expires_in * 1000 - 5000; setTimeout(() => { lock(); ctx.rerender(); }, r.expires_in * 1000); load(ctx); }
      catch (e) { document.querySelector('[data-verr]').textContent = e.message || 'Needs a connection'; }
    },
    lock: (_el, ctx) => { lock(); ctx.rerender(); },
    open: async (el) => {
      const d = docs.find(x => x.id === el.dataset.id);
      try { const r = await api(`/api/vault/docs/${d.id}/file`, { headers: { 'x-vault-token': token }, raw: true }); download(await r.blob(), d.file_name); }
      catch (e) { toast(e.message, { error: true }); }
    },
    del: async (el, ctx) => {
      const d = docs.find(x => x.id === el.dataset.id);
      try {
        await api(`/api/vault/docs/${d.id}`, { method: 'DELETE', headers: { 'x-vault-token': token } });
        docs = docs.filter(x => x.id !== d.id); ctx.rerender();
        toast('Document deleted', { undo: async () => { await api(`/api/vault/docs/${d.id}/restore`, { method: 'POST', body: {}, headers: { 'x-vault-token': token } }); load(ctx); } });
      } catch (e) { toast(e.message, { error: true }); }
    },
    upload: (_el, ctx) => {
      const member = ctx.query.get('member');
      const s = sheet({
        title: 'Upload document',
        body: html`<div class="form-grid"><div class="field full"><label>File (PDF, image or Word · max 10 MB)</label><input class="input" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx" data-file></div>
          <div class="field full"><label>Title</label><input class="input" data-title maxlength="160"></div>
          <div class="field"><label>Category</label><select class="input" data-cat>${CATS.map(c => html`<option value="${c}" ${(member ? c === 'kyc' : c === 'agreement') ? raw('selected') : ''}>${LABEL[c]}</option>`)}</select></div>
          <div class="field"><label>Expires on <span class="muted">(optional)</span></label><input class="input" type="date" data-exp></div>
          <div class="field full"><label>Member <span class="muted">(for KYC)</span></label><select class="input" data-member><option value="">—</option>${ctx.store.options('members').map(o => html`<option value="${o.id}" ${o.id === member ? raw('selected') : ''}>${o.label}</option>`)}</select></div><div class="err full danger-text small" data-err></div></div>`,
        footer: html`<button class="btn" data-cancel>Cancel</button><button class="btn primary" data-go-up>Upload</button>`,
      });
      const $s = q => s.el.querySelector(q);
      $s('[data-file]').addEventListener('change', e => { const f = e.target.files[0]; if (f && !$s('[data-title]').value) $s('[data-title]').value = f.name.replace(/\.[^.]+$/, ''); });
      $s('[data-cancel]').onclick = () => s.close();
      $s('[data-go-up]').onclick = async () => {
        const f = $s('[data-file]').files[0];
        if (!f) return ($s('[data-err]').textContent = 'Choose a file');
        if (f.size > 10 * 1024 * 1024) return ($s('[data-err]').textContent = 'File is larger than 10 MB');
        const data = await new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(f); });
        const mime = f.type || (/\.heic$/i.test(f.name) ? 'image/heic' : '');
        try {
          await api('/api/vault/docs', { method: 'POST', headers: { 'x-vault-token': token }, body: { title: $s('[data-title]').value, category: $s('[data-cat]').value, member_id: $s('[data-member]').value || null, expires_on: $s('[data-exp]').value || null, file_name: f.name, mime, data } });
          s.close(); toast('Uploaded'); load(ctx);
        } catch (e) { $s('[data-err]').textContent = e.data?.errors ? Object.values(e.data.errors).join(' ') : e.message; }
      };
    },
  },
};
