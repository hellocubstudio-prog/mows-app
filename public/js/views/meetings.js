import { todayIST } from '../../shared/logic.js';
import { html, icon, fdate, pill, emptyState, toast } from '../ui.js';
import { meetingForm } from '../forms.js';

function list(ctx) {
  const { store, state } = ctx;
  const tab = state.tab || 'meetings';
  const meetings = store.all('meetings').slice().sort((a, b) => b.date.localeCompare(a.date));
  const head = html`<div class="tabs">${[['meetings', 'Meetings'], ['decisions', 'Decisions log'], ['actions', 'Action items']].map(([k, l]) => html`<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`)}</div>`;
  if (tab === 'decisions') {
    const all = meetings.flatMap(m => (m.decisions || []).map(d => ({ ...d, m })));
    return html`${head}<div class="card pad-0" style="padding:4px 14px">${all.length ? html`<div class="list">${all.map(d => html`<a class="li" href="#/meetings/${d.m.id}"><div class="main"><div class="t" style="white-space:normal">${d.text}</div><div class="s">${fdate(d.date || d.m.date)} · ${d.m.title}</div></div></a>`)}</div>` : emptyState('No decisions logged', 'chat')}</div>`;
  }
  if (tab === 'actions') {
    const all = meetings.flatMap(m => (m.actions || []).map((a, i) => ({ ...a, i, m })));
    return html`${head}<div class="card pad-0" style="padding:4px 14px">${all.length ? html`<div class="list">${all.map(a => { const t = a.task_id ? store.get('tasks', a.task_id) : null; return html`<div class="li"><div class="main"><div class="t">${a.text}</div><div class="s">${store.title('founders', a.owner_id)} · ${a.due ? fdate(a.due) : 'no date'} · ${a.m.title}</div></div><div class="end">${t ? html`<a href="#/tasks?open=${t.id}">${pill(t.status)}</a>` : store.canWrite() ? html`<button class="btn sm" data-act="mktask" data-m="${a.m.id}" data-i="${a.i}">Make task</button>` : ''}</div></div>`; })}</div>` : emptyState('No action items', 'checks')}</div>`;
  }
  return html`${head}<div class="page-head"><div class="grow"></div>${store.canWrite() ? html`<button class="btn primary" data-act="add">${icon('plus')} Meeting</button>` : ''}</div>
    <div class="card pad-0" style="padding:4px 14px">${meetings.length ? html`<div class="list">${meetings.map(m => html`<a class="li" href="#/meetings/${m.id}"><div class="avatar">${icon('chat')}</div><div class="main"><div class="t">${m.title}</div><div class="s">${fdate(m.date)} · ${(m.decisions || []).length} decisions · ${(m.actions || []).length} actions</div></div>${icon('chevR', 'muted')}</a>`)}</div>` : emptyState('No meetings yet', 'chat')}</div>`;
}

function detail(ctx, m) {
  const { store } = ctx;
  return html`<div class="page-head"><button class="btn sm ghost" data-go="#/meetings">${icon('chevL')} Meetings</button><div class="grow"></div>${store.canWrite() ? html`<button class="btn sm" data-act="edit">${icon('edit')} Edit</button>` : ''}</div>
    <div class="display" style="font-size:24px">${m.title}</div><div class="sec" style="margin-bottom:14px">${fdate(m.date)}</div>
    <div class="split"><div class="stack"><div class="card"><h3>Agenda</h3><div style="white-space:pre-wrap" class="small">${m.agenda || '—'}</div></div><div class="card"><h3>Notes</h3><div style="white-space:pre-wrap" class="small">${m.notes || '—'}</div></div></div>
    <div class="stack"><div class="card"><h3>Decisions</h3>${(m.decisions || []).length ? html`<div class="list">${m.decisions.map(d => html`<div class="li" style="cursor:default"><div class="main"><div class="small" style="white-space:normal">${d.text}</div></div></div>`)}</div>` : html`<div class="muted small">None</div>`}</div>
      <div class="card"><h3>Action items</h3>${(m.actions || []).length ? html`<div class="list">${m.actions.map((a, i) => { const t = a.task_id ? store.get('tasks', a.task_id) : null; return html`<div class="li" style="cursor:default"><div class="main"><div class="t">${a.text}</div><div class="s">${store.title('founders', a.owner_id)} · ${a.due ? fdate(a.due) : 'no date'}</div></div><div class="end">${t ? html`<a href="#/tasks?open=${t.id}">${pill(t.status)}</a>` : store.canWrite() ? html`<button class="btn sm" data-act="mktask" data-m="${m.id}" data-i="${i}">Make task</button>` : ''}</div></div>`; })}</div>` : html`<div class="muted small">None</div>`}</div></div></div>`;
}

export default {
  title: ctx => (ctx.params[0] ? 'Founder meeting' : 'Founder meetings'),
  render(ctx) {
    if (ctx.params[0]) { const m = ctx.store.get('meetings', ctx.params[0]); return m && !m.deleted ? detail(ctx, m) : emptyState('Meeting not found', 'chat'); }
    return list(ctx);
  },
  actions: {
    tab: (el, ctx) => { ctx.state.tab = el.dataset.v; ctx.rerender(); },
    add: (_el, ctx) => meetingForm(ctx.store, null, { title: `Founders sync · ${fdate(todayIST())}`, agenda: '1. Numbers\n2. Pipeline\n3. Facility\n4. AOB' }),
    edit: (_el, ctx) => meetingForm(ctx.store, ctx.store.get('meetings', ctx.params[0])),
    mktask: async (el, ctx) => {
      const { store } = ctx; const m = store.get('meetings', el.dataset.m); const i = Number(el.dataset.i); const a = m.actions[i];
      const r = await store.save('tasks', { title: a.text, owner_id: a.owner_id || store.me.id, due_date: a.due || null, area: 'ops', status: 'todo', meeting_id: m.id, notes: `From meeting: ${m.title} (${fdate(m.date)})` });
      if (!r.ok) return toast(Object.values(r.errors).join(' '), { error: true });
      const actions = m.actions.map((x, j) => (j === i ? { ...x, task_id: r.record.id } : x));
      await store.save('meetings', { actions }, m);
      toast('Task created');
    },
  },
};
