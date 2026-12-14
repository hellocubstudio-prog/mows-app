// Entity forms with custom editors. All saves go through store.save (validated locally + on the server).
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, optionLabel, PLAN_TYPE_LABELS } from '../shared/schema.js';
import { todayIST, nowTimeIST, invoiceTotals, invoiceBalance, invoiceStatus, addDays, creditsLeft, monthKey, bookingHours } from '../shared/logic.js';
import { html, raw, icon, formSheet, toast, inr, inrExact, fdate, esc, sheet } from './ui.js';

// ---------- list editors for json fields ----------
function listEditor(items, { placeholder = 'Add item', withDone = true } = {}) {
  const row = it => html`<div class="row le-row">${withDone ? html`<input type="checkbox" class="le-done" ${it.done ? raw('checked') : ''} style="width:22px;height:22px;accent-color:var(--solid)">` : ''}<input class="input le-text" value="${it.text || ''}" placeholder="${placeholder}" maxlength="200"><button type="button" class="icon-btn le-del" aria-label="Remove">${icon('x')}</button></div>`;
  return html`<div class="lines le" data-with-done="${withDone ? 1 : 0}" data-ph="${placeholder}">${(items || []).map(row)}</div><button type="button" class="btn sm le-add" style="margin-top:8px">${icon('plus')} Add</button>`;
}
function readList(box) {
  return [...box.querySelectorAll('.le-row')].map(r => ({ text: r.querySelector('.le-text').value.trim(), ...(r.querySelector('.le-done') ? { done: r.querySelector('.le-done').checked } : {}) })).filter(x => x.text);
}
function wireListEditors(root) {
  root.addEventListener('click', e => {
    const add = e.target.closest('.le-add');
    if (add) {
      const box = add.previousElementSibling;
      const div = document.createElement('div');
      div.innerHTML = html`<div class="row le-row">${box.dataset.withDone === '1' ? html`<input type="checkbox" class="le-done" style="width:22px;height:22px;accent-color:var(--solid)">` : ''}<input class="input le-text" placeholder="${box.dataset.ph}" maxlength="200"><button type="button" class="icon-btn le-del" aria-label="Remove">${icon('x')}</button></div>`.s;
      box.appendChild(div.firstElementChild); box.lastElementChild.querySelector('.le-text').focus();
    }
    const del = e.target.closest('.le-del'); if (del) del.closest('.le-row').remove();
  });
}
const listField = (opts) => ({ render: v => listEditor(v, opts), read: box => readList(box) });

// ---------- members ----------
export function memberForm(store, rec = null, values = {}) {
  return formSheet('members', {
    store, record: rec, values, wide: true,
    fields: ['name', 'company', 'phone', 'email', 'plan_id', 'space_id', 'team_size', 'billing_cycle', 'price', 'deposit', 'credit_hours', 'start_date', 'end_date', 'status', 'gstin', 'member_code', 'notes'],
    values: { start_date: todayIST(), ...values },
    onMount(s, form) {
      form.elements.plan_id.addEventListener('change', () => {
        const p = store.get('plans', form.elements.plan_id.value); if (!p) return;
        const team = Number(form.elements.team_size.value) || p.team_size || 1;
        if (p.type === 'private_cabin') form.elements.team_size.value = team;
        form.elements.billing_cycle.value = p.billing_cycle;
        form.elements.price.value = p.type === 'private_cabin' ? p.price * team : p.price;
        form.elements.credit_hours.value = p.credit_hours || 0;
      });
      // only offer seats that are free
      const sel = form.elements.space_id; const cur = rec?.space_id;
      const held = new Set(store.all('members').filter(m => m.space_id && m.status !== 'ended' && m.id !== rec?.id).map(m => m.space_id));
      [...sel.options].forEach(o => { if (o.value && held.has(o.value) && o.value !== cur) { o.disabled = true; o.textContent += ' — taken'; } const sp = store.get('spaces', o.value); if (sp?.kind === 'meeting_room') o.remove(); });
      if (!rec) form.elements.member_code.placeholder = 'Auto (e.g. CW-0022)';
    },
  });
}

