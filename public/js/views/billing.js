import { todayIST, invoiceStatus, invoiceBalance, invoicePaid, ageingBuckets, daysBetween, sum } from '../../shared/logic.js';
import { html, icon, inr, fdate, pill, emptyState, toast, confirmSheet, fdatetime } from '../ui.js';
import { invoiceForm, paymentForm, docSheet, docHtml, printDoc, simpleForm, shareText } from '../forms.js';
import { api } from '../store.js';

const STATUSES = ['all', 'draft', 'sent', 'part-paid', 'overdue', 'paid', 'void'];

function invoicesTab(ctx) {
  const { store, state } = ctx; const T = todayIST();
  const pays = store.all('payments');
  const f = state.status || 'all';
  const q = (state.q || '').toLowerCase();
  const all = store.all('invoices').map(i => ({ i, st: invoiceStatus(i, pays, T) }));
  const counts = Object.fromEntries(STATUSES.map(s => [s, s === 'all' ? all.length : all.filter(x => x.st === s).length]));
  let rows = all.filter(x => f === 'all' || x.st === f);
  if (q) rows = rows.filter(x => [x.i.number, store.title('members', x.i.member_id)].some(v => v && v.toLowerCase().includes(q)));
  rows.sort((a, b) => b.i.issue_date.localeCompare(a.i.issue_date) || (b.i.number || '').localeCompare(a.i.number || ''));
  const outstanding = sum(all.filter(x => ['sent', 'part-paid', 'overdue'].includes(x.st)), x => invoiceBalance(x.i, pays));
  return html`<div class="kpis" style="margin-bottom:12px"><div class="card tight stat"><div class="label">Outstanding</div><div class="value">${inr(outstanding)}</div></div><div class="card tight stat"><div class="label">Overdue</div><div class="value ${counts.overdue ? 'danger-text' : ''}">${inr(sum(all.filter(x => x.st === 'overdue'), x => invoiceBalance(x.i, pays)))}</div><div class="foot">${counts.overdue} invoices</div></div>
      <div class="card tight stat"><div class="label">Billed this month</div><div class="value">${inr(sum(all.filter(x => x.i.issue_date.startsWith(T.slice(0, 7)) && !['void', 'draft'].includes(x.st)), x => x.i.total))}</div><div class="foot">incl. GST</div></div><div class="card tight stat"><div class="label">Collected this month</div><div class="value">${inr(sum(pays.filter(p => p.date.startsWith(T.slice(0, 7))), p => p.amount))}</div></div></div>
    <div class="chips">${STATUSES.map(s => html`<button class="chip ${f === s ? 'on' : ''}" data-act="status" data-v="${s}">${s === 'all' ? 'All' : s === 'part-paid' ? 'Part-paid' : s[0].toUpperCase() + s.slice(1)} <span class="n">${counts[s]}</span></button>`)}</div>
    <div class="page-head"><div class="search grow">${icon('search')}<input class="input" type="search" placeholder="Invoice number or member" data-model="q" value="${state.q || ''}"></div></div>
    <div class="card pad-0" style="padding:4px 14px">${rows.length ? html`<div class="list">${rows.slice(0, state.more ? 1000 : 60).map(({ i, st }) => html`<a class="li" href="#/billing/${i.id}"><div class="main"><div class="t">${store.title('members', i.member_id)}</div><div class="s">${i.number || 'Pending number'} · ${fdate(i.issue_date)} · due ${fdate(i.due_date)}</div></div><div class="end"><span class="money">${inr(i.total)}</span>${pill(st)}</div></a>`)}</div>${rows.length > 60 && !state.more ? html`<button class="btn block ghost" data-act="more">Show all ${rows.length}</button>` : ''}` : emptyState('No invoices', 'receipt')}</div>`;
}

function ageingTab(ctx) {
  const { store } = ctx; const T = todayIST(); const pays = store.all('payments');
  const b = ageingBuckets(store.snapshot(), T);
  const over = store.all('invoices').filter(i => ['overdue', 'part-paid', 'sent'].includes(invoiceStatus(i, pays, T)) && i.due_date < T && invoiceBalance(i, pays) > 0.5).sort((a, c) => a.due_date.localeCompare(c.due_date));
  const byMember = {};
  for (const i of over) (byMember[i.member_id] ||= []).push(i);
  const total = b['0–30'] + b['31–60'] + b['60+'];
  return html`<div class="grid md-3" style="margin-bottom:12px">${['0–30', '31–60', '60+'].map(k => html`<div class="card tight stat"><div class="label">${k} days overdue</div><div class="value ${k === '60+' && b[k] ? 'danger-text' : ''}">${inr(b[k])}</div><div class="progress" style="margin-top:10px"><i style="width:${total ? (b[k] / total) * 100 : 0}%"></i></div></div>`)}</div>
    <div class="card"><h3>Dues by member</h3>${Object.keys(byMember).length ? html`<div class="list">${Object.entries(byMember).map(([mid, list]) => { const due = sum(list, i => invoiceBalance(i, pays)); const oldest = daysBetween(list[0].due_date, T); return html`<a class="li" href="#/members/${mid}"><div class="main"><div class="t">${store.title('members', mid)}</div><div class="s">${list.length} invoice${list.length > 1 ? 's' : ''} · oldest ${oldest} days</div></div><div class="end"><span class="money">${inr(due)}</span>${pill(oldest > 60 ? 'overdue' : 'pending', oldest > 60 ? '60+ days' : oldest > 30 ? '31–60' : '0–30')}</div></a>`; })}</div>` : emptyState('No overdue dues', 'receipt')}</div>`;
}

