import { todayIST, daysBetween, addDays } from '../../shared/logic.js';
import { optionLabel } from '../../shared/schema.js';
import { html, icon, inr, fdate, rel, pill, emptyState, toast } from '../ui.js';
import { simpleForm } from '../forms.js';

function tickets(ctx) {
  const { store, state } = ctx;
  const f = state.tf || 'open';
  const all = store.all('tickets');
  const order = { urgent: 0, high: 1, medium: 2, low: 3 };
  const rows = all.filter(t => (f === 'open' ? t.status !== 'resolved' : t.status === 'resolved')).sort((a, b) => order[a.priority] - order[b.priority] || b.reported_on.localeCompare(a.reported_on));
  return html`<div class="page-head"><div class="chips" style="margin:0;flex:1"><button class="chip ${f === 'open' ? 'on' : ''}" data-act="tf" data-v="open">Open <span class="n">${all.filter(t => t.status !== 'resolved').length}</span></button><button class="chip ${f === 'resolved' ? 'on' : ''}" data-act="tf" data-v="resolved">Resolved <span class="n">${all.filter(t => t.status === 'resolved').length}</span></button></div>${store.canWrite() ? html`<button class="btn primary" data-act="addticket">${icon('plus')} Ticket</button>` : ''}</div>
    <div class="card pad-0" style="padding:4px 14px">${rows.length ? html`<div class="list">${rows.map(t => html`<div class="li" data-act="ticket" data-id="${t.id}"><div class="avatar sm">${icon('tool')}</div><div class="main"><div class="t">${t.title}</div><div class="s">${optionLabel(null, t.category)} · ${t.location || '—'} · ${rel(t.reported_on)}${t.assigned_to ? ' · ' + store.title('founders', t.assigned_to).split(' ')[0] : ''}</div></div><div class="end">${pill(t.priority === 'urgent' ? 'urgent' : t.status, t.priority === 'urgent' ? 'Urgent' : undefined)}<span class="tiny muted">${t.priority !== 'urgent' ? optionLabel(null, t.priority) : ''}</span></div></div>`)}</div>` : emptyState('No tickets', 'tool')}</div>`;
}

function assets(ctx) {
  const { store } = ctx; const T = todayIST();
  const rows = store.all('assets').slice().sort((a, b) => a.name.localeCompare(b.name));
  const soon = [];
  for (const a of rows) for (const [f, l] of [['amc_until', 'AMC'], ['warranty_until', 'Warranty']]) if (a[f] && daysBetween(T, a[f]) <= 45) soon.push({ a, l, d: a[f] });
  soon.sort((x, y) => x.d.localeCompare(y.d));
  return html`${soon.length ? html`<div class="card" style="margin-bottom:12px"><h3>${icon('alert')} AMC & warranty renewals</h3><div class="list">${soon.map(s => html`<div class="li" data-act="asset" data-id="${s.a.id}"><div class="main"><div class="t">${s.a.name}</div><div class="s">${s.l} · ${fdate(s.d)}</div></div><div class="end">${pill(s.d < T ? 'overdue' : 'pending', s.d < T ? 'Expired' : rel(s.d, T))}</div></div>`)}</div></div>` : ''}
    <div class="page-head"><div class="grow sec small">${rows.length} assets · ${inr(rows.reduce((a, r) => a + (r.cost || 0), 0))} total cost</div>${store.canWrite() ? html`<button class="btn primary" data-act="addasset">${icon('plus')} Asset</button>` : ''}</div>
    <div class="card pad-0" style="padding:4px 14px"><div class="list">${rows.map(a => html`<div class="li" data-act="asset" data-id="${a.id}"><div class="main"><div class="t">${a.name}${a.quantity > 1 ? html` <span class="muted">× ${a.quantity}</span>` : ''}</div><div class="s">${[a.category, a.location, a.vendor].filter(Boolean).join(' · ')}</div></div><div class="end"><span class="money small">${a.cost ? inr(a.cost) : ''}</span><span class="tiny muted">${a.amc_until ? 'AMC ' + fdate(a.amc_until) : a.warranty_until ? 'Warranty ' + fdate(a.warranty_until) : ''}</span></div></div>`)}</div></div>`;
}