// ---------- bookings ----------
export function bookingForm(store, rec = null, values = {}) {
  const kind = rec?.kind || values.kind || 'meeting_room';
  const fields = kind === 'meeting_room'
    ? ['kind', 'space_id', 'date', 'start_time', 'end_time', 'member_id', 'guest_name', 'guest_phone', 'title', 'status', 'notes']
    : ['kind', 'date', 'space_id', 'member_id', 'guest_name', 'guest_phone', 'status', 'notes'];
  const s = formSheet('bookings', {
    store, record: rec, fields, edits: rec ? values : undefined, required: kind === 'meeting_room' ? ['space_id', 'start_time', 'end_time'] : [], title: rec ? 'Edit booking' : kind === 'meeting_room' ? 'Book a meeting room' : 'New day pass / walk-in',
    values: { date: todayIST(), start_time: nextSlot(), end_time: nextSlot(60), ...values, kind },
    after: html`<div class="full banner" data-preview>${icon('spark')}<span class="grow">—</span></div>`,
    onMount(sh, form) {
      const sel = form.elements.space_id;
      [...sel.options].forEach(o => { const sp = store.get('spaces', o.value); if (!o.value) return; if ((kind === 'meeting_room') !== (sp?.kind === 'meeting_room')) o.remove(); });
      form.elements.kind.addEventListener('change', () => { sh.close(); bookingForm(store, rec, { ...collectQuick(form), kind: form.elements.kind.value }); });
      const preview = () => {
        const b = collectQuick(form); const box = form.querySelector('[data-preview] span');
        if (kind !== 'meeting_room') { const dp = store.all('plans').find(p => p.type === 'day_pass'); box.textContent = b.member_id ? 'Members on desk plans use their plan; others pay the day-pass price.' : `Walk-in day pass: ${inr(dp?.price || 0)} + GST`; return; }
        const hours = bookingHours(b); const room = store.get('spaces', b.space_id); const m = store.get('members', b.member_id);
        if (!hours || !room) { box.textContent = 'Pick a room and time to see credits and charges.'; return; }
        const left = m ? creditsLeft(m, store.all('bookings'), monthKey(b.date || todayIST()), rec?.id) : 0;
        const used = Math.min(hours, left);
        box.textContent = `${hours} h · ${m ? `${used} h from ${m.name.split(' ')[0]}'s credits (${left} h left this month)` : 'walk-in'}${hours - used > 0 ? ` · ${inr((hours - used) * (room.price || 0))} chargeable` : ' · no charge'}`;
      };
      form.addEventListener('input', preview); form.addEventListener('change', preview); preview();
    },
  });
  return s;
}
function collectQuick(form) { const o = {}; for (const el of form.elements) if (el.name) o[el.name] = el.type === 'checkbox' ? el.checked : el.value || null; return o; }
function nextSlot(add = 0) { const [h, m] = nowTimeIST().split(':').map(Number); let t = h * 60 + m; t = Math.ceil(t / 30) * 30 + add; t = Math.min(t, 22 * 60 + 30); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; }

// ---------- leads ----------
export function leadForm(store, rec = null, values = {}) {
  return formSheet('leads', {
    store, record: rec, wide: true, values: { assigned_to: store.me?.id, next_follow_up: todayIST(), ...values },
    fields: ['name', 'company', 'phone', 'email', 'team_size', 'plan_interest', 'budget', 'source', 'stage', 'lost_reason', 'assigned_to', 'next_follow_up', 'notes'],
  });
}
// Won lead → member in one tap (prefilled member form; on save the lead is marked won and linked).
export function convertLead(store, lead) {
  const plan = store.all('plans').find(p => p.type === lead.plan_interest) || store.all('plans').find(p => p.type === 'dedicated_desk');
  const team = lead.team_size || 1;
  const s = memberForm(store, null, {
    name: lead.name, company: lead.company, phone: lead.phone, email: lead.email, plan_id: plan?.id, team_size: team,
    billing_cycle: plan?.billing_cycle || 'monthly', price: plan ? (plan.type === 'private_cabin' ? plan.price * team : plan.price) : null,
    credit_hours: plan?.credit_hours || 0, deposit: plan && ['dedicated_desk', 'private_cabin'].includes(plan.type) ? (plan.type === 'private_cabin' ? plan.price * team : plan.price) : 0,
    notes: lead.notes ? `From lead: ${lead.notes}` : 'Converted from lead',
  });
  s.el.querySelector('h2').textContent = `Convert ${lead.name} to member`;
  const btn = s.el.querySelector('[data-save]');
  btn.textContent = 'Create member';
  const orig = btn.onclick;
  btn.onclick = async () => {
    const before = new Set(store.all('members').map(m => m.id));
    await orig();
    const m = store.all('members').find(x => !before.has(x.id));
    if (m) { await store.save('leads', { stage: 'won', member_id: m.id, next_follow_up: null }, lead); toast(`${lead.name} is now a member`); location.hash = `#/members/${m.id}`; }
  };
  return s;
}

