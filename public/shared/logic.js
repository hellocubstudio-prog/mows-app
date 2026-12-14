// Shared business logic: pure functions over plain data. Used by server and client.

export const TZ = 'Asia/Kolkata';

// ---------- dates (all calendar dates are 'YYYY-MM-DD' strings in IST) ----------
export function todayIST(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function nowTimeIST(now = new Date()) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
}
const D = s => new Date(s + 'T00:00:00Z');
const S = d => d.toISOString().slice(0, 10);
export function addDays(s, n) { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return S(d); }
export function addMonths(s, n) {
  const d = D(s); const day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last)); return S(d);
}
export function daysBetween(a, b) { return Math.round((D(b) - D(a)) / 86400000); }
export function monthKey(s) { return s.slice(0, 7); }
export function monthStart(key) { return key + '-01'; }
export function monthEnd(key) { return addDays(addMonths(key + '-01', 1), -1); }
export function monthsBack(key, n) { const out = []; for (let i = n - 1; i >= 0; i--) out.push(monthKey(addMonths(key + '-01', -i))); return out; }
export function weekStart(s) { const d = D(s); const dow = (d.getUTCDay() + 6) % 7; return addDays(s, -dow); } // Monday
export function dayOfWeek(s) { return D(s).getUTCDay(); }
export function inRange(s, a, b) { return s && s >= a && s <= b; }

export function cycleNext(start, cycle) {
  switch (cycle) {
    case 'daily': return addDays(start, 1);
    case 'weekly': return addDays(start, 7);
    case 'monthly': return addMonths(start, 1);
    case 'quarterly': return addMonths(start, 3);
    case 'yearly': return addMonths(start, 12);
    default: return null; // one-time
  }
}

// ---------- money ----------
export const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
export const sum = (arr, f = x => x) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);

export function invoiceTotals(items, gstRate = 18) {
  const list = Array.isArray(items) ? items : [];
  const subtotal = round2(sum(list, i => (Number(i.qty) || 0) * (Number(i.rate) || 0)));
  const gst = round2(subtotal * (Number(gstRate) || 0) / 100);
  return { subtotal, gst, total: round2(subtotal + gst) };
}

export function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0) return 'Add at least one line item';
  if (items.length > 50) return 'Too many line items';
  for (const it of items) {
    if (!it || typeof it.desc !== 'string' || !it.desc.trim() || it.desc.length > 200) return 'Each line needs a description';
    if (!Number.isFinite(Number(it.qty)) || Number(it.qty) <= 0) return 'Quantity must be more than 0';
    if (!Number.isFinite(Number(it.rate)) || Number(it.rate) < 0) return 'Rate must be 0 or more';
  }
  return null;
}

const live = arr => (arr || []).filter(r => !r.deleted);

// ---------- invoices ----------
export function invoicePaid(inv, payments) {
  return round2(sum(live(payments).filter(p => p.invoice_id === inv.id), p => p.amount));
}
export function invoiceStatus(inv, payments, today) {
  if (inv.status === 'void') return 'void';
  if (inv.status === 'draft') return 'draft';
  const paid = invoicePaid(inv, payments);
  const total = Number(inv.total) || 0;
  if (total > 0 && paid >= total - 0.5) return 'paid';
  if (inv.due_date < today) return 'overdue';
  if (paid > 0) return 'part-paid';
  return 'sent';
}
export function invoiceBalance(inv, payments) { return round2((Number(inv.total) || 0) - invoicePaid(inv, payments)); }

export function ageingBuckets(data, today) {
  const b = { '0–30': 0, '31–60': 0, '60+': 0, count: 0 };
  for (const inv of live(data.invoices)) {
    const st = invoiceStatus(inv, data.payments, today);
    if (!['overdue', 'part-paid', 'sent'].includes(st)) continue;
    const bal = invoiceBalance(inv, data.payments);
    if (bal <= 0.5 || inv.due_date >= today) continue;
    const age = daysBetween(inv.due_date, today);
    if (age <= 30) b['0–30'] += bal; else if (age <= 60) b['31–60'] += bal; else b['60+'] += bal;
    b.count++;
  }
  return b;
}

