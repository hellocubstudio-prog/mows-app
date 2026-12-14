import { todayIST, monthKey, monthsBack, revenueForMonth, monthOccupancy, weeklySummary, weekStart, addDays, monthStart, monthEnd } from '../../shared/logic.js';
import { html, icon, inr, pct, num, fdate, fmonth, emptyState } from '../ui.js';
import { simpleForm } from '../forms.js';

function bar(actual, target, fmt) {
  const p = target ? (actual / target) * 100 : 0;
  return html`<div class="row small"><span class="grow money">${fmt(actual)}</span><span class="muted">${target ? 'of ' + fmt(target) : 'no target'}</span></div><div class="progress" style="margin-top:6px"><i style="width:${Math.min(100, p)}%"></i></div>`;
}

function summaryCard(store, s, title, live = false) {
  return html`<div class="card"><h3><span class="grow">${title}</span>${live ? html`<span class="pill outlined">Live</span>` : ''}</h3>
    <div class="grid two"><div class="stat"><div class="label">Collected</div><div class="value" style="font-size:22px">${inr(s.revenue)}</div></div><div class="stat"><div class="label">Overdue</div><div class="value" style="font-size:22px">${inr(s.overdue_amount)}</div><div class="foot">${s.overdue_count} invoices</div></div>
      <div class="stat"><div class="label">Members gained</div><div class="value" style="font-size:22px">${s.members_gained.length}</div><div class="foot ellipsis">${s.members_gained.join(', ') || '—'}</div></div><div class="stat"><div class="label">Members lost</div><div class="value" style="font-size:22px">${s.members_lost.length}</div><div class="foot ellipsis">${s.members_lost.join(', ') || '—'}</div></div>
      <div class="stat"><div class="label">New leads</div><div class="value" style="font-size:22px">${s.leads_new}</div><div class="foot">${s.leads_won} won · ${s.leads_open} open</div></div></div>
    ${s.top_tasks?.length ? html`<div class="divider"></div><div class="small sec" style="margin-bottom:4px">Top open tasks</div>${s.top_tasks.map(t => html`<div class="row small" style="min-height:30px"><span class="grow ellipsis">${t.title}</span><span class="muted">${store.title('founders', t.owner_id).split(' ')[0]} · ${t.due_date ? fdate(t.due_date) : ''}</span></div>`)}` : ''}</div>`;
}

export default {
  title: 'Goals & weekly review',
  render(ctx) {
    const { store, state } = ctx; const T = todayIST(); const data = store.snapshot();
    const tab = state.tab || 'goals';
    const head = html`<div class="tabs">${[['goals', 'Monthly goals'], ['review', 'Weekly review']].map(([k, l]) => html`<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`)}</div>`;
    if (tab === 'goals') {
      const months = monthsBack(monthKey(T), 4).reverse();
      return html`${head}<div class="page-head"><div class="grow sec small">Targets for occupancy, revenue and new members</div>${store.canWrite() ? html`<button class="btn primary" data-act="add">${icon('plus')} Goal</button>` : ''}</div>
        <div class="grid md-2">${months.map(k => { const g = store.all('goals').find(x => x.month === k); const nm = store.all('members').filter(m => m.start_date >= monthStart(k) && m.start_date <= monthEnd(k)).length;
          return html`<div class="card" ${g ? html`data-act="edit" data-id="${g.id}" style="cursor:pointer"` : ''}><h3><span class="grow">${fmonth(k)}</span>${k === monthKey(T) ? html`<span class="pill outlined">This month</span>` : ''}</h3>
            <div class="small sec">Occupancy</div>${bar(monthOccupancy(data, k, T), g?.occupancy_pct, pct)}<div style="height:12px"></div>
            <div class="small sec">Revenue</div>${bar(revenueForMonth(data, k), g?.revenue, inr)}<div style="height:12px"></div>
            <div class="small sec">New members</div>${bar(nm, g?.new_members, num)}
            ${!g && store.canWrite() ? html`<button class="btn sm" style="margin-top:12px" data-act="add" data-m="${k}">Set targets</button>` : ''}</div>`; })}</div>`;
    }
    const ws = weekStart(T);
    const live = weeklySummary(data, ws, T);
    const reviews = store.all('reviews').slice().sort((a, b) => b.week_start.localeCompare(a.week_start));
    return html`${head}<div class="sec small" style="margin-bottom:12px">A summary is saved automatically every Monday for the week before.</div>
      ${summaryCard(store, live, `This week so far · from ${fdate(ws)}`, true)}
      ${reviews.length ? reviews.map(r => summaryCard(store, r.data, `Week of ${fdate(r.week_start)} – ${fdate(addDays(r.week_start, 6))}`)) : emptyState('The first review appears next Monday', 'target')}`;
  },
  actions: {
    tab: (el, ctx) => { ctx.state.tab = el.dataset.v; ctx.rerender(); },
    add: (el, ctx) => simpleForm(ctx.store, 'goals', null, { month: el.dataset.m || monthKey(todayIST()) }),
    edit: (el, ctx) => simpleForm(ctx.store, 'goals', ctx.store.get('goals', el.dataset.id)),
  },
};
