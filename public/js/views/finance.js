import { todayIST, monthKey, monthsBack, addMonths, revenueForMonth, expensesForMonth, incomeByCategory, expenseByCategory, accountBalances, cashFlow, occupancy, monthOccupancy, sum, round2, daysBetween } from '../../shared/logic.js';
import { EXPENSE_CATEGORIES, optionLabel } from '../../shared/schema.js';
import { html, icon, inr, inrShort, pct, fdate, fmonth, rel, pill, lineChart, barChart, emptyState, toast, promptSheet } from '../ui.js';
import { txForm, simpleForm } from '../forms.js';
import { api } from '../store.js';

const TABS = [['overview', 'Overview'], ['transactions', 'Transactions'], ['budgets', 'Budgets'], ['recurring', 'Recurring bills'], ['loans', 'Loans / EMIs'], ['founders', 'Founders'], ['reports', 'Reports']];
const cat = c => optionLabel(null, c);

function monthPicker(state, key) {
  return html`<div class="row"><button class="icon-btn" data-act="mshift" data-v="-1" aria-label="Previous month">${icon('chevL')}</button><b class="display" style="min-width:96px;text-align:center">${fmonth(key)}</b><button class="icon-btn" data-act="mshift" data-v="1" aria-label="Next month">${icon('chevR')}</button></div>`;
}

function overview(ctx, key) {
  const { store } = ctx; const data = store.snapshot();
  const bal = accountBalances(data);
  const rev = revenueForMonth(data, key), exp = expensesForMonth(data, key);
  const months = monthsBack(key, 6);
  const budgets = store.all('budgets').filter(b => b.month === key);
  const ebc = expenseByCategory(data, key);
  return html`<div class="grid md-3" style="margin-bottom:12px">${store.all('accounts').map(a => html`<div class="card tight stat" data-act="acc" data-id="${a.id}" style="cursor:pointer"><div class="label">${a.name} <span class="muted">· ${a.type.toUpperCase()}</span></div><div class="value">${inr(bal[a.id])}</div></div>`)}</div>
    <div class="kpis" style="margin-bottom:12px"><div class="card tight stat"><div class="label">Revenue</div><div class="value">${inr(rev)}</div><div class="foot">ex-GST, ${fmonth(key)}</div></div><div class="card tight stat"><div class="label">Expenses</div><div class="value">${inr(exp)}</div></div><div class="card tight stat"><div class="label">Profit</div><div class="value ${rev - exp < 0 ? 'danger-text' : ''}">${inr(rev - exp)}</div></div><div class="card tight stat"><div class="label">Margin</div><div class="value">${rev ? pct(((rev - exp) / rev) * 100) : '—'}</div></div></div>
    <div class="split"><div class="card"><h3>Profit · last 6 months</h3>${lineChart(months.map(k => ({ label: fmonth(k).slice(0, 3), tip: fmonth(k), value: revenueForMonth(data, k) - expensesForMonth(data, k) })), { height: 200 })}</div>
    <div class="card"><h3><span class="grow">Budget vs actual</span><a class="subtle-link" data-act="tab" data-v="budgets">Edit</a></h3>${budgets.length ? budgets.slice().sort((a, b) => b.amount - a.amount).map(b => { const a = ebc[b.category] || 0; const p = b.amount ? (a / b.amount) * 100 : 0; return html`<div style="margin-bottom:10px"><div class="row small"><span class="grow ellipsis">${cat(b.category)}</span><span class="money ${p > 100 ? 'danger-text' : ''}">${inrShort(a)} / ${inrShort(b.amount)}</span></div><div class="progress ${p > 100 ? 'over' : ''}" style="margin-top:5px"><i style="width:${Math.min(100, p)}%"></i></div></div>`; }) : emptyState('No budgets for this month', 'wallet')}</div></div>`;
}