// ---------- members ----------
export function memberActiveOn(m, date) {
  return !m.deleted && m.status === 'active' && m.start_date <= date && (!m.end_date || m.end_date >= date);
}
// Next renewal / billing date on or after `today`.
export function nextRenewal(m, today) {
  if (m.billing_cycle === 'one-time') return null;
  let d = m.start_date, guard = 0;
  while (d <= today && guard++ < 5000) { const n = cycleNext(d, m.billing_cycle); if (!n) return null; d = n; }
  if (m.end_date && d > m.end_date) return null;
  return d;
}
export function memberAlerts(m, today) {
  const out = [];
  if (m.deleted || m.status === 'ended') return out;
  if (m.end_date && m.end_date >= today) {
    const n = daysBetween(today, m.end_date);
    if (n <= 30) out.push({ kind: 'ends', days: n, text: n === 0 ? 'Ends today' : `Ends in ${n} day${n === 1 ? '' : 's'}` });
  }
  if (m.end_date && m.end_date < today && m.status === 'active') out.push({ kind: 'ended', days: 0, text: 'Past end date' });
  const r = nextRenewal(m, today);
  if (r && m.status === 'active') {
    const n = daysBetween(today, r);
    if (n <= 7 && !['daily', 'weekly'].includes(m.billing_cycle)) out.push({ kind: 'renewal', days: n, date: r, text: n === 0 ? 'Renewal due today' : `Renewal due in ${n} day${n === 1 ? '' : 's'}` });
  }
  return out;
}

// ---------- spaces & occupancy ----------
export function seatMap(data, date) {
  const spaces = live(data.spaces).filter(s => s.kind !== 'meeting_room')
    .sort((a, b) => (a.floor - b.floor) || a.code.localeCompare(b.code, undefined, { numeric: true }));
  const members = live(data.members);
  const plans = Object.fromEntries(live(data.plans).map(p => [p.id, p]));
  const dayPass = live(data.bookings).filter(b => b.kind === 'day_pass' && b.status === 'confirmed' && b.date === date);
  const state = {};
  for (const s of spaces) {
    state[s.id] = { space: s, status: s.reserved ? 'reserved' : 'free', who: null };
  }
  for (const m of members) {
    if (!m.space_id || !state[m.space_id]) continue;
    if (memberActiveOn(m, date)) state[m.space_id] = { ...state[m.space_id], status: 'occupied', who: m.name, member: m };
    else if (m.status === 'paused' || (m.status === 'active' && m.start_date > date)) {
      if (state[m.space_id].status !== 'occupied') state[m.space_id] = { ...state[m.space_id], status: 'reserved', who: m.name, member: m };
    }
  }
  for (const b of dayPass) {
    if (b.space_id && state[b.space_id] && state[b.space_id].status === 'free') state[b.space_id] = { ...state[b.space_id], status: 'occupied', who: b.guest_name || 'Day pass', booking: b };
  }
  // Pool: hot-desk members and day passes without a seat take free hot desks in order.
  let pool = members.filter(m => !m.space_id && memberActiveOn(m, date) && ['hot_desk'].includes(plans[m.plan_id]?.type)).length
    + dayPass.filter(b => !b.space_id).length;
  for (const s of spaces) {
    if (pool <= 0) break;
    if (s.kind === 'hot_desk' && state[s.id].status === 'free') { state[s.id] = { ...state[s.id], status: 'occupied', who: 'Hot desk pool' }; pool--; }
  }
  return { spaces, state, overflow: pool };
}

export function occupancy(data, date) {
  const { spaces, state } = seatMap(data, date);
  let total = 0, occupied = 0, reserved = 0;
  for (const s of spaces) {
    total += s.capacity || 1;
    if (state[s.id].status === 'occupied') occupied += s.capacity || 1;
    if (state[s.id].status === 'reserved') reserved += s.capacity || 1;
  }
  return { total, occupied, reserved, free: Math.max(0, total - occupied - reserved), pct: total ? (occupied / total) * 100 : 0 };
}

