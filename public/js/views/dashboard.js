import { todayIST, occupancy, monthKey, monthsBack, revenueForMonth, expensesForMonth, accountBalances, invoiceStatus, invoiceBalance, memberAlerts, addDays, sum, daysBetween } from '../../shared/logic.js';
import { LEAD_STAGES, LEAD_STAGE_LABELS } from '../../shared/schema.js';
import { html, raw, icon, inr, inrShort, pct, num, fdate, fdateShort, ftime, fmonth, rel, lineChart, pill, sheet, toast, emptyState } from '../ui.js';
import { api } from '../store.js';
import { taskForm } from '../forms.js';

const CARDS = {
  today: { title: 'Today', icon: 'home' },
  revenue: { title: 'Revenue this month', short: 'Revenue', icon: 'receipt' },
  cash: { title: 'Cash in bank', icon: 'wallet' },
  overdue: { title: 'Overdue invoices', short: 'Overdue', icon: 'alert' },
  renewals: { title: 'Renewals & expiries · 14 days', short: 'Renewals', icon: 'users' },
  pipeline: { title: 'Lead pipeline', short: 'Pipeline', icon: 'funnel' },
  tasks: { title: 'Founder tasks due today', short: 'Tasks today', icon: 'checks' },
  events: { title: 'Upcoming events', short: 'Events', icon: 'spark' },
  profit: { title: 'Monthly profit', icon: 'target' },
};
const DEFAULTS = {
  phone: [['today', 'L'], ['revenue', 'S'], ['cash', 'S'], ['overdue', 'S'], ['pipeline', 'S'], ['tasks', 'L'], ['renewals', 'L'], ['profit', 'L'], ['events', 'L']],
  laptop: [['today', 'M'], ['revenue', 'S'], ['cash', 'S'], ['profit', 'M'], ['overdue', 'S'], ['pipeline', 'S'], ['tasks', 'M'], ['renewals', 'M'], ['events', 'L']],
};
const device = () => (matchMedia('(min-width: 900px)').matches ? 'laptop' : 'phone');
function layout(store) {
  const saved = store.me?.prefs?.layouts?.[device()] || JSON.parse(localStorage.getItem('cos_layout_' + device()) || 'null');
  const base = DEFAULTS[device()].map(([id, size]) => ({ id, size, hidden: false }));
  if (!Array.isArray(saved)) return base;
  const known = saved.filter(c => CARDS[c.id]);
  for (const b of base) if (!known.some(k => k.id === b.id)) known.push(b);
  return known;
}
async function saveLayout(store, list) {
  localStorage.setItem('cos_layout_' + device(), JSON.stringify(list));
  store.me.prefs = { ...(store.me.prefs || {}), layouts: { ...(store.me.prefs?.layouts || {}), [device()]: list } };
  try { await api('/api/auth/prefs', { method: 'PUT', body: store.me.prefs }); } catch {}
}