function transactions(ctx, key) {
  const { store, state } = ctx;
  const type = state.ttype || 'all';
  let rows = store.all('transactions').filter(t => t.date.startsWith(key));
  const pays = store.all('payments').filter(p => p.date.startsWith(key)).map(p => ({ id: p.id, _pay: true, date: p.date, type: 'income', category: p.category, amount: p.amount, account_id: p.account_id, description: p.member_id ? `${store.title('members', p.member_id)}${p.invoice_id ? ' · ' + store.title('invoices', p.invoice_id) : ''}` : p.reference || 'Payment' }));
  rows = rows.concat(pays);
  if (type !== 'all') rows = rows.filter(t => t.type === type);
  if (state.tcat) rows = rows.filter(t => t.category === state.tcat);
  rows.sort((a, b) => b.date.localeCompare(a.date));
  const cats = [...new Set(store.all('transactions').filter(t => t.type === 'expense').map(t => t.category))];
  return html`<div class="page-head">${monthPicker(state, key)}<div class="grow"></div>${store.canWrite() ? html`<button class="btn primary" data-act="addtx" data-v="expense">${icon('plus')} Expense</button><button class="btn" data-act="addtx" data-v="income">Income</button><button class="btn" data-act="addtx" data-v="transfer">Transfer</button>` : ''}</div>
    <div class="chips">${['all', 'income', 'expense', 'transfer'].map(t => html`<button class="chip ${type === t ? 'on' : ''}" data-act="ttype" data-v="${t}">${cat(t)}</button>`)}<select class="input" style="max-width:190px;min-height:36px;padding:4px 36px 4px 12px;font-size:13px" data-model="tcat"><option value="">All categories</option>${cats.map(c => html`<option value="${c}" ${state.tcat === c ? 'selected' : ''}>${cat(c)}</option>`)}</select></div>
    <div class="row small sec" style="margin-bottom:8px;gap:16px"><span>In ${inr(sum(rows.filter(r => r.type === 'income'), r => r.amount))}</span><span>Out ${inr(sum(rows.filter(r => r.type === 'expense'), r => r.amount))}</span></div>
    <div class="card pad-0" style="padding:4px 14px">${rows.length ? html`<div class="list">${rows.map(t => html`<div class="li" data-act="${t._pay ? 'payrow' : 'edittx'}" data-id="${t.id}"><div class="avatar sm">${icon(t.type === 'income' ? 'download' : t.type === 'transfer' ? 'refresh' : 'upload')}</div><div class="main"><div class="t">${t.description || cat(t.category)}</div><div class="s">${fdate(t.date)} · ${cat(t.category)} · ${store.title('accounts', t.account_id)}${t.type === 'transfer' ? ' → ' + store.title('accounts', t.to_account_id) : ''}</div></div><div class="end"><span class="money">${t.type === 'expense' ? '−' : t.type === 'income' ? '+' : ''}${inr(t.amount)}</span></div></div>`)}</div>` : emptyState('No transactions', 'wallet')}</div>`;
}

function budgets(ctx, key) {
  const { store, state } = ctx; const data = store.snapshot();
  const ebc = expenseByCategory(data, key);
  const list = store.all('budgets').filter(b => b.month === key);
  const tb = sum(list, b => b.amount), ta = sum(Object.values(ebc));
  return html`<div class="page-head">${monthPicker(state, key)}<div class="grow"></div>${store.canWrite() ? html`<button class="btn" data-act="copybudget">Copy last month</button><button class="btn primary" data-act="addbudget">${icon('plus')} Budget</button>` : ''}</div>
    <div class="kpis" style="margin-bottom:12px"><div class="card tight stat"><div class="label">Budgeted</div><div class="value">${inr(tb)}</div></div><div class="card tight stat"><div class="label">Spent</div><div class="value ${ta > tb && tb ? 'danger-text' : ''}">${inr(ta)}</div></div></div>
    <div class="card">${EXPENSE_CATEGORIES.map(c => { const b = list.find(x => x.category === c); const a = ebc[c] || 0; if (!b && !a) return ''; const p = b?.amount ? (a / b.amount) * 100 : 0;
      return html`<div class="li" data-act="${b ? 'editbudget' : 'addbudget'}" data-id="${b?.id || ''}" data-cat="${c}"><div class="main"><div class="t">${cat(c)}</div><div class="progress ${p > 100 ? 'over' : ''}" style="margin-top:6px"><i style="width:${Math.min(100, p)}%"></i></div></div><div class="end"><span class="money small">${inr(a)}</span><span class="tiny muted">${b ? 'of ' + inr(b.amount) : 'no budget'}</span></div></div>`; })}</div>`;
}

