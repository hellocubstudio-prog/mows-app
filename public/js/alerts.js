import { todayIST, nowTimeIST, addDays, daysBetween, memberAlerts, invoiceStatus, invoiceBalance, toMin, monthKey } from '../shared/logic.js';
import { inr, fdate, ftime, rel } from './ui.js';

// Every alert has a stable key so "read" state survives re-computation.
export function computeAlerts(store) {
  const T = todayIST(); const now = toMin(nowTimeIST());
  const out = [];
  for (const m of store.all('members')) for (const a of memberAlerts(m, T)) {
    if (a.kind === 'renewal' && a.days > 3) continue;
    out.push({ key: `m:${m.id}:${a.kind}:${a.date || m.end_date}`, kind: 'Renewals', icon: 'users', title: `${m.name} — ${a.text}`, sub: m.company || '', href: `#/members/${m.id}`, danger: a.kind === 'ended', sort: a.days });
  }
  for (const i of store.all('invoices')) {
    if (invoiceStatus(i, store.all('payments'), T) !== 'overdue') continue;
    const d = daysBetween(i.due_date, T);
    out.push({ key: `inv:${i.id}:${i.due_date}`, kind: 'Overdue invoices', icon: 'receipt', title: `${store.title('members', i.member_id)} — ${inr(invoiceBalance(i, store.all('payments')))} overdue`, sub: `${i.number} · due ${fdate(i.due_date)} (${d} days)`, href: `#/billing/${i.id}`, danger: true, sort: -d });
  }
  for (const l of store.all('leads')) {
    if (!l.next_follow_up || ['won', 'lost'].includes(l.stage) || l.next_follow_up > T) continue;
    out.push({ key: `lead:${l.id}:${l.next_follow_up}`, kind: 'Follow-ups', icon: 'funnel', title: `Follow up ${l.name}`, sub: `${l.company || ''} · ${l.next_follow_up < T ? 'was due ' + rel(l.next_follow_up, T) : 'today'}`, href: `#/leads?open=${l.id}`, danger: l.next_follow_up < T, sort: daysBetween(T, l.next_follow_up) });
  }
  for (const t of store.all('tickets')) {
    if (t.status === 'resolved' || !['high', 'urgent'].includes(t.priority)) continue;
    out.push({ key: `tk:${t.id}:${t.status}`, kind: 'Maintenance', icon: 'tool', title: t.title, sub: `${t.priority} priority · ${t.location || ''}`, href: '#/facility', danger: t.priority === 'urgent', sort: 0 });
  }
  for (const a of store.all('assets')) for (const [f, label] of [['amc_until', 'AMC'], ['warranty_until', 'Warranty']]) {
    if (!a[f]) continue; const d = daysBetween(T, a[f]);
    if (d >= 0 && d <= 30) out.push({ key: `as:${a.id}:${f}:${a[f]}`, kind: 'Maintenance', icon: 'tool', title: `${label} for ${a.name} ends ${rel(a[f], T)}`, sub: fdate(a[f]), href: '#/facility?tab=assets', sort: d });
  }
  for (const b of store.all('bookings')) {
    if (b.status !== 'confirmed' || b.kind !== 'meeting_room') continue;
    if (b.date === T && b.start_time && toMin(b.start_time) >= now && toMin(b.start_time) - now <= 120) {
      out.push({ key: `bk:${b.id}`, kind: 'Upcoming bookings', icon: 'cal', title: `${store.title('spaces', b.space_id)} at ${ftime(b.start_time)}`, sub: `${b.member_id ? store.title('members', b.member_id) : b.guest_name || ''} · ${b.title || ''}`, href: `#/bookings?date=${b.date}`, sort: 0 });
    }
  }
  const month = monthKey(T);
  for (const r of store.all('recurring')) {
    if (!r.active || r.last_paid_month === month) continue;
    const due = `${month}-${String(r.day_of_month).padStart(2, '0')}`; const d = daysBetween(T, due);
    if (d <= 3) out.push({ key: `rb:${r.id}:${month}`, kind: 'Bills', icon: 'wallet', title: `${r.name} — ${inr(r.amount)} ${d < 0 ? 'overdue' : 'due ' + rel(due, T)}`, sub: r.vendor || '', href: '#/finance?tab=recurring', danger: d < 0, sort: d });
  }
  for (const l of store.all('loans')) {
    if (l.emis_paid >= l.tenure_months) continue;
    const due = `${month}-${String(l.day_of_month || 5).padStart(2, '0')}`; const d = daysBetween(T, due);
    const paidThisMonth = store.all('transactions').some(t => t.source === `loan:${l.id}:${month}`);
    if (!paidThisMonth && d <= 3 && d >= -10) out.push({ key: `ln:${l.id}:${month}`, kind: 'Bills', icon: 'wallet', title: `EMI ${inr(l.emi)} — ${l.lender}`, sub: d < 0 ? 'Overdue' : 'Due ' + rel(due, T), href: '#/finance?tab=loans', danger: d < 0, sort: d });
  }
  for (const t of store.all('tasks')) {
    if (t.status === 'done' || !t.due_date || t.owner_id !== store.me?.id) continue;
    if (t.due_date <= T) out.push({ key: `task:${t.id}:${t.due_date}`, kind: 'My tasks', icon: 'checks', title: t.title, sub: t.due_date < T ? `Overdue since ${fdate(t.due_date)}` : `Due today${t.due_time ? ' ' + ftime(t.due_time) : ''}`, href: '#/tasks', danger: t.due_date < T, sort: daysBetween(T, t.due_date) });
  }
  return out.sort((a, b) => (b.danger - a.danger) || (a.sort - b.sort));
}