// ---------- invoices ----------
function itemsEditor(items) {
  const row = it => html`<div class="line-item"><input class="input it-desc" value="${it.desc || ''}" placeholder="Description"><input class="input it-qty num" inputmode="decimal" value="${it.qty ?? 1}"><input class="input it-rate num" inputmode="decimal" value="${it.rate ?? ''}" placeholder="Rate"><button type="button" class="icon-btn it-del" aria-label="Remove">${icon('x')}</button></div>`;
  return html`<div class="lines items">${(items?.length ? items : [{ qty: 1 }]).map(row)}</div><button type="button" class="btn sm it-add" style="margin-top:8px">${icon('plus')} Line</button><div class="kv small" style="margin-top:12px" data-totals></div>`;
}
const readItems = box => [...box.querySelectorAll('.line-item')].map(r => ({ desc: r.querySelector('.it-desc').value.trim(), qty: Number(r.querySelector('.it-qty').value) || 0, rate: Number(String(r.querySelector('.it-rate').value).replace(/[,₹\s]/g, '')) || 0 })).filter(i => i.desc || i.rate);
export function invoiceForm(store, rec = null, values = {}) {
  const T = todayIST();
  return formSheet('invoices', {
    store, record: rec, wide: true,
    values: { issue_date: T, due_date: addDays(T, store.settings.invoice_due_days ?? 7), gst_rate: 18, status: 'draft', ...values },
    fields: ['member_id', 'issue_date', 'due_date', 'period_start', 'period_end', 'items', 'gst_rate', 'status', 'notes'],
    customFields: { items: { render: v => itemsEditor(v), read: box => readItems(box) } },
    onMount(s, form) {
      const box = form.querySelector('[data-f="items"]');
      const totals = () => {
        const t = invoiceTotals(readItems(box), Number(form.elements.gst_rate.value) || 0);
        box.querySelector('[data-totals]').innerHTML = html`<dt>Subtotal</dt><dd class="money">${inrExact(t.subtotal)}</dd><dt>GST ${form.elements.gst_rate.value || 0}% (CGST + SGST)</dt><dd class="money">${inrExact(t.gst)}</dd><dt><b>Total</b></dt><dd class="money"><b>${inrExact(t.total)}</b></dd>`.s;
      };
      box.addEventListener('click', e => {
        if (e.target.closest('.it-add')) { const d = document.createElement('div'); d.innerHTML = html`<div class="line-item"><input class="input it-desc" placeholder="Description"><input class="input it-qty num" inputmode="decimal" value="1"><input class="input it-rate num" inputmode="decimal" placeholder="Rate"><button type="button" class="icon-btn it-del" aria-label="Remove">${icon('x')}</button></div>`.s; box.querySelector('.items').appendChild(d.firstElementChild); totals(); }
        if (e.target.closest('.it-del')) { e.target.closest('.line-item').remove(); totals(); }
      });
      form.addEventListener('input', totals); totals();
      form.elements.member_id.addEventListener('change', () => {
        const m = store.get('members', form.elements.member_id.value); const first = box.querySelector('.line-item');
        if (m && first && !first.querySelector('.it-desc').value) { const p = store.get('plans', m.plan_id); first.querySelector('.it-desc').value = `${p?.name || 'Membership'} (${m.billing_cycle})`; first.querySelector('.it-rate').value = m.price; totals(); }
      });
    },
  });
}