function recurring(ctx) {
  const { store } = ctx; const T = todayIST(); const mk = monthKey(T);
  const rows = store.all('recurring').slice().sort((a, b) => a.day_of_month - b.day_of_month);
  return html`<div class="page-head"><div class="grow sec small">Monthly total ${inr(sum(rows.filter(r => r.active), r => r.amount))}</div>${store.canWrite() ? html`<button class="btn primary" data-act="addrec">${icon('plus')} Bill</button>` : ''}</div>
    <div class="card pad-0" style="padding:4px 14px"><div class="list">${rows.map(r => { const due = `${mk}-${String(r.day_of_month).padStart(2, '0')}`; const paid = r.last_paid_month === mk; const d = daysBetween(T, due);
      return html`<div class="li"><div class="main" data-act="editrec" data-id="${r.id}"><div class="t">${r.name}</div><div class="s">${cat(r.category)} · day ${r.day_of_month} · ${r.vendor || ''}</div></div><div class="end"><span class="money">${inr(r.amount)}</span>${!r.active ? pill('ended', 'Off') : paid ? pill('paid') : html`<span class="row" style="gap:6px">${pill(d < 0 ? 'overdue' : 'pending', d < 0 ? 'Overdue' : 'Due ' + rel(due, T))}${store.canWrite() ? html`<button class="btn sm" data-act="payrec" data-id="${r.id}">Paid</button>` : ''}</span>`}</div></div>`; })}</div></div>`;
}

function loanOutstanding(l) {
  const r = (l.rate || 0) / 1200, n = l.emis_paid || 0, P = l.principal;
  if (!r) return Math.max(0, P - l.emi * n);
  return Math.max(0, round2(P * (1 + r) ** n - l.emi * (((1 + r) ** n - 1) / r)));
}
function loans(ctx) {
  const { store } = ctx; const T = todayIST(); const mk = monthKey(T);
  const rows = store.all('loans');
  return html`<div class="page-head"><div class="grow"></div>${store.canWrite() ? html`<button class="btn primary" data-act="addloan">${icon('plus')} Loan</button>` : ''}</div>
    ${rows.length ? rows.map(l => { const paidThis = store.all('transactions').some(t => t.source === `loan:${l.id}:${mk}`); const out = loanOutstanding(l);
      return html`<div class="card"><div class="row"><div class="grow" data-act="editloan" data-id="${l.id}" style="cursor:pointer"><div class="display" style="font-size:18px">${l.lender}</div><div class="small sec">${inr(l.principal)} at ${l.rate || 0}% · ${l.tenure_months} months from ${fdate(l.start_date)}</div></div>${paidThis ? pill('paid', 'Paid this month') : store.canWrite() && l.emis_paid < l.tenure_months ? html`<button class="btn sm primary" data-act="payemi" data-id="${l.id}">Pay EMI</button>` : ''}</div>
        <div class="grid two" style="margin-top:12px"><div class="stat"><div class="label">EMI</div><div class="value" style="font-size:22px">${inr(l.emi)}</div><div class="foot">on day ${l.day_of_month || 5}</div></div><div class="stat"><div class="label">Outstanding (est.)</div><div class="value" style="font-size:22px">${inr(out)}</div></div></div>
        <div class="progress" style="margin-top:12px"><i style="width:${(l.emis_paid / l.tenure_months) * 100}%"></i></div><div class="tiny muted" style="margin-top:6px">${l.emis_paid} of ${l.tenure_months} EMIs paid</div></div>`; }) : emptyState('No loans', 'wallet')}`;
}