const READ_KEY = 'cos_read_alerts';
export const readAlerts = () => new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]'));
export function markRead(keys) { const s = readAlerts(); keys.forEach(k => s.add(k)); localStorage.setItem(READ_KEY, JSON.stringify([...s].slice(-800))); }

// ---------- global search ----------
export function searchAll(store, q) {
  q = q.trim().toLowerCase(); if (q.length < 2) return [];
  const has = (...v) => v.some(x => x && String(x).toLowerCase().includes(q));
  const out = [];
  for (const m of store.all('members')) if (has(m.name, m.company, m.phone, m.email, m.member_code)) out.push({ group: 'Members', title: m.name, sub: [m.member_code, m.company].filter(Boolean).join(' · '), href: `#/members/${m.id}` });
  for (const l of store.all('leads')) if (has(l.name, l.company, l.phone, l.email)) out.push({ group: 'Leads', title: l.name, sub: l.company || l.stage, href: `#/leads?open=${l.id}` });
  for (const i of store.all('invoices')) if (has(i.number, store.title('members', i.member_id))) out.push({ group: 'Invoices', title: i.number || 'Pending', sub: `${store.title('members', i.member_id)} · ${inr(i.total)}`, href: `#/billing/${i.id}` });
  for (const s of store.all('spaces')) if (has(s.code, s.name)) out.push({ group: 'Spaces', title: s.code, sub: s.name || s.kind, href: '#/spaces' });
  for (const t of store.all('tasks')) if (has(t.title, t.notes)) out.push({ group: 'Tasks', title: t.title, sub: t.status, href: `#/tasks?open=${t.id}` });
  for (const t of store.all('tickets')) if (has(t.title, t.location)) out.push({ group: 'Tickets', title: t.title, sub: t.status, href: '#/facility' });
  for (const a of store.all('assets')) if (has(a.name, a.vendor)) out.push({ group: 'Assets', title: a.name, sub: a.vendor || '', href: '#/facility?tab=assets' });
  for (const e of store.all('events')) if (has(e.title)) out.push({ group: 'Events', title: e.title, sub: fdate(e.date), href: '#/community' });
  for (const m of store.all('meetings')) if (has(m.title, m.notes, m.agenda)) out.push({ group: 'Meetings', title: m.title, sub: fdate(m.date), href: `#/meetings/${m.id}` });
  for (const t of store.all('transactions')) if (has(t.description, t.vendor)) out.push({ group: 'Transactions', title: t.description || t.category, sub: `${fdate(t.date)} · ${inr(t.amount)}`, href: '#/finance?tab=transactions' });
  return out.slice(0, 60);
}
export { addDays };