function depositsTab(ctx) {
  const { store } = ctx;
  const deps = store.all('deposits').sort((a, b) => b.received_date.localeCompare(a.received_date));
  const held = deps.filter(d => d.status === 'held');
  return html`<div class="kpis" style="margin-bottom:12px"><div class="card tight stat"><div class="label">Deposits held</div><div class="value">${inr(sum(held, d => d.amount))}</div><div class="foot">${held.length} members · a liability, not income</div></div><div class="card tight stat"><div class="label">Refunded</div><div class="value">${inr(sum(deps.filter(d => d.status === 'refunded'), d => d.refund_amount ?? d.amount))}</div></div></div>
    <div class="page-head"><div class="grow"></div>${store.canWrite() ? html`<button class="btn primary" data-act="adddep">${icon('plus')} Deposit</button>` : ''}</div>
    <div class="card pad-0" style="padding:4px 14px"><div class="list">${deps.map(d => html`<div class="li" data-act="dep" data-id="${d.id}"><div class="main"><div class="t">${store.title('members', d.member_id)}</div><div class="s">Received ${fdate(d.received_date)}${d.refund_date ? ' · refunded ' + fdate(d.refund_date) : ''}</div></div><div class="end"><span class="money">${inr(d.amount)}</span>${pill(d.status)}</div></div>`)}</div></div>`;
}

function paymentsTab(ctx) {
  const { store } = ctx;
  const pays = store.all('payments').slice().sort((a, b) => b.date.localeCompare(a.date));
  return html`<div class="page-head"><div class="grow"></div>${store.canWrite() ? html`<button class="btn primary" data-act="pay">${icon('plus')} Payment</button>` : ''}</div>
    <div class="card pad-0" style="padding:4px 14px"><div class="list">${pays.slice(0, 120).map(p => html`<div class="li" data-act="receipt" data-id="${p.id}"><div class="main"><div class="t">${p.member_id ? store.title('members', p.member_id) : p.reference || 'Walk-in'}</div><div class="s">${fdate(p.date)} · ${p.method.toUpperCase()} · ${p.invoice_id ? store.title('invoices', p.invoice_id) : p.category.replace('_', ' ')}${p.receipt_no ? ' · ' + p.receipt_no : ''}</div></div><div class="end"><span class="money">${inr(p.amount)}</span></div></div>`)}</div></div>`;
}

function detail(ctx, inv) {
  const { store } = ctx; const T = todayIST(); const pays = store.all('payments');
  const st = invoiceStatus(inv, pays, T);
  const list = pays.filter(p => p.invoice_id === inv.id).sort((a, b) => a.date.localeCompare(b.date));
  const bal = invoiceBalance(inv, pays);
  return html`<div class="page-head"><button class="btn sm ghost" data-go="#/billing">${icon('chevL')} Billing</button><div class="grow"></div>${pill(st)}</div>
    <div class="split"><div class="stack"><div class="card" style="padding:10px">${docHtml(store, 'invoice', inv)}</div></div>
    <div class="stack"><div class="card"><div class="stat"><div class="label">Balance due</div><div class="value lg">${inr(Math.max(0, bal))}</div><div class="foot">Total ${inr(inv.total)} · paid ${inr(invoicePaid(inv, pays))} · due ${fdate(inv.due_date)}</div></div>
      <div class="btns" style="margin-top:14px">${store.canWrite() && st !== 'paid' && st !== 'void' ? html`<button class="btn primary" data-act="payinv">${icon('receipt')} Record payment</button>` : ''}${store.canWrite() && inv.status === 'draft' ? html`<button class="btn" data-act="send">Mark as sent</button>` : ''}<button class="btn" data-act="share">${icon('wa')} Share</button><button class="btn" data-act="print">${icon('printer')} Print</button>
        ${store.canWrite() ? html`<button class="btn" data-act="editinv">${icon('edit')} Edit</button>${st !== 'void' && !list.length ? html`<button class="btn danger" data-act="void">Void</button>` : ''}` : ''}</div></div>
      <div class="card"><h3>Payments</h3>${list.length ? html`<div class="list">${list.map(p => html`<div class="li" data-act="receipt" data-id="${p.id}"><div class="main"><div class="t money">${inr(p.amount)}</div><div class="s">${fdate(p.date)} · ${p.method.toUpperCase()}${p.reference ? ' · ' + p.reference : ''}</div></div><div class="end">${pill('paid', 'Receipt')}</div></div>`)}</div>` : emptyState('No payments yet', 'receipt')}</div>
      <div class="card"><h3>Member</h3><a class="li" href="#/members/${inv.member_id}"><div class="main"><div class="t">${store.title('members', inv.member_id)}</div></div>${icon('chevR')}</a></div></div></div>`;
}

