import { todayIST } from '../../shared/logic.js';
import { TASK_AREAS, optionLabel } from '../../shared/schema.js';
import { html, icon, fdate, ftime, rel, pill, emptyState, toast } from '../ui.js';
import { taskForm } from '../forms.js';

const STATUS = ['todo', 'in_progress', 'done'];
const LABEL = { todo: 'To do', in_progress: 'In progress', done: 'Done' };

function row(store, t, T) {
  const late = t.status !== 'done' && t.due_date && t.due_date < T;
  const subs = t.subtasks || [];
  return html`<div class="li"><input type="checkbox" ${t.status === 'done' ? 'checked' : ''} data-act="toggle" data-id="${t.id}" style="width:22px;height:22px;accent-color:var(--solid)" aria-label="Done" ${store.canWrite() ? '' : 'disabled'}>
    <div class="main" data-act="open" data-id="${t.id}"><div class="t" style="${t.status === 'done' ? 'text-decoration:line-through;color:var(--muted)' : ''}">${t.title}</div>
      <div class="s">${store.title('founders', t.owner_id).split(' ')[0] || 'Unassigned'} · ${optionLabel(null, t.area)}${t.due_date ? ` · ${t.due_date === T ? 'today' : fdate(t.due_date)}${t.due_time ? ' ' + ftime(t.due_time) : ''}` : ''}${subs.length ? ` · ${subs.filter(s => s.done).length}/${subs.length} subtasks` : ''}</div></div>
    <div class="end">${late ? pill('overdue', rel(t.due_date, T)) : pill(t.status)}</div></div>`;
}

export default {
  title: 'Tasks',
  render(ctx) {
    const { store, state } = ctx; const T = todayIST();
    const f = state.f || 'mine';
    let rows = store.all('tasks');
    const counts = { mine: rows.filter(t => t.owner_id === store.me.id && t.status !== 'done').length, all: rows.filter(t => t.status !== 'done').length, overdue: rows.filter(t => t.status !== 'done' && t.due_date && t.due_date < T).length, done: rows.filter(t => t.status === 'done').length };
    if (f === 'mine') rows = rows.filter(t => t.owner_id === store.me.id && t.status !== 'done');
    if (f === 'all') rows = rows.filter(t => t.status !== 'done');
    if (f === 'overdue') rows = rows.filter(t => t.status !== 'done' && t.due_date && t.due_date < T);
    if (f === 'done') rows = rows.filter(t => t.status === 'done');
    if (state.area) rows = rows.filter(t => t.area === state.area);
    rows = rows.slice().sort((a, b) => ((a.due_date || '9999') + (a.due_time || '')).localeCompare((b.due_date || '9999') + (b.due_time || '')));
    const groups = f === 'done' ? [['done', rows]] : STATUS.filter(s => s !== 'done').map(s => [s, rows.filter(t => t.status === s)]);
    return html`<div class="tabs">${[['mine', 'Mine'], ['all', 'All'], ['overdue', 'Overdue'], ['done', 'Done']].map(([k, l]) => html`<button class="${f === k ? 'on' : ''}" data-act="f" data-v="${k}">${l} <span class="n">${counts[k]}</span></button>`)}</div>
      <div class="page-head"><div class="chips" style="margin:0;flex:1">${TASK_AREAS.map(a => html`<button class="chip ${state.area === a ? 'on' : ''}" data-act="area" data-v="${a}">${optionLabel(null, a)}</button>`)}</div>${store.canWrite() ? html`<button class="btn primary" data-act="add">${icon('plus')} Task</button>` : ''}</div>
      ${rows.length ? html`<div class="grid ${f === 'done' ? '' : 'md-2'}">${groups.map(([s, list]) => html`<div class="card"><h3>${LABEL[s]} <span class="muted">${list.length}</span></h3>${list.length ? html`<div class="list">${list.map(t => row(store, t, T))}</div>` : html`<div class="muted small">Nothing here</div>`}</div>`)}</div>` : emptyState(f === 'mine' ? 'You have no open tasks' : 'No tasks', 'checks')}`;
  },
  mount(el, ctx) {
    const open = ctx.query.get('open');
    if (open && !ctx.state._opened) { ctx.state._opened = true; const t = ctx.store.get('tasks', open); if (t) taskForm(ctx.store, t); }
  },
  actions: {
    f: (el, ctx) => { ctx.state.f = el.dataset.v; ctx.rerender(); },
    area: (el, ctx) => { ctx.state.area = ctx.state.area === el.dataset.v ? null : el.dataset.v; ctx.rerender(); },
    add: (_el, ctx) => taskForm(ctx.store, null, ctx.state.area ? { area: ctx.state.area } : {}),
    open: (el, ctx) => taskForm(ctx.store, ctx.store.get('tasks', el.dataset.id)),
    toggle: async (el, ctx) => {
      const t = ctx.store.get('tasks', el.dataset.id); const prev = t.status;
      await ctx.store.save('tasks', { status: prev === 'done' ? 'todo' : 'done' }, t);
      if (prev !== 'done') toast('Task done', { undo: () => ctx.store.save('tasks', { status: prev }, ctx.store.get('tasks', t.id)) });
    },
  },
};
