import { todayIST } from '../../shared/logic.js';
import { optionLabel } from '../../shared/schema.js';
import { html, icon, inr, fdate, ftime, rel, pill, emptyState, sheet } from '../ui.js';
import { eventForm, simpleForm } from '../forms.js';

export default {
  title: 'Community & events',
  render(ctx) {
    const { store, state } = ctx; const T = todayIST();
    const tab = state.tab || 'events';
    const head = html`<div class="tabs">${[['events', 'Events'], ['announcements', 'Announcements']].map(([k, l]) => html`<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`)}</div>`;
    if (tab === 'events') {
      const ev = store.all('events');
      const up = ev.filter(e => e.date >= T).sort((a, b) => a.date.localeCompare(b.date));
      const past = ev.filter(e => e.date < T).sort((a, b) => b.date.localeCompare(a.date));
      const item = e => html`<div class="li" data-act="event" data-id="${e.id}"><div class="avatar" style="flex-direction:column;line-height:1.05"><b style="font-size:15px">${e.date.slice(8)}</b><span class="tiny">${fdate(e.date).slice(3, 6)}</span></div><div class="main"><div class="t">${e.title}</div><div class="s">${e.start_time ? ftime(e.start_time) + ' · ' : ''}${e.location || ''}${e.fee ? ' · ' + inr(e.fee) : ' · Free'}</div></div><div class="end"><span class="num small">${(e.attendees || []).length}${e.capacity ? '/' + e.capacity : ''}</span><span class="tiny muted">going</span></div></div>`;
      return html`${head}<div class="page-head"><div class="grow"></div>${store.canWrite() ? html`<button class="btn primary" data-act="addevent">${icon('plus')} Event</button>` : ''}</div>
        <div class="card"><h3>Upcoming</h3>${up.length ? html`<div class="list">${up.map(item)}</div>` : emptyState('No upcoming events', 'spark')}</div>
        <div class="card"><h3>Past</h3>${past.length ? html`<div class="list">${past.map(item)}</div>` : emptyState('No past events', 'spark')}</div>`;
    }
    const ann = store.all('announcements').slice().sort((a, b) => b.date.localeCompare(a.date));
    return html`${head}<div class="page-head"><div class="grow sec small">A log of what was sent to members</div>${store.canWrite() ? html`<button class="btn primary" data-act="addann">${icon('plus')} Announcement</button>` : ''}</div>
      <div class="card pad-0" style="padding:4px 14px">${ann.length ? html`<div class="list">${ann.map(a => html`<div class="li" data-act="ann" data-id="${a.id}"><div class="main"><div class="t">${a.title}</div><div class="s">${fdate(a.date)} · ${optionLabel(null, a.channel)} · ${a.audience || ''}</div><div class="s" style="white-space:normal">${(a.body || '').slice(0, 140)}</div></div></div>`)}</div>` : emptyState('No announcements yet', 'chat')}</div>`;
  },
  actions: {
    tab: (el, ctx) => { ctx.state.tab = el.dataset.v; ctx.rerender(); },
    addevent: (_el, ctx) => eventForm(ctx.store),
    event: (el, ctx) => {
      const e = ctx.store.get('events', el.dataset.id);
      const s = sheet({
        title: e.title,
        body: html`<dl class="kv"><dt>Date</dt><dd>${fdate(e.date)} (${rel(e.date)})</dd><dt>Time</dt><dd>${e.start_time ? ftime(e.start_time) : '—'}${e.end_time ? ' – ' + ftime(e.end_time) : ''}</dd><dt>Where</dt><dd>${e.location || '—'}</dd><dt>Fee</dt><dd class="money">${e.fee ? inr(e.fee) : 'Free'}</dd><dt>Going</dt><dd>${(e.attendees || []).length}${e.capacity ? ' of ' + e.capacity : ''}</dd></dl>
          ${e.description ? html`<p class="sec small">${e.description}</p>` : ''}<div class="divider"></div><div class="small sec" style="margin-bottom:6px">Attendees</div>${(e.attendees || []).length ? html`<div class="list">${e.attendees.map(a => html`<div class="li" style="min-height:44px;cursor:default"><div class="main"><div class="small">${a.name}</div></div>${a.member_id ? pill('active', 'Member') : pill('pending', 'Guest')}</div>`)}</div>` : html`<div class="muted small">No one yet</div>`}`,
        footer: ctx.store.canWrite() ? html`<button class="btn primary" data-edit>${icon('edit')} Edit / attendees</button>` : '',
      });
      s.el.querySelector('[data-edit]')?.addEventListener('click', () => { s.close(); eventForm(ctx.store, e); });
    },
    addann: (_el, ctx) => simpleForm(ctx.store, 'announcements', null, { date: todayIST(), audience: 'All members' }),
    ann: (el, ctx) => simpleForm(ctx.store, 'announcements', ctx.store.get('announcements', el.dataset.id)),
  },
};
