import { todayIST, addDays, sum } from '../../shared/logic.js';
import { LEAD_STAGES, LEAD_STAGE_LABELS, PLAN_TYPE_LABELS, LEAD_SOURCES, optionLabel } from '../../shared/schema.js';
import { html, icon, inr, inrShort, pct, fdate, rel, pill, sheet, toast, promptSheet, emptyState, initials } from '../ui.js';
import { leadForm, convertLead } from '../forms.js';

const OPEN = ['new', 'tour_booked', 'toured', 'proposal'];
const isWide = () => matchMedia('(min-width: 1100px)').matches;

function leadCard(store, l, T) {
  const late = l.next_follow_up && l.next_follow_up < T && OPEN.includes(l.stage);
  return html`<div class="card kcard" draggable="${store.canWrite() ? 'true' : 'false'}" data-lead="${l.id}" data-act="open" data-id="${l.id}">
    <div class="t ellipsis">${l.name}</div><div class="s ellipsis">${[l.company, l.team_size > 1 ? `${l.team_size} seats` : null, l.plan_interest ? PLAN_TYPE_LABELS[l.plan_interest] : null].filter(Boolean).join(' · ')}</div>
    <div class="row" style="margin-top:8px"><span class="tiny muted grow ellipsis">${store.title('founders', l.assigned_to).split(' ')[0]}${l.next_follow_up && OPEN.includes(l.stage) ? ` · ${rel(l.next_follow_up, T)}` : ''}</span>${late ? pill('overdue', 'Late') : l.budget ? html`<span class="money tiny">${inrShort(l.budget)}</span>` : ''}</div></div>`;
}

function funnel(leads) {
  const idx = s => (s === 'lost' ? 0 : s === 'won' ? 4 : LEAD_STAGES.indexOf(s));
  const reached = i => leads.filter(l => idx(l.stage) >= i).length;
  const steps = [...OPEN, 'won'].map((s, i) => ({ s, n: reached(i) }));
  const top = Math.max(1, steps[0].n);
  return html`<div class="funnel">${steps.map((st, i) => html`<div class="f-row"><span class="sec ellipsis">${LEAD_STAGE_LABELS[st.s]}</span><div class="bar" style="width:${(st.n / top) * 100}%"></div><span class="num small">${st.n} · ${pct((st.n / top) * 100)}</span></div>`)}</div>
    <div class="tiny muted" style="margin-top:8px">Win rate ${pct(leads.length ? (leads.filter(l => l.stage === 'won').length / leads.length) * 100 : 0)} · ${leads.filter(l => l.stage === 'lost').length} lost</div>`;
}