// ---------- payments ----------
export function paymentForm(store, { invoice = null, member = null, rec = null } = {}) {
  const open = store.all('invoices').filter(i => ['sent', 'overdue', 'part-paid'].includes(invoiceStatus(i, store.all('payments'), todayIST())));
  const acc = store.all('accounts');
  const defaultAcc = m => (acc.find(a => a.type === (m === 'cash' ? 'cash' : m === 'upi' ? 'upi' : 'bank')) || acc[0])?.id;
  const inv = invoice || (member ? open.find(i => i.member_id === member.id) : null);
  return formSheet('payments', {
    store, record: rec, title: rec ? 'Edit payment' : 'Record payment',
    values: { date: todayIST(), method: 'upi', account_id: defaultAcc('upi'), invoice_id: inv?.id, member_id: inv?.member_id || member?.id, amount: inv ? invoiceBalance(inv, store.all('payments')) : null, category: inv ? 'membership' : 'day_pass' },
    fields: ['invoice_id', 'member_id', 'amount', 'date', 'method', 'account_id', 'category', 'reference', 'notes'],
    onMount(s, form) {
      const sel = form.elements.invoice_id;
      sel.innerHTML = html`<option value="">No invoice (day pass, walk-in…)</option>${open.concat(rec?.invoice_id && !open.some(i => i.id === rec.invoice_id) ? [store.get('invoices', rec.invoice_id)] : []).filter(Boolean).map(i => html`<option value="${i.id}" ${i.id === (rec?.invoice_id || inv?.id) ? raw('selected') : ''}>${i.number || 'Pending'} · ${store.title('members', i.member_id)} · ${inr(invoiceBalance(i, store.all('payments')))} due</option>`)}`.s;
      sel.addEventListener('change', () => { const i = store.get('invoices', sel.value); if (i) { form.elements.amount.value = invoiceBalance(i, store.all('payments')); form.elements.member_id.value = i.member_id; form.elements.category.value = 'membership'; } });
      form.elements.method.addEventListener('change', () => { form.elements.account_id.value = defaultAcc(form.elements.method.value) || ''; });
    },
    onSaved: p => offerReceipt(store, p),
  });
}

// ---------- receipts & invoice documents ----------
export function docHtml(store, kind, rec) {
  const st = store.settings;
  const m = store.get('members', rec.member_id);
  const head = html`<div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap"><div><div style="font-size:20px;font-weight:700">${st.company_name || 'Cowork'}</div><div style="color:#555">${st.legal_name || ''}<br>${st.address || ''}${st.gstin ? html`<br>GSTIN: ${st.gstin}` : ''}</div></div><div style="text-align:right"><div style="font-size:18px;font-weight:700">${kind === 'invoice' ? 'TAX INVOICE' : 'PAYMENT RECEIPT'}</div><div>${kind === 'invoice' ? rec.number || 'Pending number' : rec.receipt_no || 'Pending number'}</div><div>${fdate(kind === 'invoice' ? rec.issue_date : rec.date)}</div></div></div>`;
  const to = html`<div style="margin-top:16px"><div style="color:#777;font-size:11px;text-transform:uppercase">Billed to</div><b>${m?.name || store.title('members', rec.member_id) || 'Walk-in'}</b>${m?.company ? html`<br>${m.company}` : ''}${m?.gstin ? html`<br>GSTIN: ${m.gstin}` : ''}${m?.email ? html`<br>${m.email}` : ''}</div>`;
  if (kind === 'invoice') {
    const paid = store.all('payments').filter(p => p.invoice_id === rec.id).reduce((a, p) => a + p.amount, 0);
    return html`<div class="invoice-doc">${head}${to}${rec.period_start ? html`<div style="margin-top:8px;color:#555">Period: ${fdate(rec.period_start)} – ${fdate(rec.period_end)} · Due ${fdate(rec.due_date)}</div>` : ''}
      <table><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>${(rec.items || []).map(i => html`<tr><td>${i.desc}</td><td class="r">${i.qty}</td><td class="r">${inrExact(i.rate)}</td><td class="r">${inrExact(i.qty * i.rate)}</td></tr>`)}</tbody></table>
      <table style="width:auto;margin-left:auto"><tbody><tr><td>Subtotal</td><td class="r">${inrExact(rec.subtotal)}</td></tr><tr><td>CGST ${(rec.gst_rate || 0) / 2}%</td><td class="r">${inrExact(rec.gst / 2)}</td></tr><tr><td>SGST ${(rec.gst_rate || 0) / 2}%</td><td class="r">${inrExact(rec.gst / 2)}</td></tr><tr><td><b>Total</b></td><td class="r"><b>${inrExact(rec.total)}</b></td></tr>${paid ? html`<tr><td>Paid</td><td class="r">${inrExact(paid)}</td></tr><tr><td><b>Balance</b></td><td class="r"><b>${inrExact(rec.total - paid)}</b></td></tr>` : ''}</tbody></table>
      <div style="margin-top:16px;color:#555;font-size:12px">${st.bank_details || ''}${st.upi_id ? html`<br>UPI: ${st.upi_id}` : ''}</div></div>`;
  }
  const inv = rec.invoice_id ? store.get('invoices', rec.invoice_id) : null;
  return html`<div class="invoice-doc">${head}${to}<table><tbody><tr><td>Amount received</td><td class="r"><b>${inrExact(rec.amount)}</b></td></tr><tr><td>Mode</td><td class="r">${optionLabel({}, rec.method).toUpperCase()}</td></tr>${rec.reference ? html`<tr><td>Reference</td><td class="r">${rec.reference}</td></tr>` : ''}<tr><td>Towards</td><td class="r">${inv ? `Invoice ${inv.number}` : optionLabel({}, rec.category)}</td></tr></tbody></table><div style="color:#555;font-size:12px">Thank you! This is a computer-generated receipt.</div></div>`;
}
export function printDoc(title, inner) {
  const css = 'body{font-family:Inter,system-ui,sans-serif;margin:24px;color:#0A0A0A;font-variant-numeric:tabular-nums}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{text-align:left;padding:8px 4px;border-bottom:1px solid #e5e5e5}.r{text-align:right}';
  const blob = new Blob([`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${inner}</body></html>`], { type: 'text/html' });
  const w = window.open(URL.createObjectURL(blob), '_blank');
  if (w) w.addEventListener('load', () => setTimeout(() => w.print(), 200));
}
export function shareText(store, kind, rec) {
  const m = store.get('members', rec.member_id);
  const st = store.settings;
  return kind === 'invoice'
    ? `Hi ${m?.name?.split(' ')[0] || ''}, invoice ${rec.number} from ${st.company_name} for ${inrExact(rec.total)} is due on ${fdate(rec.due_date)}.${st.upi_id ? ` UPI: ${st.upi_id}.` : ''} Thank you!`
    : `Hi ${m?.name?.split(' ')[0] || ''}, we received ${inrExact(rec.amount)} on ${fdate(rec.date)} (receipt ${rec.receipt_no || ''}). Thank you! — ${st.company_name}`;
}
export function docSheet(store, kind, rec) {
  const m = store.get('members', rec.member_id);
  const text = shareText(store, kind, rec);
  const phone = (m?.phone || '').replace(/[^\d]/g, '');
  const s = sheet({
    title: kind === 'invoice' ? `Invoice ${rec.number || ''}` : `Receipt ${rec.receipt_no || ''}`, wide: true,
    body: docHtml(store, kind, rec),
    footer: html`<button class="btn" data-print>${icon('printer')} Print / PDF</button>${phone ? html`<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${phone.length === 10 ? '91' + phone : phone}?text=${encodeURIComponent(text)}">${icon('wa')} WhatsApp</a>` : ''}${m?.email ? html`<a class="btn" href="mailto:${m.email}?subject=${encodeURIComponent((kind === 'invoice' ? 'Invoice ' + rec.number : 'Receipt ' + (rec.receipt_no || '')))}&body=${encodeURIComponent(text)}">${icon('mail')} Email</a>` : ''}`,
  });
  s.el.querySelector('[data-print]').onclick = () => printDoc(kind, docHtml(store, kind, rec).s);
  return s;
}
function offerReceipt(store, p) {
  toast('Payment recorded', { undo: null });
  setTimeout(() => { const cur = store.get('payments', p.id) || p; docSheet(store, 'receipt', cur); }, 150);
}

