import { todayIST, seatMap, occupancy, monthOccupancy, monthKey, monthsBack, addDays, sum } from '../../shared/logic.js';
import { PLAN_TYPE_LABELS, optionLabel } from '../../shared/schema.js';
import { html, icon, inr, pct, fdate, fdateShort, fmonth, pill, sheet, lineChart, barChart, emptyState } from '../ui.js';
import { simpleForm, memberForm, bookingForm } from '../forms.js';

const KIND = { hot_desk: 'Hot desk', dedicated_desk: 'Dedicated desk', cabin: 'Cabin', meeting_room: 'Meeting room' };

export default {
  title: 'Spaces & seats',
  render(ctx) {
    const { store, state, query } = ctx;
    const tab = state.tab || query.get('tab') || 'map';
    const T = todayIST();
    const date = state.date || T;
    const data = store.snapshot();
    const head = html`<div class="tabs">${[['map', 'Seat map'], ['inventory', 'Inventory'], ['plans', 'Plans'], ['occupancy', 'Occupancy']].map(([k, l]) => html`<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`)}</div>`;
    if (tab === 'map') {
      const { spaces, state: st } = seatMap(data, date);
      const o = occupancy(data, date);
      const floors = [...new Set(spaces.map(s => s.floor))].sort((a, b) => a - b);
      const fname = f => store.settings.floor_names?.[f] || `Floor ${f}`;
      return html`${head}
        <div class="page-head"><input class="input" type="date" style="max-width:200px" data-model="date" value="${date}"><div class="grow"></div><div class="legend"><span><i class="o"></i>Occupied</span><span><i class="r"></i>Reserved</span><span><i></i>Free</span></div></div>
        <div class="kpis" style="margin-bottom:12px"><div class="card tight stat"><div class="label">Occupancy ${date === T ? 'today' : fdateShort(date)}</div><div class="value">${pct(o.pct)}</div></div><div class="card tight stat"><div class="label">Occupied seats</div><div class="value">${o.occupied}</div><div class="foot">of ${o.total}</div></div><div class="card tight stat"><div class="label">Free</div><div class="value">${o.free}</div></div><div class="card tight stat"><div class="label">Reserved</div><div class="value">${o.reserved}</div></div></div>
        ${floors.map(f => html`<div class="card"><h3><span class="grow">${fname(f)}</span><span class="tiny muted">${spaces.filter(s => s.floor === f).length} spaces</span></h3>
          ${['hot_desk', 'dedicated_desk', 'cabin'].map(kind => { const list = spaces.filter(s => s.floor === f && s.kind === kind); return list.length ? html`<div class="small sec" style="margin:6px 0 8px">${KIND[kind]}s</div><div class="seatmap" style="margin-bottom:12px">${list.map(s => html`<button class="seat ${st[s.id].status} ${kind === 'cabin' ? 'cabin' : ''}" data-act="seat" data-id="${s.id}" title="${s.code}${st[s.id].who ? ' · ' + st[s.id].who : ''}">${s.code}<small>${kind === 'cabin' ? `${s.capacity} seats` : (st[s.id].who === 'Hot desk pool' ? 'In use' : (st[s.id].who || '').split(' ')[0])}</small></button>`)}</div>` : ''; })}
        </div>`)}`;
    }
    if (tab === 'inventory') {
      const rows = store.all('spaces').slice().sort((a, b) => (a.floor - b.floor) || a.code.localeCompare(b.code, undefined, { numeric: true }));
      const total = sum(rows.filter(r => r.kind !== 'meeting_room'), r => r.capacity);
      return html`${head}<div class="page-head"><div class="grow sec small">${rows.length} spaces · ${total} seats for members · ${rows.filter(r => r.kind === 'meeting_room').length} meeting rooms</div>${store.canWrite() ? html`<button class="btn primary" data-act="addspace">${icon('plus')} Space</button>` : ''}</div>
        ${Object.keys(KIND).map(k => { const list = rows.filter(r => r.kind === k); return list.length ? html`<div class="card"><h3>${KIND[k]}s <span class="muted">${list.length}</span></h3><div class="list">${list.map(s => html`<div class="li" data-act="editspace" data-id="${s.id}"><div class="avatar sm">${s.code}</div><div class="main"><div class="t">${s.name || s.code}</div><div class="s">${store.settings.floor_names?.[s.floor] || 'Floor ' + s.floor} · ${s.capacity} seat${s.capacity === 1 ? '' : 's'}</div></div><div class="end"><span class="money">${inr(s.price || 0)}</span><span class="tiny muted">${k === 'meeting_room' ? 'per hour' : 'per month'}</span>${s.reserved ? pill('reserved') : ''}</div></div>`)}</div></div>` : ''; })}`;
    }
    if (tab === 'plans') {
      const plans = store.all('plans');
      return html`${head}<div class="page-head"><div class="grow"></div>${store.canWrite() ? html`<button class="btn primary" data-act="addplan">${icon('plus')} Plan</button>` : ''}</div>
        <div class="grid md-2 lg-3">${plans.map(p => { const n = store.all('members').filter(m => m.plan_id === p.id && m.status === 'active').length; return html`<div class="card" data-act="editplan" data-id="${p.id}" style="cursor:pointer"><div class="row"><div class="grow"><div class="small sec">${PLAN_TYPE_LABELS[p.type]}</div><div class="display" style="font-size:20px">${p.name}</div></div>${pill(p.active === false ? 'ended' : 'active', p.active === false ? 'Inactive' : `${n} active`)}</div><div class="stat" style="margin-top:10px"><div class="value">${inr(p.price)}</div><div class="foot">${p.billing_cycle} · + 18% GST${p.credit_hours ? ` · ${p.credit_hours} h room credits` : ''}${p.team_size ? ` · per seat` : ''}</div></div></div>`; })}</div>`;
    }
    // occupancy
    const days = Array.from({ length: 30 }, (_, i) => addDays(T, i - 29));
    const daily = days.map(d => ({ label: d.slice(8), tip: fdate(d), value: occupancy(data, d).pct }));
    const months = monthsBack(monthKey(T), 6).map(k => ({ label: fmonth(k).slice(0, 3), tip: fmonth(k), value: monthOccupancy(data, k, T) }));
    const goal = store.all('goals').find(g => g.month === monthKey(T));
    return html`${head}<div class="kpis" style="margin-bottom:12px"><div class="card tight stat"><div class="label">Today</div><div class="value">${pct(daily.at(-1).value)}</div></div><div class="card tight stat"><div class="label">This month (avg)</div><div class="value">${pct(months.at(-1).value)}</div></div><div class="card tight stat"><div class="label">Target</div><div class="value">${goal?.occupancy_pct ? pct(goal.occupancy_pct) : '—'}</div></div><div class="card tight stat"><div class="label">Revenue per seat</div><div class="value" style="font-size:22px">${inr(Math.round(sum(store.all('members').filter(m => m.status === 'active' && m.billing_cycle === 'monthly'), m => m.price) / Math.max(1, occupancy(data, T).occupied)))}</div><div class="foot">monthly plans ÷ occupied seats</div></div></div>
      <div class="card"><h3>Daily occupancy · last 30 days</h3>${lineChart(daily, { format: pct, height: 190 })}</div>
      <div class="card"><h3>Monthly average occupancy</h3>${barChart(months, { format: pct })}</div>`;
  },
  actions: {
    tab: (el, ctx) => { ctx.state.tab = el.dataset.v; ctx.rerender(); },
    addspace: (_el, ctx) => simpleForm(ctx.store, 'spaces', null, { floor: 1, capacity: 1 }),
    editspace: (el, ctx) => simpleForm(ctx.store, 'spaces', ctx.store.get('spaces', el.dataset.id)),
    addplan: (_el, ctx) => simpleForm(ctx.store, 'plans', null, { active: true }),
    editplan: (el, ctx) => simpleForm(ctx.store, 'plans', ctx.store.get('plans', el.dataset.id)),
    seat: (el, ctx) => {
      const { store, state } = ctx; const date = state.date || todayIST();
      const sp = store.get('spaces', el.dataset.id);
      const st = seatMap(store.snapshot(), date).state[sp.id];
      const s = sheet({
        title: `${sp.code}${sp.name ? ' · ' + sp.name : ''}`,
        body: html`<div class="row" style="margin-bottom:12px">${pill(st.status)}<span class="sec small">${KIND[sp.kind]} · ${sp.capacity} seat${sp.capacity > 1 ? 's' : ''} · ${inr(sp.price || 0)}/month</span></div>
          ${st.member ? html`<a class="li" href="#/members/${st.member.id}"><div class="main"><div class="t">${st.member.name}</div><div class="s">${st.member.company || ''} · since ${fdate(st.member.start_date)}${st.member.end_date ? ' · until ' + fdate(st.member.end_date) : ''}</div></div>${icon('chevR')}</a>` : st.who ? html`<div class="sec">${st.who}</div>` : html`<div class="sec">Free on ${fdate(date)}.</div>`}`,
        footer: store.canWrite() ? html`<button class="btn" data-edit>${icon('edit')} Edit space</button>${st.status === 'free' && sp.kind !== 'hot_desk' ? html`<button class="btn" data-dp>Day pass</button><button class="btn primary" data-assign>Assign member</button>` : ''}` : '',
      });
      s.el.querySelector('[data-edit]')?.addEventListener('click', () => { s.close(); simpleForm(store, 'spaces', sp); });
      s.el.querySelector('[data-dp]')?.addEventListener('click', () => { s.close(); bookingForm(store, null, { kind: 'day_pass', space_id: sp.id, date }); });
      s.el.querySelector('[data-assign]')?.addEventListener('click', () => {
        s.close();
        const plan = store.all('plans').find(p => p.type === (sp.kind === 'cabin' ? 'private_cabin' : 'dedicated_desk'));
        memberForm(store, null, { space_id: sp.id, plan_id: plan?.id, team_size: sp.kind === 'cabin' ? sp.capacity : 1, billing_cycle: plan?.billing_cycle, price: sp.price, credit_hours: plan?.credit_hours, deposit: sp.price, start_date: date });
      });
    },
  },
};