function founders(ctx) {
  const { store } = ctx; const T = todayIST(); const data = store.snapshot();
  const fyStart = Number(T.slice(5, 7)) >= 4 ? `${T.slice(0, 4)}-04` : `${Number(T.slice(0, 4)) - 1}-04`;
  const fyMonths = []; for (let k = fyStart; k <= monthKey(T); k = monthKey(addMonths(k + '-01', 1))) fyMonths.push(k);
  const profit = sum(fyMonths, k => revenueForMonth(data, k) - expensesForMonth(data, k));
  const fs = store.founders.filter(f => f.role === 'founder' && !f.deleted);
  const cap = store.all('capital');
  return html`<div class="kpis" style="margin-bottom:12px"><div class="card tight stat"><div class="label">Capital in</div><div class="value">${inr(sum(cap.filter(c => c.type === 'capital'), c => c.amount))}</div></div><div class="card tight stat"><div class="label">Drawings</div><div class="value">${inr(sum(cap.filter(c => c.type === 'drawing'), c => c.amount))}</div></div><div class="card tight stat"><div class="label">Profit this FY</div><div class="value ${profit < 0 ? 'danger-text' : ''}">${inr(profit)}</div><div class="foot">since ${fmonth(fyStart)}</div></div><div class="card tight stat"><div class="label">Equity split</div><div class="value" style="font-size:20px">${fs.map(f => Math.round(f.equity_pct || 0)).join(' / ')}</div><div class="foot">${sum(fs, f => f.equity_pct) === 100 ? 'adds up to 100%' : 'does not add up to 100%'}</div></div></div>
    <div class="grid md-3">${fs.map(f => { const mine = cap.filter(c => c.founder_id === f.id); const c = sum(mine.filter(x => x.type === 'capital'), x => x.amount), d = sum(mine.filter(x => x.type === 'drawing'), x => x.amount); const share = profit * (f.equity_pct || 0) / 100;
      return html`<div class="card"><div class="row"><div class="avatar">${f.initials}</div><div class="grow"><b>${f.name}</b><div class="tiny muted">${f.equity_pct || 0}% equity</div></div>${store.canWrite() ? html`<button class="btn sm" data-act="equity" data-id="${f.id}">Edit %</button>` : ''}</div>
        <dl class="kv" style="margin-top:12px"><dt>Capital in</dt><dd class="money">${inr(c)}</dd><dt>Drawings</dt><dd class="money">${inr(d)}</dd><dt>Profit share (FY)</dt><dd class="money">${inr(share)}</dd><dt><b>Net position</b></dt><dd class="money"><b>${inr(c - d + share)}</b></dd></dl></div>`; })}</div>
    <div class="card section-gap"><h3><span class="grow">Capital & drawings</span>${store.canWrite() ? html`<button class="btn sm" data-act="addcap">${icon('plus')} Entry</button>` : ''}</h3><div class="list">${cap.slice().sort((a, b) => b.date.localeCompare(a.date)).map(c => html`<div class="li" data-act="editcap" data-id="${c.id}"><div class="main"><div class="t">${store.title('founders', c.founder_id)}</div><div class="s">${fdate(c.date)} · ${c.note || ''}</div></div><div class="end"><span class="money">${c.type === 'drawing' ? '−' : '+'}${inr(c.amount)}</span>${pill(c.type === 'capital' ? 'active' : 'pending', cat(c.type))}</div></div>`)}</div></div>`;
}