export function monthOccupancy(data, key, today) {
  let d = monthStart(key); const end = monthEnd(key) < today ? monthEnd(key) : today;
  if (d > end) return 0;
  let acc = 0, n = 0;
  while (d <= end) { acc += occupancy(data, d).pct; n++; d = addDays(d, 1); }
  return n ? acc / n : 0;
}

// ---------- bookings ----------
export const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export function bookingHours(b) { return (b.start_time && b.end_time) ? Math.max(0, (toMin(b.end_time) - toMin(b.start_time)) / 60) : 0; }
export function overlaps(a, b) { return toMin(a.start_time) < toMin(b.end_time) && toMin(b.start_time) < toMin(a.end_time); }

export function creditsLeft(member, bookings, month, excludeId) {
  const used = sum(live(bookings).filter(b => b.id !== excludeId && b.member_id === member.id && b.status === 'confirmed' && b.date.startsWith(month)), b => b.credits_used);
  return Math.max(0, (member.credit_hours || 0) - used);
}

// ---------- business rules (cross-record). ctx: { get(entity,id), list(entity) } — may be sync or async ----------
export async function applyRules(entity, rec, ctx) {
  const errors = {};
  if (entity === 'invoices') {
    const e = validateItems(rec.items); if (e) errors.items = e;
    Object.assign(rec, invoiceTotals(rec.items, rec.gst_rate ?? 18));
    if (rec.due_date && rec.issue_date && rec.due_date < rec.issue_date) errors.due_date = 'Due date is before issue date';
  }
  if (entity === 'members') {
    if (rec.end_date && rec.start_date && rec.end_date < rec.start_date) errors.end_date = 'End date is before start date';
    if (rec.space_id && rec.status !== 'ended') {
      const sp = await ctx.get('spaces', rec.space_id);
      if (!sp) errors.space_id = 'Seat not found';
      else if (sp.kind === 'meeting_room') errors.space_id = 'A meeting room cannot be a seat';
      else {
        const others = (await ctx.list('members')).filter(m => !m.deleted && m.id !== rec.id && m.space_id === rec.space_id && m.status !== 'ended'
          && (!m.end_date || !rec.start_date || m.end_date >= rec.start_date) && (!rec.end_date || m.start_date <= rec.end_date));
        if (others.length) errors.space_id = `${sp.code} is already held by ${others[0].name}`;
      }
    }
    if (rec.plan_id && !(await ctx.get('plans', rec.plan_id))) errors.plan_id = 'Plan not found';
  }
  if (entity === 'bookings') {
    if (!rec.member_id && !rec.guest_name) errors.guest_name = 'Pick a member or enter a walk-in name';
    const space = rec.space_id ? await ctx.get('spaces', rec.space_id) : null;
    if (rec.space_id && !space) errors.space_id = 'Space not found';
    const member = rec.member_id ? await ctx.get('members', rec.member_id) : null;
    if (rec.member_id && !member) errors.member_id = 'Member not found';
    const all = (await ctx.list('bookings')).filter(b => !b.deleted && b.id !== rec.id && b.status === 'confirmed' && b.date === rec.date);
    rec.credits_used = 0; rec.charge = 0;
    if (rec.kind === 'meeting_room') {
      if (!space || space.kind !== 'meeting_room') errors.space_id = 'Pick a meeting room';
      if (!rec.start_time) errors.start_time = 'Start time is required';
      if (!rec.end_time) errors.end_time = 'End time is required';
      if (rec.start_time && rec.end_time && toMin(rec.end_time) <= toMin(rec.start_time)) errors.end_time = 'End must be after start';
      if (rec.status === 'confirmed' && space && rec.start_time && rec.end_time && !errors.end_time) {
        const clash = all.find(b => b.space_id === rec.space_id && b.start_time && b.end_time && overlaps(b, rec));
        if (clash) errors.start_time = `Double booking: ${space.code} is taken ${clash.start_time}–${clash.end_time}`;
      }
      const hours = bookingHours(rec);
      if (rec.status === 'confirmed' && hours > 0 && space) {
        let free = 0;
        if (member) free = creditsLeft(member, await ctx.list('bookings'), monthKey(rec.date), rec.id);
        rec.credits_used = round2(Math.min(hours, free));
        rec.charge = round2((hours - rec.credits_used) * (Number(space.price) || 0));
      }
    } else if (rec.kind === 'day_pass') {
      if (space) {
        if (space.kind === 'meeting_room') errors.space_id = 'Pick a desk, not a meeting room';
        else {
          const clash = all.find(b => b.kind === 'day_pass' && b.space_id === rec.space_id);
          if (clash && rec.status === 'confirmed') errors.space_id = `${space.code} already has a day pass on this date`;
          const holder = (await ctx.list('members')).find(m => m.space_id === space.id && memberActiveOn(m, rec.date));
          if (holder && rec.status === 'confirmed') errors.space_id = `${space.code} is held by ${holder.name}`;
        }
      }
      // Desk members use their plan; everyone else pays the day-pass price.
      const dp = (await ctx.list('plans')).find(p => !p.deleted && p.type === 'day_pass' && p.active !== false);
      const mplan = member ? await ctx.get('plans', member.plan_id) : null;
      const isPlanMember = mplan && ['hot_desk', 'dedicated_desk', 'private_cabin'].includes(mplan.type);
      rec.charge = isPlanMember ? 0 : round2(Number(dp?.price) || 0);
    }
  }
  if (entity === 'leads') {
    if (rec.stage === 'lost' && !rec.lost_reason) errors.lost_reason = 'Say why the lead was lost';
  }
  if (entity === 'payments' && rec.invoice_id) {
    const inv = await ctx.get('invoices', rec.invoice_id);
    if (!inv) errors.invoice_id = 'Invoice not found';
    else {
      if (inv.status === 'void') errors.invoice_id = 'Invoice is void';
      if (!rec.member_id) rec.member_id = inv.member_id;
      const others = (await ctx.list('payments')).filter(p => !p.deleted && p.id !== rec.id && p.invoice_id === inv.id);
      const bal = round2((inv.total || 0) - sum(others, p => p.amount));
      if (rec.amount > bal + 1) errors.amount = `More than the balance due (₹${bal})`;
    }
  }
  if (entity === 'transactions') {
    if (rec.type === 'transfer') {
      if (!rec.to_account_id) errors.to_account_id = 'Pick the account to move money to';
      else if (rec.to_account_id === rec.account_id) errors.to_account_id = 'Pick a different account';
    }
  }
  if (entity === 'deposits' && rec.status === 'refunded' && !rec.refund_date) errors.refund_date = 'Refund date is required';
  if (entity === 'loans' && rec.emis_paid > rec.tenure_months) errors.emis_paid = 'More EMIs paid than the tenure';
  return errors;
}

