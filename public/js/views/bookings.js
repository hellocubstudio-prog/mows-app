import { todayIST, addDays, weekStart, toMin, nowTimeIST, sum } from '../../shared/logic.js';
import { html, raw, icon, inr, fdate, fdow, ftime, pill, emptyState } from '../ui.js';
import { bookingForm } from '../forms.js';

const START_H = 8, END_H = 21, ROW = 52, HEAD = 36;

function who(store, b) { return b.member_id ? store.title('members', b.member_id) : b.guest_name || 'Walk-in'; }

function dayView(ctx, date) {
  const { store } = ctx;
  const rooms = store.all('spaces').filter(s => s.kind === 'meeting_room').sort((a, b) => a.code.localeCompare(b.code));
  const list = store.all('bookings').filter(b => b.date === date && b.status === 'confirmed');
  const mr = list.filter(b => b.kind === 'meeting_room');
  const dp = list.filter(b => b.kind === 'day_pass');
  const hours = Array.from({ length: END_H - START_H }, (_, i) => START_H + i);
  const T = todayIST(); const nowM = toMin(nowTimeIST());
  const nowTop = HEAD + (nowM - START_H * 60) / 60 * ROW;
  return html`
    <div class="card" style="padding:10px 8px 12px"><div class="daygrid" style="--cols:${rooms.length}">
      <div class="h" style="height:${HEAD}px"></div>${rooms.map(r => html`<div class="h" style="height:${HEAD}px">${r.code} · ${r.name || ''}</div>`)}
      ${hours.map(h => html`<div class="tl">${ftime(`${String(h).padStart(2, '0')}:00`).replace(':00', '')}</div>${rooms.map(r => html`<div class="slot" style="height:${ROW}px" data-act="slot" data-room="${r.id}" data-h="${h}"></div>`)}`)}
      ${mr.map(b => { const ci = rooms.findIndex(r => r.id === b.space_id); if (ci < 0) return ''; const top = HEAD + (toMin(b.start_time) - START_H * 60) / 60 * ROW; const h = (toMin(b.end_time) - toMin(b.start_time)) / 60 * ROW;
        return html`<div class="bk ${b.member_id ? '' : 'walk'}" data-act="open" data-id="${b.id}" style="top:${top + 1}px;height:${Math.max(22, h - 2)}px;left:calc(44px + (100% - 44px) * ${ci} / ${rooms.length} + 3px);width:calc((100% - 44px) / ${rooms.length} - 6px)"><b>${who(store, b)}</b>${b.start_time}–${b.end_time}${b.charge ? raw(` · ${inr(b.charge)}`) : ''}</div>`; })}
      ${date === T && nowM >= START_H * 60 && nowM <= END_H * 60 ? html`<div class="now" style="top:${nowTop}px"></div>` : ''}
    </div></div>
    <div class="card"><h3><span class="grow">Day passes & walk-ins · ${dp.length}</span>${store.canWrite() ? html`<button class="btn sm" data-act="daypass">${icon('plus')} Day pass</button>` : ''}</h3>
      ${dp.length ? html`<div class="list">${dp.map(b => html`<div class="li" data-act="open" data-id="${b.id}"><div class="avatar sm">${icon('walk')}</div><div class="main"><div class="t">${who(store, b)}</div><div class="s">${b.space_id ? store.title('spaces', b.space_id) : 'Any hot desk'}${b.guest_phone ? ' · ' + b.guest_phone : ''}</div></div><div class="end">${b.charge ? html`<span class="money">${inr(b.charge)}</span>` : html`<span class="tiny muted">On plan</span>`}</div></div>`)}</div>` : emptyState('No day passes', 'walk')}</div>`;
}

