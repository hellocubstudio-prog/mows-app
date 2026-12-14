import { SYNC_ENTITIES } from '../public/shared/schema.js';
import { todayIST, addDays, cycleNext, weekStart, weeklySummary } from '../public/shared/logic.js';
import { db, listRows, getSettings, logActivity } from './db.js';
import { saveAsSystem, runBackup } from './api.js';

const BACKFILL_DAYS = 45;

/** Create invoices for every billing period that has started and has no invoice yet. */
export async function generateInvoices(user = { id: 'system', name: 'System' }) {
  const settings = await getSettings();
  if (settings.auto_invoice === false && user.id === 'system') return 0;
  const today = todayIST();
  const members = await listRows('members');
  const invoices = await listRows('invoices', { includeDeleted: true });
  const plans = Object.fromEntries((await listRows('plans')).map(p => [p.id, p]));
  const have = new Set(invoices.map(i => `${i.member_id}|${i.period_start}`));
  const dueDays = Number.isInteger(settings.invoice_due_days) ? settings.invoice_due_days : 7;
  const earliest = addDays(today, -BACKFILL_DAYS);
  let created = 0;
  for (const m of members) {
    if (m.status !== 'active' || !(m.price > 0)) continue;
    const plan = plans[m.plan_id];
    const starts = [];
    if (m.billing_cycle === 'one-time') starts.push(m.start_date);
    else { let d = m.start_date, g = 0; while (d <= today && g++ < 2000) { starts.push(d); d = cycleNext(d, m.billing_cycle); } }
    for (const ps of starts) {
      if (ps > today || ps < earliest || (m.end_date && ps > m.end_date)) continue;
      if (have.has(`${m.id}|${ps}`)) continue;
      const next = cycleNext(ps, m.billing_cycle);
      let pe = next ? addDays(next, -1) : ps;
      if (m.end_date && pe > m.end_date) pe = m.end_date;
      const r = await saveAsSystem('invoices', {
        member_id: m.id, issue_date: ps, due_date: addDays(ps, dueDays), period_start: ps, period_end: pe,
        items: [{ desc: `${plan?.name || 'Membership'} (${m.billing_cycle})${m.team_size > 1 ? ` · ${m.team_size} seats` : ''}`, qty: 1, rate: m.price }],
        gst_rate: 18, status: 'sent',
      });
      if (r.status === 'ok') { created++; have.add(`${m.id}|${ps}`); }
    }
  }
  if (created) await logActivity(user.id, 'invoices', null, 'create', `Generated ${created} invoice${created === 1 ? '' : 's'} from memberships`);
  return created;
}

export async function ensureDailyBackup() {
  const today = todayIST();
  const r = await db.execute({ sql: 'SELECT id FROM backups WHERE day = ? LIMIT 1', args: [today] });
  if (!r.rows.length) { await runBackup('daily'); console.log('Daily backup done'); }
}

/** Every Monday: summary of the week that just ended (runs late if the server was asleep). */
export async function ensureWeeklyReview() {
  const today = todayIST();
  const prev = addDays(weekStart(today), -7);
  const existing = await listRows('reviews');
  if (existing.some(r => r.week_start === prev)) return;
  const data = {};
  for (const e of SYNC_ENTITIES) data[e] = await listRows(e);
  await saveAsSystem('reviews', { week_start: prev, data: weeklySummary(data, prev, today) });
}

async function pruneOps() {
  await db.execute({ sql: 'DELETE FROM applied_ops WHERE at < ?', args: [new Date(Date.now() - 30 * 86400000).toISOString()] });
}

export async function runJobs() {
  for (const [name, fn] of [['invoices', generateInvoices], ['backup', ensureDailyBackup], ['review', ensureWeeklyReview], ['prune', pruneOps]]) {
    try { await fn(); } catch (e) { console.error(`Job ${name} failed:`, e); }
  }
}