// ---------- money in/out ----------
export function txForm(store, rec = null, values = {}) {
  const type = rec?.type || values.type || 'expense';
  const cats = type === 'income' ? INCOME_CATEGORIES : type === 'transfer' ? ['transfer'] : EXPENSE_CATEGORIES;
  const s = formSheet('transactions', {
    store, record: rec, edits: rec ? values : undefined, title: rec ? `Edit ${type}` : type === 'expense' ? 'Add expense' : type === 'income' ? 'Add income' : 'Move money',
    values: { date: todayIST(), type, account_id: store.all('accounts').find(a => a.type === 'bank')?.id, category: cats[0], ...values },
    fields: type === 'transfer' ? ['type', 'amount', 'date', 'account_id', 'to_account_id', 'description'] : ['type', 'category', 'amount', 'date', 'account_id', 'vendor', 'description'],
    onMount(sh, form) {
      if (form.elements.category) {
        const cur = form.elements.category.value;
        form.elements.category.outerHTML = html`<select class="input" id="f_category" name="category">${cats.map(c => html`<option value="${c}" ${c === cur ? raw('selected') : ''}>${optionLabel({}, c)}</option>`)}</select>`.s;
      }
      form.elements.type.addEventListener('change', () => { sh.close(); txForm(store, rec, { ...collectQuick(form), type: form.elements.type.value, category: undefined }); });
    },
    beforeSave: d => { if (type === 'transfer') d.category = 'transfer'; },
  });
  return s;
}