function weekView(ctx, date) {
  const { store } = ctx;
  const start = weekStart(date); const T = todayIST();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const all = store.all('bookings').filter(b => b.status === 'confirmed' && b.date >= start && b.date <= days[6]);
  return html`<div class="week">${days.map(d => { const list = all.filter(b => b.date === d).sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));
    return html`<div class="card tight day ${d === T ? 'today' : ''}"><div class="row" style="margin-bottom:6px"><b class="grow">${fdow(d)} ${d.slice(8)}</b><button class="subtle-link" data-act="gotoday" data-d="${d}">${list.length}</button></div>
      ${list.map(b => html`<div class="li" style="min-height:44px;padding:6px 0" data-act="open" data-id="${b.id}"><div class="main"><div class="small ellipsis"><b>${b.kind === 'day_pass' ? 'Day pass' : store.title('spaces', b.space_id).split(' ·')[0]}</b> ${b.start_time || ''}</div><div class="tiny muted ellipsis">${who(store, b)}</div></div></div>`)}
    </div>`; })}</div>`;
}

export default {
  title: 'Bookings',
  render(ctx) {
    const { state, query, store } = ctx;
    const T = todayIST();
    const date = state.date || query.get('date') || T;
    const mode = state.mode || 'day';
    const dayList = store.all('bookings').filter(b => b.date === date && b.status === 'confirmed');
    return html`<div class="cal-head">
      <div class="tabs" style="margin:0"><button class="${mode === 'day' ? 'on' : ''}" data-act="mode" data-v="day">Day</button><button class="${mode === 'week' ? 'on' : ''}" data-act="mode" data-v="week">Week</button></div><div class="spacer"></div>
      ${store.canWrite() ? html`<button class="btn primary" data-act="new">${icon('plus')} Book room</button>` : ''}</div>
      <div class="cal-head"><button class="icon-btn" data-act="shift" data-v="-1" aria-label="Previous">${icon('chevL')}</button><input class="input" type="date" style="max-width:180px;flex:1" data-model="date" value="${date}"><button class="icon-btn" data-act="shift" data-v="1" aria-label="Next">${icon('chevR')}</button>
      ${date !== T ? html`<button class="btn sm" data-act="today">Today</button>` : ''}</div>
      ${mode === 'day' ? html`<div class="row wrap small sec" style="margin-bottom:10px;gap:14px"><span>${fdate(date)}</span><span>${dayList.filter(b => b.kind === 'meeting_room').length} room bookings</span><span>${sum(dayList, b => b.charge) ? `${inr(sum(dayList, b => b.charge))} chargeable` : ''}</span><span class="muted">Tap an empty slot to book</span></div>` : ''}
      ${mode === 'day' ? dayView(ctx, date) : weekView(ctx, date)}`;
  },
  actions: {
    mode: (el, ctx) => { ctx.state.mode = el.dataset.v; ctx.rerender(); },
    shift: (el, ctx) => { const d = ctx.state.date || ctx.query.get('date') || todayIST(); ctx.state.date = addDays(d, Number(el.dataset.v) * (ctx.state.mode === 'week' ? 7 : 1)); ctx.rerender(); },
    today: (_el, ctx) => { ctx.state.date = todayIST(); ctx.rerender(); },
    gotoday: (el, ctx) => { ctx.state.date = el.dataset.d; ctx.state.mode = 'day'; ctx.rerender(); },
    new: (_el, ctx) => bookingForm(ctx.store, null, { date: ctx.state.date || todayIST() }),
    daypass: (_el, ctx) => bookingForm(ctx.store, null, { kind: 'day_pass', date: ctx.state.date || todayIST() }),
    slot: (el, ctx) => { if (!ctx.store.canWrite()) return; const h = Number(el.dataset.h); bookingForm(ctx.store, null, { space_id: el.dataset.room, date: ctx.state.date || ctx.query.get('date') || todayIST(), start_time: `${String(h).padStart(2, '0')}:00`, end_time: `${String(h + 1).padStart(2, '0')}:00` }); },
    open: (el, ctx) => bookingForm(ctx.store, ctx.store.get('bookings', el.dataset.id)),
  },
};