// ---------- finance ----------
export function revenueForMonth(data, key) {
  const inv = sum(live(data.invoices).filter(i => i.status !== 'void' && i.status !== 'draft' && i.issue_date.startsWith(key)), i => i.subtotal);
  const direct = sum(live(data.payments).filter(p => !p.invoice_id && p.date.startsWith(key)), p => p.amount);
  const other = sum(live(data.transactions).filter(t => t.type === 'income' && t.date.startsWith(key)), t => t.amount);
  return round2(inv + direct + other);
}
export function expensesForMonth(data, key) {
  return round2(sum(live(data.transactions).filter(t => t.type === 'expense' && t.date.startsWith(key)), t => t.amount));
}
export function incomeByCategory(data, key) {
  const out = {};
  const add = (c, v) => { out[c] = round2((out[c] || 0) + v); };
  for (const i of live(data.invoices)) if (i.status !== 'void' && i.status !== 'draft' && i.issue_date.startsWith(key)) add('membership', i.subtotal);
  for (const p of live(data.payments)) if (!p.invoice_id && p.date.startsWith(key)) add(p.category || 'other_income', p.amount);
  for (const t of live(data.transactions)) if (t.type === 'income' && t.date.startsWith(key)) add(t.category, t.amount);
  return out;
}
export function expenseByCategory(data, key) {
  const out = {};
  for (const t of live(data.transactions)) if (t.type === 'expense' && t.date.startsWith(key)) out[t.category] = round2((out[t.category] || 0) + t.amount);
  return out;
}
export function accountBalances(data, upto = '9999-12-31') {
  const bal = {};
  for (const a of live(data.accounts)) bal[a.id] = Number(a.opening_balance) || 0;
  const add = (id, v) => { if (id in bal) bal[id] = round2(bal[id] + v); };
  for (const p of live(data.payments)) if (p.date <= upto) add(p.account_id, p.amount);
  for (const t of live(data.transactions)) {
    if (t.date > upto) continue;
    if (t.type === 'income') add(t.account_id, t.amount);
    else if (t.type === 'expense') add(t.account_id, -t.amount);
    else if (t.type === 'transfer') { add(t.account_id, -t.amount); add(t.to_account_id, t.amount); }
  }
  for (const c of live(data.capital)) if (c.account_id && c.date <= upto) add(c.account_id, c.type === 'capital' ? c.amount : -c.amount);
  for (const d of live(data.deposits)) {
    if (d.account_id && d.received_date <= upto) add(d.account_id, d.amount);
    if (d.account_id && d.status === 'refunded' && d.refund_date && d.refund_date <= upto) add(d.account_id, -(d.refund_amount ?? d.amount));
  }
  return bal;
}
export function cashFlow(data, key) {
  let inflow = 0, outflow = 0;
  for (const p of live(data.payments)) if (p.date.startsWith(key)) inflow += p.amount;
  for (const t of live(data.transactions)) if (t.date.startsWith(key)) { if (t.type === 'income') inflow += t.amount; if (t.type === 'expense') outflow += t.amount; }
  for (const c of live(data.capital)) if (c.date.startsWith(key)) { if (c.type === 'capital') inflow += c.amount; else outflow += c.amount; }
  for (const d of live(data.deposits)) {
    if (d.received_date.startsWith(key)) inflow += d.amount;
    if (d.status === 'refunded' && d.refund_date?.startsWith(key)) outflow += d.refund_amount ?? d.amount;
  }
  return { inflow: round2(inflow), outflow: round2(outflow), net: round2(inflow - outflow) };
}