// ---------- tasks ----------
export function taskForm(store, rec = null, values = {}) {
  const s = formSheet('tasks', {
    store, record: rec, values: { owner_id: store.me?.id, due_date: todayIST(), ...values },
    fields: ['title', 'status', 'owner_id', 'area', 'due_date', 'due_time', 'subtasks', 'notes'],
    customFields: { subtasks: listField({ placeholder: 'Subtask' }) },
  });
  wireListEditors(s.el);
  return s;
}

// ---------- events, meetings ----------
export function eventForm(store, rec = null, values = {}) {
  const s = formSheet('events', {
    store, record: rec, wide: true, values: { date: todayIST(), ...values },
    fields: ['title', 'date', 'start_time', 'end_time', 'location', 'capacity', 'fee', 'attendees', 'description'],
    customFields: { attendees: { render: v => listEditor((v || []).map(a => ({ text: a.name })), { placeholder: 'Attendee name', withDone: false }), read: box => readList(box).map(x => { const m = store.all('members').find(mm => mm.name.toLowerCase() === x.text.toLowerCase()); return { name: x.text, member_id: m?.id || null }; }) } },
  });
  wireListEditors(s.el);
  return s;
}
export function meetingForm(store, rec = null, values = {}) {
  const T = todayIST();
  const actionsEditor = acts => {
    const founders = store.options('founders');
    const row = a => html`<div class="act-row stack" style="padding:10px;border:1px solid var(--line);border-radius:14px"><input class="input a-text" value="${a.text || ''}" placeholder="Action item"><div class="row"><select class="input a-owner">${founders.map(f => html`<option value="${f.id}" ${f.id === a.owner_id ? raw('selected') : ''}>${f.label}</option>`)}</select><input class="input a-due" type="date" value="${a.due || ''}"><button type="button" class="icon-btn a-del">${icon('x')}</button></div><input type="hidden" class="a-task" value="${a.task_id || ''}"></div>`;
    return html`<div class="lines acts">${(acts || []).map(row)}</div><button type="button" class="btn sm a-add" style="margin-top:8px">${icon('plus')} Action item</button><template>${row({ owner_id: store.me?.id, due: addDays(T, 7) })}</template>`;
  };
  const s = formSheet('meetings', {
    store, record: rec, wide: true, values: { date: T, ...values },
    fields: ['title', 'date', 'agenda', 'notes', 'decisions', 'actions'],
    customFields: {
      decisions: { render: v => listEditor((v || []).map(d => ({ text: d.text })), { placeholder: 'Decision', withDone: false }), read: box => readList(box).map(x => ({ text: x.text, date: s?.el?.querySelector('[name=date]')?.value || T })) },
      actions: { render: v => actionsEditor(v), read: box => [...box.querySelectorAll('.act-row')].filter(r => !r.closest('template')).map(r => ({ text: r.querySelector('.a-text').value.trim(), owner_id: r.querySelector('.a-owner').value || null, due: r.querySelector('.a-due').value || null, task_id: r.querySelector('.a-task').value || null })).filter(a => a.text) },
    },
  });
  wireListEditors(s.el);
  s.el.addEventListener('click', e => {
    if (e.target.closest('.a-add')) { const box = e.target.closest('[data-f]'); box.querySelector('.acts').appendChild(box.querySelector('template').content.firstElementChild.cloneNode(true)); }
    if (e.target.closest('.a-del')) e.target.closest('.act-row').remove();
  });
  return s;
}

// Generic form for simpler entities.
export function simpleForm(store, entity, rec = null, values = {}, extra = {}) {
  return formSheet(entity, { store, record: rec, values, ...extra });
}

export const QUICK_ADD = [
  { key: 'member', label: 'Member', icon: 'users', open: s => memberForm(s) },
  { key: 'booking', label: 'Booking', icon: 'cal', open: s => bookingForm(s) },
  { key: 'walkin', label: 'Walk-in / day pass', icon: 'walk', open: s => bookingForm(s, null, { kind: 'day_pass' }) },
  { key: 'lead', label: 'Lead', icon: 'funnel', open: s => leadForm(s) },
  { key: 'payment', label: 'Payment', icon: 'receipt', open: s => paymentForm(s) },
  { key: 'expense', label: 'Expense', icon: 'wallet', open: s => txForm(s) },
  { key: 'task', label: 'Task', icon: 'checks', open: s => taskForm(s) },
];
export { PLAN_TYPE_LABELS };