function cardBody(id, size, store, d) {
  const S = size === 'S';
  switch (id) {
    case 'today': {
      const o = d.occ;
      return html`<div class="row top"><div class="stat grow"><div class="value lg">${pct(o.pct)}</div><div class="foot">occupied · ${num(o.occupied)} of ${num(o.total)} seats</div></div>${S ? '' : html`<button class="btn sm" data-act="checkin">${icon('door')} Check in</button>`}</div>
        <div class="progress" style="margin:12px 0 14px"><i style="width:${Math.min(100, o.pct).toFixed(1)}%"></i></div>
        <div class="grid ${S ? '' : 'md-3'}" style="${S ? '' : 'grid-template-columns:repeat(3,minmax(0,1fr))'}">
          <div class="stat"><div class="label">Free seats</div><div class="value">${num(o.free)}</div></div>
          ${S ? '' : html`<div class="stat"><div class="label">Bookings</div><div class="value">${num(d.bookingsToday)}</div></div><div class="stat"><div class="label">Check-ins</div><div class="value">${num(d.checkinsToday)}</div></div>`}
        </div>`;
    }
    case 'revenue': {
      const p = d.target ? (d.revenue / d.target) * 100 : 0;
      return html`<div class="stat"><div class="value">${S ? inrShort(d.revenue) : inr(d.revenue)}</div><div class="foot">${d.target ? html`of ${S ? inrShort(d.target) : inr(d.target)} target` : 'No target set'}</div></div>${d.target ? html`<div class="progress" style="margin-top:12px"><i style="width:${Math.min(100, p).toFixed(1)}%"></i></div><div class="tiny muted" style="margin-top:6px">${pct(p)} of target</div>` : html`<a class="subtle-link" href="#/goals">Set a target</a>`}`;
    }
    case 'cash': {
      return html`<div class="stat"><div class="value">${S ? inrShort(d.cashTotal) : inr(d.cashTotal)}</div><div class="foot">across ${d.accounts.length} accounts</div></div>
        <div class="list mini-list" style="margin-top:8px">${d.accounts.map(a => html`<div class="li" data-go="#/finance"><div class="main"><div class="s">${a.name}</div></div><div class="end"><span class="money small">${S ? inrShort(d.balances[a.id]) : inr(d.balances[a.id])}</span></div></div>`)}</div>`;
    }
    case 'overdue': {
      return html`<div class="stat"><div class="value ${d.overdue.length ? 'danger-text' : ''}">${S ? inrShort(d.overdueAmt) : inr(d.overdueAmt)}</div><div class="foot">${d.overdue.length} invoice${d.overdue.length === 1 ? '' : 's'} past due</div></div>
        <div class="list mini-list" style="margin-top:8px">${d.overdue.slice(0, S ? 2 : 4).map(i => html`<div class="li" data-go="#/billing/${i.id}"><div class="main"><div class="s">${store.title('members', i.member_id)}</div></div><div class="end"><span class="money small">${inrShort(invoiceBalance(i, d.payments))}</span></div></div>`)}</div>`;
    }
    case 'renewals': {
      if (!d.renewals.length) return emptyState('No renewals or expiries in the next 14 days', 'users');
      return html`<div class="list mini-list">${d.renewals.slice(0, 8).map(r => html`<div class="li" data-go="#/members/${r.m.id}"><div class="avatar sm">${r.m.name.split(' ').map(w => w[0]).join('').slice(0, 2)}</div><div class="main"><div class="t">${r.m.name}</div><div class="s">${r.a.text} · ${fdate(r.a.date || r.m.end_date)}</div></div><div class="end">${r.a.kind === 'renewal' ? pill('pending', 'Renewal') : pill(r.a.days <= 3 ? 'overdue' : 'paused', 'Ends')}</div></div>`)}</div>`;
    }
    case 'pipeline': {
      const open = d.leads.filter(l => !['won', 'lost'].includes(l.stage));
      const value = sum(open, l => l.budget);
      const max = Math.max(1, ...LEAD_STAGES.slice(0, 4).map(s => d.leads.filter(l => l.stage === s).length));
      return html`<div class="stat"><div class="value">${num(open.length)}</div><div class="foot">open · ${inrShort(value)}/mo potential</div></div>
        ${S ? html`<div class="tiny muted" style="margin-top:8px">${d.followToday} follow-up${d.followToday === 1 ? '' : 's'} due</div>` : html`<div class="funnel" style="margin-top:10px">${LEAD_STAGES.slice(0, 4).map(s => { const n = d.leads.filter(l => l.stage === s).length; return html`<div class="f-row"><span class="sec ellipsis">${LEAD_STAGE_LABELS[s]}</span><div class="bar" style="width:${(n / max) * 100}%"></div><span class="num">${n}</span></div>`; })}</div>`}`;
    }
    case 'tasks': {
      if (!d.tasksToday.length) return emptyState('Nothing due today', 'checks');
      return html`<div class="list mini-list">${d.tasksToday.map(t => html`<div class="li"><input type="checkbox" data-act="done" data-id="${t.id}" style="width:22px;height:22px;accent-color:var(--solid)" aria-label="Mark done"><div class="main" data-go="#/tasks?open=${t.id}"><div class="t">${t.title}</div><div class="s">${store.title('founders', t.owner_id)} · ${t.due_date < d.T ? 'overdue since ' + fdateShort(t.due_date) : t.due_time ? ftime(t.due_time) : 'today'}</div></div><div class="end">${t.due_date < d.T ? pill('overdue') : pill(t.status)}</div></div>`)}</div>`;
    }
    case 'events': {
      if (!d.events.length) return emptyState('No events in the next 30 days', 'spark');
      return html`<div class="list mini-list">${d.events.map(e => html`<div class="li" data-go="#/community"><div class="avatar sm" style="flex-direction:column;line-height:1"><b style="font-size:12px">${e.date.slice(8)}</b></div><div class="main"><div class="t">${e.title}</div><div class="s">${fdate(e.date)}${e.start_time ? ' · ' + ftime(e.start_time) : ''} · ${(e.attendees || []).length} going</div></div><div class="end"><span class="tiny muted">${rel(e.date, d.T)}</span></div></div>`)}</div>`;
    }
    case 'profit': {
      return html`<div class="row"><div class="stat grow"><div class="label">This month</div><div class="value ${d.profit.at(-1).value < 0 ? 'danger-text' : ''}">${inr(d.profit.at(-1).value)}</div></div></div>${lineChart(d.profit, { height: S ? 120 : 170 })}`;
    }
  }
  return '';
}

