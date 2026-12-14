import { todayIST, memberAlerts, nextRenewal, invoiceStatus, invoiceBalance, creditsLeft, monthKey, sum, invoicePaid } from '../../shared/logic.js';
import { PLAN_TYPE_LABELS, optionLabel } from '../../shared/schema.js';
import { html, icon, inr, fdate, pill, emptyState, initials, toast, fdatetime } from '../ui.js';
import { memberForm, paymentForm, invoiceForm, bookingForm, simpleForm, docSheet } from '../forms.js';
import { api } from '../store.js';

function listView(ctx) {
  const { store, state } = ctx;
  const T = todayIST();
  const tab = state.tab || 'active';
  const q = (state.q || '').toLowerCase();
  const all = store.all('members');
  const counts = { all: all.length, active: 0, paused: 0, ended: 0 };
  all.forEach(m => { counts[m.status]++; });
  const alertsOf = new Map(all.map(m => [m.id, memberAlerts(m, T)]));
  let rows = all.filter(m => tab === 'all' || m.status === tab);
  if (state.alert === 'ends') rows = rows.filter(m => alertsOf.get(m.id).some(a => a.kind === 'ends'));
  if (state.alert === 'renewal') rows = rows.filter(m => alertsOf.get(m.id).some(a => a.kind === 'renewal'));
  if (q) rows = rows.filter(m => [m.name, m.company, m.member_code, m.phone, m.email].some(v => v && v.toLowerCase().includes(q)));
  rows.sort((a, b) => a.name.localeCompare(b.name));
  const endsN = all.filter(m => alertsOf.get(m.id).some(a => a.kind === 'ends')).length;
  const renN = all.filter(m => alertsOf.get(m.id).some(a => a.kind === 'renewal')).length;
  return html`
    <div class="tabs">${['all', 'active', 'paused', 'ended'].map(t => html`<button class="${tab === t ? 'on' : ''}" data-act="tab" data-v="${t}">${optionLabel(null, t)} <span class="n">${counts[t]}</span></button>`)}</div>
    <div class="page-head"><div class="search grow">${icon('search')}<input class="input" type="search" placeholder="Search name, company, ID, phone" data-model="q" value="${state.q || ''}"></div>
      ${store.canWrite() ? html`<button class="btn primary" data-act="add">${icon('plus')} Member</button>` : ''}</div>
    <div class="chips"><button class="chip ${state.alert === 'ends' ? 'on' : ''}" data-act="alert" data-v="ends">Ending soon <span class="n">${endsN}</span></button><button class="chip ${state.alert === 'renewal' ? 'on' : ''}" data-act="alert" data-v="renewal">Renewal due <span class="n">${renN}</span></button>
      <a class="chip" href="#/spaces?tab=plans">Plans</a></div>
    <div class="card pad-0" style="padding:4px 14px">${rows.length ? html`<div class="list">${rows.map(m => {
      const plan = store.get('plans', m.plan_id); const al = alertsOf.get(m.id);
      return html`<a class="li" href="#/members/${m.id}"><div class="avatar">${initials(m.name)}</div><div class="main"><div class="t">${m.name}</div><div class="s">${[m.member_code, plan?.name, m.space_id ? store.title('spaces', m.space_id).split(' ·')[0] : null, m.company].filter(Boolean).join(' · ')}</div>
        ${al.length ? html`<div class="row wrap" style="gap:6px;margin-top:6px">${al.map(a => pill(a.kind === 'ended' || (a.kind === 'ends' && a.days <= 3) ? 'overdue' : a.kind === 'renewal' ? 'pending' : 'reserved', a.text))}</div>` : ''}</div>
        <div class="end"><span class="money">${inr(m.price)}</span><span class="tiny muted">${m.billing_cycle}</span>${pill(m.status)}</div></a>`;
    })}</div>` : emptyState('No members match', 'users')}</div>`;
}