function reports(ctx, key) {
  const { store, state } = ctx; const data = store.snapshot(); const T = todayIST();
  const inc = incomeByCategory(data, key), exp = expenseByCategory(data, key);
  const ti = sum(Object.values(inc)), te = sum(Object.values(exp));
  const months = monthsBack(key, 6);
  const flows = months.map(k => ({ k, ...cashFlow(data, k) }));
  const occ = monthOccupancy(data, key, T);
  const seats = occupancy(data, T).total;
  const occSeats = Math.max(1, (occ / 100) * seats);
  const avgExp = sum(monthsBack(monthKey(addMonths(key + '-01', -1)), 3), k => expensesForMonth(data, k)) / 3 || te;
  const revPerSeat = ti / occSeats;
  const breakEven = revPerSeat ? Math.min(999, (avgExp / revPerSeat / seats) * 100) : 0;
  return html`<div class="page-head">${monthPicker(state, key)}<div class="grow"></div><a class="btn sm" href="/api/export/transactions.csv">${icon('download')} CSV</a><a class="btn sm" href="/api/export.xlsx">${icon('download')} Excel</a></div>
    <div class="kpis" style="margin-bottom:12px"><div class="card tight stat"><div class="label">Revenue per occupied seat</div><div class="value">${inr(Math.round(revPerSeat))}</div><div class="foot">${pct(occ)} avg occupancy of ${seats} seats</div></div><div class="card tight stat"><div class="label">Break-even occupancy</div><div class="value">${pct(breakEven)}</div><div class="foot">costs ${inrShort(avgExp)}/mo (3-mo avg)</div></div><div class="card tight stat"><div class="label">Net cash flow</div><div class="value ${flows.at(-1).net < 0 ? 'danger-text' : ''}">${inr(flows.at(-1).net)}</div></div><div class="card tight stat"><div class="label">Net profit</div><div class="value ${ti - te < 0 ? 'danger-text' : ''}">${inr(ti - te)}</div></div></div>
    <div class="split"><div class="card"><h3>Profit & loss · ${fmonth(key)}</h3>
      <div class="small sec" style="margin:4px 0">Income</div>${Object.entries(inc).map(([c, v]) => html`<div class="row small" style="min-height:32px"><span class="grow">${cat(c)}</span><span class="money">${inr(v)}</span></div>`)}<div class="row" style="min-height:36px;border-top:1px solid var(--line)"><b class="grow">Total income</b><b class="money">${inr(ti)}</b></div>
      <div class="small sec" style="margin:12px 0 4px">Expenses</div>${Object.entries(exp).sort((a, b) => b[1] - a[1]).map(([c, v]) => html`<div class="row small" style="min-height:32px"><span class="grow">${cat(c)}</span><span class="money">${inr(v)}</span></div>`)}<div class="row" style="min-height:36px;border-top:1px solid var(--line)"><b class="grow">Total expenses</b><b class="money">${inr(te)}</b></div>
      <div class="row" style="min-height:44px;border-top:1px solid var(--line-2);margin-top:6px"><b class="grow">Net profit</b><b class="money display ${ti - te < 0 ? 'danger-text' : ''}" style="font-size:20px">${inr(ti - te)}</b></div>
      <div class="tiny muted">Membership revenue is invoiced value before GST. Deposits and founder capital are not income.</div></div>
    <div class="stack"><div class="card"><h3>Cash flow · 6 months</h3>${barChart(flows.map(f => ({ label: fmonth(f.k).slice(0, 3), tip: `${fmonth(f.k)} net`, value: f.net })))}
      <div class="list" style="margin-top:8px">${flows.slice().reverse().map(f => html`<div class="li" style="min-height:44px;cursor:default"><div class="main"><div class="small">${fmonth(f.k)}</div><div class="tiny muted">in ${inrShort(f.inflow)} · out ${inrShort(f.outflow)}</div></div><div class="end"><span class="money small ${f.net < 0 ? 'danger-text' : ''}">${inr(f.net)}</span></div></div>`)}</div></div>
    <div class="card"><h3>Revenue vs expenses</h3>${lineChart(months.map(k => ({ label: fmonth(k).slice(0, 3), tip: `${fmonth(k)} revenue`, value: revenueForMonth(data, k) })), { ghost: months.map(k => expensesForMonth(data, k)), height: 170 })}<div class="tiny muted">Solid: revenue · dashed: expenses</div></div></div></div>`;
}