export default {
  title: ctx => (ctx.params[0] ? `Invoice ${ctx.store.title('invoices', ctx.params[0])}` : 'Billing'),
  render(ctx) {
    if (ctx.params[0]) { const inv = ctx.store.get('invoices', ctx.params[0]); return inv && !inv.deleted ? detail(ctx, inv) : emptyState('Invoice not found', 'receipt'); }
    const tab = ctx.state.tab || 'invoices';
    return html`<div class="page-head"><div class="tabs grow" style="margin:0">${[['invoices', 'Invoices'], ['ageing', 'Dues ageing'], ['payments', 'Payments'], ['deposits', 'Deposits']].map(([k, l]) => html`<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`)}</div></div>
      ${tab === 'invoices' && ctx.store.canWrite() ? html`<div class="btns" style="margin-bottom:12px"><button class="btn primary" data-act="new">${icon('plus')} Invoice</button><button class="btn" data-act="generate">${icon('refresh')} Generate due invoices</button></div>` : ''}
      ${tab === 'invoices' ? invoicesTab(ctx) : tab === 'ageing' ? ageingTab(ctx) : tab === 'deposits' ? depositsTab(ctx) : paymentsTab(ctx)}`;
  },
  actions: {
    tab: (el, ctx) => { ctx.state.tab = el.dataset.v; ctx.rerender(); },
    status: (el, ctx) => { ctx.state.status = el.dataset.v; ctx.rerender(); },
    more: (_el, ctx) => { ctx.state.more = true; ctx.rerender(); },
    new: (_el, ctx) => invoiceForm(ctx.store),
    generate: async (_el, ctx) => {
      try { const r = await api('/api/billing/generate', { method: 'POST', body: {} }); await ctx.store.sync(); toast(r.created ? `Created ${r.created} invoice${r.created > 1 ? 's' : ''}` : 'All memberships are already invoiced'); }
      catch (e) { toast(e.status ? e.message : 'Needs a connection — try again when online', { error: true }); }
    },
    pay: (_el, ctx) => paymentForm(ctx.store),
    payinv: (_el, ctx) => paymentForm(ctx.store, { invoice: ctx.store.get('invoices', ctx.params[0]) }),
    receipt: (el, ctx) => docSheet(ctx.store, 'receipt', ctx.store.get('payments', el.dataset.id)),
    adddep: (_el, ctx) => simpleForm(ctx.store, 'deposits', null, { received_date: todayIST(), account_id: ctx.store.all('accounts')[0]?.id }),
    dep: (el, ctx) => simpleForm(ctx.store, 'deposits', ctx.store.get('deposits', el.dataset.id)),
    editinv: (_el, ctx) => invoiceForm(ctx.store, ctx.store.get('invoices', ctx.params[0])),
    send: async (_el, ctx) => { const inv = ctx.store.get('invoices', ctx.params[0]); await ctx.store.save('invoices', { status: 'sent' }, inv); toast('Marked as sent'); docSheet(ctx.store, 'invoice', ctx.store.get('invoices', inv.id)); },
    share: (_el, ctx) => docSheet(ctx.store, 'invoice', ctx.store.get('invoices', ctx.params[0])),
    print: (_el, ctx) => { const inv = ctx.store.get('invoices', ctx.params[0]); printDoc(`Invoice ${inv.number}`, docHtml(ctx.store, 'invoice', inv).s); },
    void: async (_el, ctx) => {
      const inv = ctx.store.get('invoices', ctx.params[0]);
      if (!(await confirmSheet('Void this invoice?', 'It stays on record but no longer counts as revenue or dues.', 'Void invoice', true))) return;
      const prev = inv.status; await ctx.store.save('invoices', { status: 'void' }, inv);
      toast('Invoice voided', { undo: () => ctx.store.save('invoices', { status: prev }, ctx.store.get('invoices', inv.id)) });
    },
  },
};