function detailView(ctx, m) {
  const { store } = ctx;
  const T = todayIST();
  const plan = store.get('plans', m.plan_id);
  const payments = store.all('payments');
  const invoices = store.all('invoices').filter(i => i.member_id === m.id).sort((a, b) => b.issue_date.localeCompare(a.issue_date));
  const pays = payments.filter(p => p.member_id === m.id).sort((a, b) => b.date.localeCompare(a.date));
  const due = sum(invoices.filter(i => ['sent', 'overdue', 'part-paid'].includes(invoiceStatus(i, payments, T))), i => invoiceBalance(i, payments));
  const deposits = store.all('deposits').filter(d => d.member_id === m.id);
  const bookings = store.all('bookings').filter(b => b.member_id === m.id && b.status === 'confirmed').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const alerts = memberAlerts(m, T);
  const renewal = nextRenewal(m, T);
  const credits = creditsLeft(m, store.all('bookings'), monthKey(T));
  const visits = store.all('checkins').filter(c => c.member_id === m.id && c.date.startsWith(monthKey(T))).length;
  const phone = (m.phone || '').replace(/[^\d]/g, '');
  return html`
    <div class="page-head"><button class="btn sm ghost" data-go="#/members">${icon('chevL')} Members</button><div class="grow"></div>
      ${store.canWrite() ? html`<button class="btn sm" data-act="edit">${icon('edit')} Edit</button>` : ''}</div>
    <div class="split"><div class="stack">
      <div class="card"><div class="row top"><div class="avatar" style="width:56px;height:56px;border-radius:18px;font-size:18px">${initials(m.name)}</div><div class="grow" style="min-width:0"><div class="display" style="font-size:22px">${m.name}</div><div class="sec ellipsis">${[m.company, m.member_code].filter(Boolean).join(' · ')}</div><div class="row wrap" style="gap:6px;margin-top:8px">${pill(m.status)}${alerts.map(a => pill(a.kind === 'renewal' ? 'pending' : 'overdue', a.text))}</div></div></div>
        <div class="btns" style="margin-top:14px">${m.phone ? html`<a class="btn sm" href="tel:${m.phone}">${icon('phone')} Call</a><a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/${phone.length === 10 ? '91' + phone : phone}">${icon('wa')} WhatsApp</a>` : ''}${m.email ? html`<a class="btn sm" href="mailto:${m.email}">${icon('mail')} Email</a>` : ''}</div></div>
      <div class="kpis"><div class="card tight stat"><div class="label">Balance due</div><div class="value ${due > 0 ? '' : 'muted'}">${inr(due)}</div></div><div class="card tight stat"><div class="label">Next renewal</div><div class="value" style="font-size:20px">${renewal ? fdate(renewal) : '—'}</div></div>
        <div class="card tight stat"><div class="label">Room credits left</div><div class="value">${credits} h</div><div class="foot">of ${m.credit_hours || 0} h this month</div></div><div class="card tight stat"><div class="label">Visits this month</div><div class="value">${visits}</div></div></div>
      <div class="card"><h3>${icon('receipt')}<span class="grow">Invoices & payments</span>${store.canWrite() ? html`<button class="btn sm" data-act="pay">Record payment</button><button class="btn sm" data-act="invoice">${icon('plus')}</button>` : ''}</h3>
        ${invoices.length ? html`<div class="list">${invoices.slice(0, 12).map(i => { const st = invoiceStatus(i, payments, T); return html`<a class="li" href="#/billing/${i.id}"><div class="main"><div class="t">${i.number || 'Pending number'}</div><div class="s">${fdate(i.issue_date)}${i.period_start ? ` · ${fdate(i.period_start)} – ${fdate(i.period_end)}` : ''}</div></div><div class="end"><span class="money">${inr(i.total)}</span>${pill(st)}</div></a>`; })}</div>` : emptyState('No invoices yet', 'receipt')}
        ${pays.length ? html`<div class="divider"></div><div class="small sec" style="margin-bottom:4px">Recent payments</div><div class="list">${pays.slice(0, 6).map(p => html`<div class="li" data-act="receipt" data-id="${p.id}"><div class="main"><div class="t">${inr(p.amount)}</div><div class="s">${fdate(p.date)} · ${p.method.toUpperCase()}${p.receipt_no ? ' · ' + p.receipt_no : ''}</div></div><div class="end">${pill('paid', 'Receipt')}</div></div>`)}</div>` : ''}
      </div>
      <div class="card"><h3>${icon('cal')}<span class="grow">Recent bookings</span>${store.canWrite() ? html`<button class="btn sm" data-act="book">${icon('plus')} Book room</button>` : ''}</h3>
        ${bookings.length ? html`<div class="list">${bookings.map(b => html`<div class="li" data-go="#/bookings?date=${b.date}"><div class="main"><div class="t">${store.title('spaces', b.space_id) || 'Day pass'}</div><div class="s">${fdate(b.date)}${b.start_time ? ` · ${b.start_time}–${b.end_time}` : ''}</div></div><div class="end"><span class="tiny muted">${b.credits_used ? b.credits_used + ' h credits' : ''}</span>${b.charge ? html`<span class="money small">${inr(b.charge)}</span>` : ''}</div></div>`)}</div>` : emptyState('No bookings', 'cal')}</div>
    </div><div class="stack">
      <div class="card"><h3>Membership</h3><dl class="kv">
        <dt>Plan</dt><dd>${plan?.name || '—'} <span class="muted">${plan ? PLAN_TYPE_LABELS[plan.type] : ''}</span></dd>
        <dt>Seat / cabin</dt><dd>${m.space_id ? store.title('spaces', m.space_id) : '—'}</dd>
        ${m.team_size > 1 ? html`<dt>Team size</dt><dd>${m.team_size}</dd>` : ''}
        <dt>Price</dt><dd class="money">${inr(m.price)} / ${m.billing_cycle}</dd>
        <dt>With GST</dt><dd class="money">${inr(m.price * 1.18)}</dd>
        <dt>Start</dt><dd>${fdate(m.start_date)}</dd><dt>End</dt><dd>${m.end_date ? fdate(m.end_date) : 'Open-ended'}</dd>
        <dt>Phone</dt><dd>${m.phone || '—'}</dd><dt>Email</dt><dd>${m.email || '—'}</dd><dt>GSTIN</dt><dd>${m.gstin || '—'}</dd></dl>
        ${m.notes ? html`<div class="divider"></div><div class="small sec" style="white-space:pre-wrap">${m.notes}</div>` : ''}
        ${store.canWrite() && m.status !== 'ended' ? html`<div class="btns" style="margin-top:14px">${m.status === 'active' ? html`<button class="btn sm" data-act="status" data-v="paused">Pause</button>` : html`<button class="btn sm" data-act="status" data-v="active">Resume</button>`}<button class="btn sm" data-act="status" data-v="ended">End membership</button></div>` : ''}</div>
      <div class="card"><h3><span class="grow">Security deposit</span>${store.canWrite() ? html`<button class="btn sm" data-act="deposit">${icon('plus')}</button>` : ''}</h3>
        ${deposits.length ? html`<div class="list">${deposits.map(d => html`<div class="li" data-act="editdep" data-id="${d.id}"><div class="main"><div class="t money">${inr(d.amount)}</div><div class="s">Received ${fdate(d.received_date)}${d.refund_date ? ' · refunded ' + fdate(d.refund_date) : ''}</div></div><div class="end">${pill(d.status)}</div></div>`)}</div>` : html`<div class="muted small">${m.deposit ? `Agreed ${inr(m.deposit)} — not recorded yet` : 'No deposit'}</div>`}</div>
      <div class="card"><h3><span class="grow">KYC documents</span></h3><div class="small sec">KYC files are kept in the locked documents vault.</div><div class="btns" style="margin-top:10px"><a class="btn sm" href="#/vault?member=${m.id}">${icon('lock')} Open KYC in vault</a></div></div>
      <div class="card"><h3>${icon('history')} History</h3><div class="list timeline" data-history><div class="muted small">Loading…</div></div></div>
    </div></div>`;
}

export default {
  title: ctx => (ctx.params[0] ? ctx.store.title('members', ctx.params[0]) || 'Member' : 'Members'),
  render(ctx) {
    if (ctx.params[0]) { const m = ctx.store.get('members', ctx.params[0]); return m && !m.deleted ? detailView(ctx, m) : emptyState('Member not found', 'users'); }
    return listView(ctx);
  },
  async mount(el, ctx) {
    const box = el.querySelector('[data-history]');
    if (!box) return;
    try {
      const rows = await api(`/api/activity?entity_id=${encodeURIComponent(ctx.params[0])}&limit=20`);
      box.innerHTML = rows.length ? rows.map(r => html`<div class="li"><div class="main"><div class="small">${r.summary}</div><div class="tiny muted">${ctx.store.title('founders', r.user_id) || 'System'} · ${fdatetime(r.at)}</div></div></div>`.s).join('') : '<div class="muted small">No history yet</div>';
    } catch { box.innerHTML = '<div class="muted small">History is available when online</div>'; }
  },
  actions: {
    tab: (el, ctx) => { ctx.state.tab = el.dataset.v; ctx.rerender(); },
    alert: (el, ctx) => { ctx.state.alert = ctx.state.alert === el.dataset.v ? null : el.dataset.v; if (ctx.state.alert) ctx.state.tab = 'all'; ctx.rerender(); },
    add: (_el, ctx) => memberForm(ctx.store, null, {}).el && null,
    edit: (_el, ctx) => { const m = ctx.store.get('members', ctx.params[0]); memberForm(ctx.store, m); },
    pay: (_el, ctx) => paymentForm(ctx.store, { member: ctx.store.get('members', ctx.params[0]) }),
    invoice: (_el, ctx) => invoiceForm(ctx.store, null, { member_id: ctx.params[0], status: 'sent' }),
    book: (_el, ctx) => bookingForm(ctx.store, null, { member_id: ctx.params[0] }),
    receipt: (el, ctx) => docSheet(ctx.store, 'receipt', ctx.store.get('payments', el.dataset.id)),
    deposit: (_el, ctx) => { const m = ctx.store.get('members', ctx.params[0]); simpleForm(ctx.store, 'deposits', null, { member_id: m.id, amount: m.deposit || null, received_date: todayIST(), account_id: ctx.store.all('accounts')[0]?.id }); },
    editdep: (el, ctx) => simpleForm(ctx.store, 'deposits', ctx.store.get('deposits', el.dataset.id)),
    status: async (el, ctx) => {
      const m = ctx.store.get('members', ctx.params[0]); const prev = { status: m.status, end_date: m.end_date };
      const data = { status: el.dataset.v }; if (el.dataset.v === 'ended' && (!m.end_date || m.end_date > todayIST())) data.end_date = todayIST();
      const r = await ctx.store.save('members', data, m);
      if (!r.ok) return toast(Object.values(r.errors).join(' '), { error: true });
      toast(`Membership ${el.dataset.v === 'active' ? 'resumed' : el.dataset.v}`, { undo: () => ctx.store.save('members', prev, ctx.store.get('members', m.id)) });
    },
  },
};