function compute(store) {
  const T = todayIST(); const data = store.snapshot(); const mk = monthKey(T);
  const accounts = store.all('accounts'); const balances = accountBalances(data);
  const payments = store.all('payments');
  const overdue = store.all('invoices').filter(i => invoiceStatus(i, payments, T) === 'overdue').sort((a, b) => a.due_date.localeCompare(b.due_date));
  const renewals = [];
  for (const m of store.all('members')) for (const a of memberAlerts(m, T)) if (a.days <= 14) renewals.push({ m, a });
  renewals.sort((x, y) => x.a.days - y.a.days);
  const goal = store.all('goals').find(g => g.month === mk);
  const months = monthsBack(mk, 6);
  return {
    T, occ: occupancy(data, T), accounts, balances, cashTotal: sum(accounts, a => balances[a.id]), payments,
    bookingsToday: store.all('bookings').filter(b => b.date === T && b.status === 'confirmed').length,
    checkinsToday: store.all('checkins').filter(c => c.date === T).length,
    revenue: revenueForMonth(data, mk), target: goal?.revenue || 0,
    overdue, overdueAmt: sum(overdue, i => invoiceBalance(i, payments)), renewals,
    leads: store.all('leads'), followToday: store.all('leads').filter(l => l.next_follow_up && l.next_follow_up <= T && !['won', 'lost'].includes(l.stage)).length,
    tasksToday: store.all('tasks').filter(t => t.status !== 'done' && t.due_date && t.due_date <= T).sort((a, b) => (a.due_date + (a.due_time || '')).localeCompare(b.due_date + (b.due_time || ''))),
    events: store.all('events').filter(e => e.date >= T && e.date <= addDays(T, 30)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5),
    profit: months.map(k => ({ label: fmonth(k).slice(0, 3), tip: fmonth(k), value: revenueForMonth(data, k) - expensesForMonth(data, k) })),
  };
}