export default {
  title: 'Finance',
  render(ctx) {
    const { state, query } = ctx;
    const tab = state.tab || query.get('tab') || 'overview';
    const key = state.month || monthKey(todayIST());
    const body = { overview, transactions, budgets, recurring, loans, founders, reports }[tab](ctx, key);
    return html`<div class="tabs">${TABS.map(([k, l]) => html`<button class="${tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}</button>`)}</div>${tab === 'overview' ? html`<div class="page-head">${monthPicker(state, key)}<div class="grow"></div>${ctx.store.canWrite() ? html`<button class="btn sm" data-act="addacc">${icon('plus')} Account</button>` : ''}</div>` : ''}${body}`;
  },
  actions: {
    tab: (el, ctx) => { ctx.state.tab = el.dataset.v; ctx.rerender(); },
    mshift: (el, ctx) => { const k = ctx.state.month || monthKey(todayIST()); ctx.state.month = monthKey(addMonths(k + '-01', Number(el.dataset.v))); ctx.rerender(); },
    ttype: (el, ctx) => { ctx.state.ttype = el.dataset.v; ctx.rerender(); },
    addtx: (el, ctx) => txForm(ctx.store, null, { type: el.dataset.v }),
    edittx: (el, ctx) => txForm(ctx.store, ctx.store.get('transactions', el.dataset.id)),
    payrow: (el, ctx) => { location.hash = '#/billing'; ctx.store.get('payments', el.dataset.id); },
    acc: (el, ctx) => simpleForm(ctx.store, 'accounts', ctx.store.get('accounts', el.dataset.id)),
    addacc: (_el, ctx) => simpleForm(ctx.store, 'accounts', null, { opening_date: todayIST(), opening_balance: 0 }),
    addbudget: (el, ctx) => simpleForm(ctx.store, 'budgets', null, { month: ctx.state.month || monthKey(todayIST()), category: el.dataset.cat || 'rent' }),
    editbudget: (el, ctx) => simpleForm(ctx.store, 'budgets', ctx.store.get('budgets', el.dataset.id)),
    copybudget: async (_el, ctx) => {
      const k = ctx.state.month || monthKey(todayIST()); const prev = monthKey(addMonths(k + '-01', -1));
      const have = new Set(ctx.store.all('budgets').filter(b => b.month === k).map(b => b.category));
      let n = 0; for (const b of ctx.store.all('budgets').filter(x => x.month === prev && !have.has(x.category))) { await ctx.store.save('budgets', { month: k, category: b.category, amount: b.amount }); n++; }
      toast(n ? `Copied ${n} budgets from ${fmonth(prev)}` : 'Nothing to copy');
    },
    addrec: (_el, ctx) => simpleForm(ctx.store, 'recurring', null, { active: true, day_of_month: 1 }),
    editrec: (el, ctx) => simpleForm(ctx.store, 'recurring', ctx.store.get('recurring', el.dataset.id)),
    payrec: async (el, ctx) => {
      const r = ctx.store.get('recurring', el.dataset.id); const T = todayIST(); const mk = monthKey(T);
      const acc = r.account_id || ctx.store.all('accounts').find(a => a.type === 'bank')?.id;
      const tx = await ctx.store.save('transactions', { date: T, type: 'expense', category: r.category, amount: r.amount, account_id: acc, description: r.name, vendor: r.vendor, source: `recurring:${r.id}:${mk}` });
      if (!tx.ok) return toast(Object.values(tx.errors).join(' '), { error: true });
      const prev = r.last_paid_month;
      await ctx.store.save('recurring', { last_paid_month: mk }, r);
      toast(`${r.name} paid · expense added`, { undo: async () => { ctx.store.remove('transactions', tx.record); await ctx.store.save('recurring', { last_paid_month: prev }, ctx.store.get('recurring', r.id)); } });
    },
    addloan: (_el, ctx) => simpleForm(ctx.store, 'loans', null, { start_date: todayIST(), emis_paid: 0 }),
    editloan: (el, ctx) => simpleForm(ctx.store, 'loans', ctx.store.get('loans', el.dataset.id)),
    payemi: async (el, ctx) => {
      const l = ctx.store.get('loans', el.dataset.id); const T = todayIST(); const mk = monthKey(T);
      const tx = await ctx.store.save('transactions', { date: T, type: 'expense', category: 'loan_emi', amount: l.emi, account_id: l.account_id || ctx.store.all('accounts').find(a => a.type === 'bank')?.id, description: `EMI · ${l.lender}`, source: `loan:${l.id}:${mk}` });
      if (!tx.ok) return toast(Object.values(tx.errors).join(' '), { error: true });
      await ctx.store.save('loans', { emis_paid: (l.emis_paid || 0) + 1 }, l);
      toast('EMI recorded', { undo: async () => { ctx.store.remove('transactions', tx.record); const cur = ctx.store.get('loans', l.id); await ctx.store.save('loans', { emis_paid: Math.max(0, cur.emis_paid - 1) }, cur); } });
    },
    addcap: (_el, ctx) => simpleForm(ctx.store, 'capital', null, { date: todayIST(), founder_id: ctx.store.me.id }),
    editcap: (el, ctx) => simpleForm(ctx.store, 'capital', ctx.store.get('capital', el.dataset.id)),
    equity: async (el, ctx) => {
      const f = ctx.store.get('founders', el.dataset.id);
      const v = await promptSheet(`Equity for ${f.name}`, { label: 'Equity %', type: 'number', inputmode: 'decimal', value: f.equity_pct || 0 });
      if (v == null) return; const n = Number(v);
      try { await api(`/api/users/${f.id}`, { method: 'PUT', body: { equity_pct: n } }); await ctx.store.sync(); toast('Equity updated'); } catch (e) { toast(e.message || 'Needs a connection', { error: true }); }
    },
  },
};