function checklists(ctx) {
  const { store, state } = ctx; const T = todayIST();
  const date = state.cdate || T;
  const card = kind => {
    const c = store.all('checklists').find(x => x.date === date && x.kind === kind);
    const tmpl = store.settings[`checklist_${kind}`] || [];
    const items = c ? c.items : tmpl.map(t => ({ text: t, done: false }));
    const done = items.filter(i => i.done).length;
    return html`<div class="card"><h3><span class="grow">${kind === 'open' ? 'Opening' : 'Closing'} checklist</span>${pill(done === items.length && items.length ? 'done' : done ? 'in_progress' : 'pending', `${done}/${items.length}`)}</h3>
      ${items.map((it, i) => html`<label class="check ${it.done ? 'done' : ''}"><input type="checkbox" ${it.done ? 'checked' : ''} data-act="tick" data-kind="${kind}" data-i="${i}" ${store.canWrite() ? '' : 'disabled'}><span>${it.text}</span></label>`)}
      ${c?.completed_by ? html`<div class="tiny muted" style="margin-top:8px">Last ticked by ${store.title('founders', c.updated_by || c.completed_by)}</div>` : ''}</div>`;
  };
  const history = store.all('checklists').filter(c => c.date < T && c.date >= addDays(T, -7)).sort((a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind));
  return html`<div class="page-head"><input class="input" type="date" style="max-width:200px" data-model="cdate" value="${date}"><div class="grow"></div><a class="subtle-link" href="#/settings">Edit checklist items</a></div>
    <div class="grid md-2">${card('open')}${card('close')}</div>
    <div class="card section-gap"><h3>Last 7 days</h3>${history.length ? html`<div class="list">${history.map(c => { const d = c.items.filter(i => i.done).length; return html`<div class="li" data-act="cday" data-d="${c.date}"><div class="main"><div class="t">${fdate(c.date)} · ${c.kind === 'open' ? 'Opening' : 'Closing'}</div><div class="s">${store.title('founders', c.updated_by)}</div></div><div class="end">${pill(d === c.items.length ? 'done' : 'part-paid', `${d}/${c.items.length}`)}</div></div>`; })}</div>` : emptyState('No history', 'check')}</div>`;
}

export default {
  title: 'Facility & maintenance',
  render(ctx) {
    const tab = ctx.state.tab || ctx.query.get('tab') || 'tickets';
    return html`<div class="tabs">${[['tickets', 'Tickets'], ['assets', 'Assets & AMC'], ['checklist', 'Open / close']].map(([k, l]) => html`<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`)}</div>${tab === 'tickets' ? tickets(ctx) : tab === 'assets' ? assets(ctx) : checklists(ctx)}`;
  },
  actions: {
    tab: (el, ctx) => { ctx.state.tab = el.dataset.v; ctx.rerender(); },
    tf: (el, ctx) => { ctx.state.tf = el.dataset.v; ctx.rerender(); },
    addticket: (_el, ctx) => simpleForm(ctx.store, 'tickets', null, { reported_on: todayIST(), assigned_to: ctx.store.me.id }),
    ticket: (el, ctx) => simpleForm(ctx.store, 'tickets', ctx.store.get('tickets', el.dataset.id)),
    addasset: (_el, ctx) => simpleForm(ctx.store, 'assets'),
    asset: (el, ctx) => simpleForm(ctx.store, 'assets', ctx.store.get('assets', el.dataset.id)),
    cday: (el, ctx) => { ctx.state.cdate = el.dataset.d; ctx.rerender(); },
    tick: async (el, ctx, e) => {
      e.preventDefault();
      const { store, state } = ctx; const date = state.cdate || todayIST(); const kind = el.dataset.kind;
      const c = store.all('checklists').find(x => x.date === date && x.kind === kind);
      const items = (c ? c.items : (store.settings[`checklist_${kind}`] || []).map(t => ({ text: t, done: false }))).map(x => ({ ...x }));
      items[Number(el.dataset.i)].done = !items[Number(el.dataset.i)].done;
      const r = await store.save('checklists', { date, kind, items, completed_by: store.me.id }, c);
      if (!r.ok) toast(Object.values(r.errors).join(' '), { error: true });
      if (items.every(i => i.done)) toast(`${kind === 'open' ? 'Opening' : 'Closing'} checklist complete`);
    },
  },
};