export default {
  title: 'Leads',
  render(ctx) {
    const { store, state } = ctx;
    const T = todayIST();
    const view = state.view || 'board';
    const q = (state.q || '').toLowerCase();
    let leads = store.all('leads');
    const all = leads;
    if (state.mine) leads = leads.filter(l => l.assigned_to === store.me.id);
    if (q) leads = leads.filter(l => [l.name, l.company, l.phone, l.email].some(v => v && v.toLowerCase().includes(q)));
    const follow = all.filter(l => OPEN.includes(l.stage) && l.next_follow_up && l.next_follow_up <= T).sort((a, b) => a.next_follow_up.localeCompare(b.next_follow_up));
    const stage = state.stage || 'new';
    const bySource = LEAD_SOURCES.map(s => ({ s, n: all.filter(l => l.source === s).length, won: all.filter(l => l.source === s && l.stage === 'won').length })).filter(x => x.n);
    return html`
      <div class="page-head"><div class="tabs" style="margin:0"><button class="${view === 'board' ? 'on' : ''}" data-act="view" data-v="board">Kanban</button><button class="${view === 'list' ? 'on' : ''}" data-act="view" data-v="list">List</button><button class="${view === 'insights' ? 'on' : ''}" data-act="view" data-v="insights">Funnel</button></div>
        <div class="grow"></div>${store.canWrite() ? html`<button class="btn primary" data-act="add">${icon('plus')} Lead</button>` : ''}</div>
      ${follow.length ? html`<div class="card" style="margin-bottom:12px"><h3>${icon('phone')}<span class="grow">Follow up today · ${follow.length}</span></h3><div class="list">${follow.map(l => html`<div class="li" data-act="open" data-id="${l.id}"><div class="avatar sm">${initials(l.name)}</div><div class="main"><div class="t">${l.name}</div><div class="s">${LEAD_STAGE_LABELS[l.stage]} · ${store.title('founders', l.assigned_to)}</div></div><div class="end">${l.next_follow_up < T ? pill('overdue', rel(l.next_follow_up, T)) : pill('pending', 'Today')}</div></div>`)}</div></div>` : ''}
      ${view !== 'insights' ? html`<div class="page-head"><div class="search grow">${icon('search')}<input class="input" type="search" placeholder="Search leads" data-model="q" value="${state.q || ''}"></div><button class="chip ${state.mine ? 'on' : ''}" data-act="mine">Mine</button></div>` : ''}
      ${view === 'board' ? (isWide()
        ? html`<div class="kanban">${LEAD_STAGES.map(s => { const list = leads.filter(l => l.stage === s); return html`<div class="col" data-stage="${s}"><h4><span class="grow">${LEAD_STAGE_LABELS[s]}</span><span class="num">${list.length}</span></h4>${list.map(l => leadCard(store, l, T))}</div>`; })}</div>`
        : html`<div class="chips">${LEAD_STAGES.map(s => html`<button class="chip ${stage === s ? 'on' : ''}" data-act="stage" data-v="${s}">${LEAD_STAGE_LABELS[s]} <span class="n">${leads.filter(l => l.stage === s).length}</span></button>`)}</div>
          <div>${leads.filter(l => l.stage === stage).map(l => leadCard(store, l, T))}${leads.some(l => l.stage === stage) ? '' : emptyState('No leads in this stage', 'funnel')}</div>`)
      : view === 'list' ? html`<div class="card pad-0" style="padding:4px 14px"><div class="list">${leads.slice().sort((a, b) => (a.next_follow_up || '9').localeCompare(b.next_follow_up || '9')).map(l => html`<div class="li" data-act="open" data-id="${l.id}"><div class="avatar sm">${initials(l.name)}</div><div class="main"><div class="t">${l.name}</div><div class="s">${[l.company, optionLabel(null, l.source), store.title('founders', l.assigned_to)].filter(Boolean).join(' · ')}</div></div><div class="end">${pill(l.stage, LEAD_STAGE_LABELS[l.stage])}<span class="tiny muted">${l.next_follow_up && OPEN.includes(l.stage) ? fdate(l.next_follow_up) : ''}</span></div></div>`)}</div></div>`
      : html`<div class="grid md-2"><div class="card"><h3>Conversion funnel</h3>${funnel(all)}</div><div class="card"><h3>By source</h3>${bySource.map(x => html`<div class="bar-h"><span class="sec">${optionLabel(null, x.s)}</span><div class="progress"><i style="width:${(x.n / Math.max(...bySource.map(y => y.n))) * 100}%"></i></div><span class="num small">${x.n} · ${x.won} won</span></div>`)}</div>
        <div class="card"><h3>Open pipeline value</h3><div class="stat"><div class="value">${inr(sum(all.filter(l => OPEN.includes(l.stage)), l => l.budget))}</div><div class="foot">monthly budget of open leads</div></div></div>
        <div class="card"><h3>Lost reasons</h3>${all.filter(l => l.stage === 'lost').length ? html`<div class="list">${all.filter(l => l.stage === 'lost').map(l => html`<div class="li" data-act="open" data-id="${l.id}"><div class="main"><div class="t">${l.name}</div><div class="s">${l.lost_reason || '—'}</div></div></div>`)}</div>` : emptyState('No lost leads', 'funnel')}</div></div>`}`;
  },
  mount(el, ctx) {
    const { store } = ctx;
    const open = ctx.query.get('open');
    if (open && !ctx.state._opened) { ctx.state._opened = true; const l = store.get('leads', open); if (l) leadSheet(store, l); }
    // desktop kanban drag & drop
    el.querySelectorAll('.kcard[draggable=true]').forEach(c => c.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', c.dataset.lead); }));
    el.querySelectorAll('.kanban .col').forEach(col => {
      col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', async e => { e.preventDefault(); col.classList.remove('over'); const l = store.get('leads', e.dataTransfer.getData('text/plain')); if (l) moveStage(store, l, col.dataset.stage); });
    });
  },
  actions: {
    view: (el, ctx) => { ctx.state.view = el.dataset.v; ctx.rerender(); },
    stage: (el, ctx) => { ctx.state.stage = el.dataset.v; ctx.rerender(); },
    mine: (_el, ctx) => { ctx.state.mine = !ctx.state.mine; ctx.rerender(); },
    add: (_el, ctx) => leadForm(ctx.store),
    open: (el, ctx) => leadSheet(ctx.store, ctx.store.get('leads', el.dataset.id)),
  },
};

async function moveStage(store, l, stage) {
  if (stage === l.stage) return;
  if (stage === 'won' && !l.member_id) return convertLead(store, l);
  let extra = {};
  if (stage === 'lost') { const r = await promptSheet(`Why was ${l.name} lost?`, { label: 'Reason', okLabel: 'Mark lost' }); if (!r) return; extra = { lost_reason: r, next_follow_up: null }; }
  const prev = { stage: l.stage, lost_reason: l.lost_reason, next_follow_up: l.next_follow_up };
  const res = await store.save('leads', { stage, ...extra }, l);
  if (!res.ok) return toast(Object.values(res.errors).join(' '), { error: true });
  toast(`${l.name} → ${LEAD_STAGE_LABELS[stage]}`, { undo: () => store.save('leads', prev, store.get('leads', l.id)) });
}

function leadSheet(store, l) {
  const T = todayIST();
  const idx = OPEN.indexOf(l.stage);
  const phone = (l.phone || '').replace(/[^\d]/g, '');
  const s = sheet({
    title: l.name,
    body: html`<div class="row wrap" style="gap:6px;margin-bottom:12px">${pill(l.stage, LEAD_STAGE_LABELS[l.stage])}${l.next_follow_up && OPEN.includes(l.stage) ? pill(l.next_follow_up < T ? 'overdue' : 'pending', `Follow up ${rel(l.next_follow_up, T)}`) : ''}</div>
      <dl class="kv"><dt>Company</dt><dd>${l.company || '—'}</dd><dt>Team size</dt><dd>${l.team_size || 1}</dd><dt>Interested in</dt><dd>${l.plan_interest ? PLAN_TYPE_LABELS[l.plan_interest] : '—'}</dd><dt>Budget</dt><dd class="money">${l.budget ? inr(l.budget) + '/mo' : '—'}</dd><dt>Source</dt><dd>${optionLabel(null, l.source)}</dd><dt>Assigned to</dt><dd>${store.title('founders', l.assigned_to) || '—'}</dd><dt>Phone</dt><dd>${l.phone || '—'}</dd><dt>Email</dt><dd>${l.email || '—'}</dd>${l.lost_reason ? html`<dt>Lost because</dt><dd>${l.lost_reason}</dd>` : ''}${l.member_id ? html`<dt>Member</dt><dd><a href="#/members/${l.member_id}">${store.title('members', l.member_id)}</a></dd>` : ''}</dl>
      ${l.notes ? html`<div class="divider"></div><div class="small sec" style="white-space:pre-wrap">${l.notes}</div>` : ''}
      <div class="btns" style="margin-top:14px">${l.phone ? html`<a class="btn sm" href="tel:${l.phone}">${icon('phone')} Call</a><a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/${phone.length === 10 ? '91' + phone : phone}">${icon('wa')} WhatsApp</a>` : ''}</div>
      ${store.canWrite() && OPEN.includes(l.stage) ? html`<div class="divider"></div><div class="small sec" style="margin-bottom:8px">Move to</div><div class="chips">${OPEN.filter(x => x !== l.stage).map(x => html`<button class="chip" data-stage="${x}">${LEAD_STAGE_LABELS[x]}</button>`)}<button class="chip" data-stage="lost">Lost…</button></div>
        <div class="small sec" style="margin:8px 0">Next follow-up</div><div class="chips">${[['Today', 0], ['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7]].map(([lbl, d]) => html`<button class="chip" data-fu="${d}">${lbl}</button>`)}</div>` : ''}`,
    footer: store.canWrite() ? html`<button class="btn" data-edit>${icon('edit')} Edit</button>${l.stage !== 'won' ? html`<button class="btn primary" data-convert>${icon('users')} Won → member</button>` : ''}` : '',
  });
  s.el.addEventListener('click', async e => {
    const st = e.target.closest('[data-stage]'); if (st) { s.close(); moveStage(store, l, st.dataset.stage); }
    const fu = e.target.closest('[data-fu]'); if (fu) { s.close(); await store.save('leads', { next_follow_up: addDays(T, Number(fu.dataset.fu)) }, l); toast('Follow-up set'); }
  });
  s.el.querySelector('[data-edit]')?.addEventListener('click', () => { s.close(); leadForm(store, l); });
  s.el.querySelector('[data-convert]')?.addEventListener('click', () => { s.close(); convertLead(store, l); });
}