export default {
  title: ctx => { const h = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(new Date()); return `Good ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}, ${ctx.store.me.name.split(' ')[0]}`; },
  render(ctx) {
    const { store, state } = ctx;
    const d = compute(store);
    const list = layout(store);
    const edit = !!state.edit;
    const visible = list.filter(c => !c.hidden);
    const hidden = list.filter(c => c.hidden);
    return html`<div class="page-head"><div class="grow sec small">${fdate(d.T)}${store.settings.company_name ? ` · ${store.settings.company_name}` : ''}</div>
      <button class="btn sm ${edit ? 'primary' : ''}" data-act="edit">${icon(edit ? 'check' : 'edit')} ${edit ? 'Done' : 'Edit layout'}</button></div>
      ${edit ? html`<div class="banner">${icon('drag')}<span class="grow small">Drag cards by the handle, tap the size letter to resize, hide what you don't need. ${device() === 'phone' ? 'Phone' : 'Laptop'} layout is saved separately.</span><button class="btn sm" data-act="reset">Reset</button></div>` : ''}
      <div class="dash ${edit ? 'editing' : ''}">${visible.map(c => html`<section class="card s-${c.size}" data-card="${c.id}">
        <div class="tools"><button class="drag" aria-label="Drag">${icon('drag')}</button><button data-act="size" data-id="${c.id}" aria-label="Resize">${c.size}</button><button data-act="hide" data-id="${c.id}" aria-label="Hide">${icon('eyeoff')}</button></div>
        <h3>${icon(CARDS[c.id].icon)}<span class="grow ellipsis">${c.size === 'S' ? CARDS[c.id].short || CARDS[c.id].title : CARDS[c.id].title}</span></h3>${cardBody(c.id, c.size, store, d)}</section>`)}</div>
      ${edit && hidden.length ? html`<div class="section-gap"><div class="small sec" style="margin-bottom:8px">Hidden cards</div><div class="chips">${hidden.map(c => html`<button class="chip" data-act="show" data-id="${c.id}">${icon('eye')} ${CARDS[c.id].title}</button>`)}</div></div>` : ''}`;
  },
  mount(el, ctx) {
    const { store } = ctx;
    const dash = el.querySelector('.dash');
    let dragging = null;
    dash.querySelectorAll('.drag').forEach(h => {
      h.addEventListener('pointerdown', e => { e.preventDefault(); dragging = h.closest('.card'); dragging.classList.add('dragging'); h.setPointerCapture(e.pointerId); });
      h.addEventListener('pointermove', e => {
        if (!dragging) return;
        if (e.clientY < 90) scrollBy(0, -12); else if (e.clientY > innerHeight - 110) scrollBy(0, 12);
        const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('.dash > .card');
        if (!t || t === dragging) return;
        const cards = [...dash.children];
        if (cards.indexOf(dragging) < cards.indexOf(t)) t.after(dragging); else t.before(dragging);
      });
      const end = () => {
        if (!dragging) return; dragging.classList.remove('dragging'); dragging = null;
        const order = [...dash.children].map(c => c.dataset.card);
        const list = layout(store);
        const sorted = [...order.map(id => list.find(c => c.id === id)), ...list.filter(c => !order.includes(c.id))];
        saveLayout(store, sorted);
      };
      h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
    });
  },
  actions: {
    edit: (_el, ctx) => { ctx.state.edit = !ctx.state.edit; ctx.rerender(); },
    reset: async (_el, ctx) => { await saveLayout(ctx.store, DEFAULTS[device()].map(([id, size]) => ({ id, size, hidden: false }))); ctx.rerender(); },
    size: async (el, ctx) => { const list = layout(ctx.store); const c = list.find(x => x.id === el.dataset.id); const sizes = device() === 'phone' ? ['S', 'L'] : ['S', 'M', 'L']; c.size = sizes[(sizes.indexOf(c.size) + 1) % sizes.length] || 'S'; await saveLayout(ctx.store, list); ctx.rerender(); },
    hide: async (el, ctx) => { const list = layout(ctx.store); list.find(x => x.id === el.dataset.id).hidden = true; await saveLayout(ctx.store, list); ctx.rerender(); toast('Card hidden', { undo: async () => { const l = layout(ctx.store); l.find(x => x.id === el.dataset.id).hidden = false; await saveLayout(ctx.store, l); ctx.rerender(); } }); },
    show: async (el, ctx) => { const list = layout(ctx.store); list.find(x => x.id === el.dataset.id).hidden = false; await saveLayout(ctx.store, list); ctx.rerender(); },
    done: async (el, ctx, e) => {
      const t = ctx.store.get('tasks', el.dataset.id);
      await ctx.store.save('tasks', { status: 'done' }, t);
      toast('Task done', { undo: () => ctx.store.save('tasks', { status: t.status }, ctx.store.get('tasks', t.id)) });
    },
    checkin: (_el, ctx) => checkinSheet(ctx.store),
  },
};

export function checkinSheet(store) {
  const T = todayIST();
  const inToday = new Set(store.all('checkins').filter(c => c.date === T).map(c => c.member_id));
  const members = store.all('members').filter(m => m.status === 'active' && m.start_date <= T && !inToday.has(m.id)).sort((a, b) => a.name.localeCompare(b.name));
  const s = sheet({
    title: 'Check in',
    body: html`<div class="search">${icon('search')}<input class="input" placeholder="Find member" data-q></div><div class="list" data-list style="margin-top:8px">${members.map(m => html`<button class="li" data-m="${m.id}" data-name="${m.name.toLowerCase()} ${(m.company || '').toLowerCase()}"><div class="avatar sm">${m.name.split(' ').map(w => w[0]).join('').slice(0, 2)}</div><div class="main"><div class="t">${m.name}</div><div class="s">${m.company || ''}</div></div>${icon('door', 'muted')}</button>`)}</div>
      <div class="divider"></div><div class="field"><label>Walk-in guest</label><div class="row"><input class="input" data-guest placeholder="Guest name"><button class="btn" data-g>Add</button></div></div>`,
  });
  const time = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
  s.el.querySelector('[data-q]').addEventListener('input', e => s.el.querySelectorAll('[data-m]').forEach(b => { b.style.display = b.dataset.name.includes(e.target.value.toLowerCase()) ? '' : 'none'; }));
  s.el.addEventListener('click', async e => {
    const b = e.target.closest('[data-m]');
    if (b) { const r = await store.save('checkins', { date: T, member_id: b.dataset.m, time_in: time() }); if (r.ok) { b.remove(); toast(`${store.title('members', b.dataset.m)} checked in`); } }
    if (e.target.closest('[data-g]')) { const name = s.el.querySelector('[data-guest]').value.trim(); if (!name) return; const r = await store.save('checkins', { date: T, name, time_in: time() }); if (r.ok) { s.close(); toast(`${name} checked in`); } }
  });
}