// ---------- weekly review ----------
export function weeklySummary(data, start, today) {
  const end = addDays(start, 6);
  const inWeek = d => d && d >= start && d <= end;
  const members = live(data.members);
  const revenue = round2(sum(live(data.payments).filter(p => inWeek(p.date)), p => p.amount)
    + sum(live(data.transactions).filter(t => t.type === 'income' && inWeek(t.date)), t => t.amount));
  const gained = members.filter(m => inWeek(m.start_date)).map(m => m.name);
  const lost = members.filter(m => inWeek(m.end_date) || (m.status === 'ended' && inWeek((m.updated_at || '').slice(0, 10)))).map(m => m.name);
  const leads = live(data.leads);
  const overdue = live(data.invoices).filter(i => invoiceStatus(i, data.payments, today) === 'overdue');
  const tasks = live(data.tasks).filter(t => t.status !== 'done').sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999')).slice(0, 5);
  return {
    week_start: start, week_end: end, revenue,
    members_gained: gained, members_lost: [...new Set(lost)],
    leads_new: leads.filter(l => inWeek((l.created_at || '').slice(0, 10))).length,
    leads_won: leads.filter(l => l.stage === 'won' && inWeek((l.updated_at || '').slice(0, 10))).length,
    leads_open: leads.filter(l => !['won', 'lost'].includes(l.stage)).length,
    overdue_count: overdue.length, overdue_amount: round2(sum(overdue, i => invoiceBalance(i, data.payments))),
    top_tasks: tasks.map(t => ({ title: t.title, due_date: t.due_date, owner_id: t.owner_id })),
  };
}
