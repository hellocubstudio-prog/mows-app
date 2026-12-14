import { ENTITIES, validateRecord } from '../public/shared/schema.js';
import { applyRules, todayIST, addDays, addMonths, cycleNext, monthKey, round2 } from '../public/shared/logic.js';
import { db, newId, nowISO, encodeValue, setSetting, logActivity } from './db.js';
import { hashPin } from './auth.js';

const store = {};
const counters = { seq: 0 };
const bump = k => (counters[k] = (counters[k] || 0) + 1);
const ctx = { get: (e, id) => (store[e] || []).find(r => r.id === id) || null, list: e => store[e] || [] };
let actor = null;

async function add(entity, data, at) {
  const { value, errors } = validateRecord(entity, data);
  const ruleErrors = Object.keys(errors).length ? {} : await applyRules(entity, value, ctx);
  if (Object.keys(errors).length || Object.keys(ruleErrors).length) throw new Error(`Seed ${entity} invalid: ${JSON.stringify({ ...errors, ...ruleErrors })} ${JSON.stringify(data)}`);
  const ts = at ? `${at}T05:30:00.000Z` : nowISO();
  const rec = { id: newId(), ...value, version: 1, seq: bump('seq'), created_at: ts, updated_at: ts, created_by: actor, updated_by: actor, deleted: false };
  (store[entity] ||= []).push(rec);
  return rec;
}
const fy = d => { const y = +d.slice(0, 4), m = +d.slice(5, 7), s = m >= 4 ? y : y - 1; return `${String(s).slice(2)}-${String(s + 1).slice(2)}`; };
const pad = n => String(n).padStart(4, '0');
const pick = (arr, i) => arr[i % arr.length];

export async function seed() {
  const T = todayIST();
  const thisMonth = monthKey(T);
  console.log('Seeding sample data…');

  // ---- founders ----
  const names = (process.env.SEED_FOUNDERS || 'Aarav Mehta,Riya Kapoor,Kabir Sethi').split(',').map(s => s.trim()).filter(Boolean).slice(0, 3);
  const pins = (process.env.SEED_PINS || '482913,573024,619135').split(',').map(s => s.trim());
  const equity = [40, 30, 30];
  const founders = names.map((n, i) => ({ id: newId(), name: n, pin: pins[i] || '482913', equity: equity[i] ?? 0, initials: n.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() }));
  for (const f of founders) {
    await db.execute({ sql: 'INSERT INTO users (id, name, initials, role, pin_hash, equity_pct, prefs, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', args: [f.id, f.name, f.initials, 'founder', hashPin(f.pin), f.equity, '{}', nowISO(), nowISO()] });
  }
  const [F1, F2, F3] = founders.map(f => f.id);
  actor = F1;

  // ---- settings ----
  const settings = {
    company_name: 'The Common Room', legal_name: 'Common Room Workspaces LLP', address: '3rd Floor, 14 Residency Road, Bengaluru 560025',
    gstin: '29ABCFC1234D1Z5', state: 'Karnataka', invoice_prefix: 'TCR', member_prefix: 'CW', invoice_due_days: 7, auto_invoice: true,
    bank_details: 'HDFC Bank · A/c 50200012345678 · IFSC HDFC0001234', upi_id: 'commonroom@hdfcbank', phone: '+91 80 4123 4567', email: 'hello@commonroom.example',
    checklist_open: ['Unlock main door & switch off alarm', 'Lights and ACs on', 'Wi-Fi and printer working', 'Pantry stocked (tea, coffee, milk)', 'Meeting rooms clean and set', 'Reception desk ready'],
    checklist_close: ['All members checked out', 'ACs and lights off', 'Pantry cleaned, appliances off', 'Windows closed', 'Cash drawer counted', 'Main door locked & alarm on'],
    floor_names: { 1: 'Ground floor', 2: 'First floor' },
  };
  for (const [k, v] of Object.entries(settings)) await setSetting(k, v);
  await setSetting('vault_pin_hash', hashPin(process.env.SEED_VAULT_PIN || '864209'));

  // ---- plans ----
  const P = {};
  P.day = await add('plans', { name: 'Day pass', type: 'day_pass', price: 600, billing_cycle: 'daily', credit_hours: 0 });
  P.hot = await add('plans', { name: 'Hot desk', type: 'hot_desk', price: 8000, billing_cycle: 'monthly', credit_hours: 4 });
  P.ded = await add('plans', { name: 'Dedicated desk', type: 'dedicated_desk', price: 12000, billing_cycle: 'monthly', credit_hours: 8 });
  P.cab = await add('plans', { name: 'Private cabin', type: 'private_cabin', price: 11000, billing_cycle: 'monthly', team_size: 4, credit_hours: 16, });
  P.vo = await add('plans', { name: 'Virtual office', type: 'virtual_office', price: 18000, billing_cycle: 'yearly', credit_hours: 2 });
  P.mr = await add('plans', { name: 'Meeting-room credits (10 h)', type: 'meeting_credits', price: 5000, billing_cycle: 'monthly', credit_hours: 10 });

  // ---- spaces: 30 desks + 3 cabins + 3 meeting rooms ----
  const S = {};
  for (let i = 1; i <= 12; i++) S[`H${String(i).padStart(2, '0')}`] = await add('spaces', { code: `H${String(i).padStart(2, '0')}`, kind: 'hot_desk', floor: 1, capacity: 1, price: 8000 });
  for (let i = 1; i <= 18; i++) S[`D${String(i).padStart(2, '0')}`] = await add('spaces', { code: `D${String(i).padStart(2, '0')}`, kind: 'dedicated_desk', floor: i <= 10 ? 1 : 2, capacity: 1, price: 12000, reserved: i === 18, notes: i === 18 ? 'Held for the community manager' : '' });
  S.C1 = await add('spaces', { code: 'C1', name: 'Cabin Neem', kind: 'cabin', floor: 2, capacity: 4, price: 44000 });
  S.C2 = await add('spaces', { code: 'C2', name: 'Cabin Peepal', kind: 'cabin', floor: 2, capacity: 6, price: 66000 });
  S.C3 = await add('spaces', { code: 'C3', name: 'Cabin Tulsi', kind: 'cabin', floor: 2, capacity: 2, price: 22000 });
  S.MR1 = await add('spaces', { code: 'MR1', name: 'Boardroom', kind: 'meeting_room', floor: 2, capacity: 10, price: 800 });
  S.MR2 = await add('spaces', { code: 'MR2', name: 'Huddle', kind: 'meeting_room', floor: 1, capacity: 4, price: 400 });
  S.MR3 = await add('spaces', { code: 'MR3', name: 'Focus room', kind: 'meeting_room', floor: 1, capacity: 6, price: 600 });

  // ---- accounts ----
  const opening = `${monthKey(addMonths(T, -3))}-01`;
  const A = {};
  A.bank = await add('accounts', { name: 'HDFC Current', type: 'bank', opening_balance: 650000, opening_date: opening }, opening);
  A.cash = await add('accounts', { name: 'Cash drawer', type: 'cash', opening_balance: 15000, opening_date: opening }, opening);
  A.upi = await add('accounts', { name: 'UPI collections', type: 'upi', opening_balance: 0, opening_date: opening }, opening);

  // ---- members (20) ----
  const M = [];
  const mdefs = [
    ['Ananya Rao', 'Pixelnest Studio', P.ded, 'D01', -420], ['Vikram Iyer', 'Iyer & Co. CA', P.ded, 'D02', -300],
    ['Sneha Kulkarni', 'Freelance UX', P.ded, 'D03', -210], ['Rahul Menon', 'Menon Legal', P.ded, 'D04', -160],
    ['Farah Sheikh', 'Brewlab Coffee', P.ded, 'D05', -130], ['Arjun Nair', 'Codeharbor', P.ded, 'D06', -95],
    ['Meera Pillai', 'Pillai Translations', P.ded, 'D07', -70], ['Rohan Das', 'Northwind Analytics', P.ded, 'D11', -45],
    ['Ishaan Gupta', 'Freelance dev', P.hot, null, -260], ['Pooja Bhat', 'Content Kitchen', P.hot, null, -190],
    ['Nikhil Joshi', 'Joshi Photography', P.hot, null, -100], ['Tara Fernandes', 'Indie author', P.hot, null, -60],
    ['Kunal Shah', 'Shah Ventures', P.hot, null, -25],
    ['Devika Reddy', 'Greenleaf Robotics', P.cab, 'C1', -330, 4], ['Sameer Kohli', 'Quantly Fintech', P.cab, 'C2', -150, 6],
    ['Lakshmi Narayan', 'Ledgerly', P.cab, 'C3', -80, 2],
    ['Aditya Verma', 'Verma Exports', P.vo, null, -200], ['Neha Agarwal', 'Agarwal Consulting', P.vo, null, -40],
    ['Siddharth Rao', 'Paused – travelling', P.ded, 'D09', -240], ['Karan Malhotra', 'Moved to Pune', P.hot, null, -200],
  ];
  for (let i = 0; i < mdefs.length; i++) {
    const [name, company, plan, seat, startOff, team] = mdefs[i];
    const start = addDays(T, startOff);
    const status = i === 18 ? 'paused' : i === 19 ? 'ended' : 'active';
    const end = i === 19 ? addDays(T, -40) : i === 6 ? addDays(T, 10) : i === 11 ? addDays(T, 5) : null;
    const price = plan === P.cab ? plan.price * (team || 4) : plan.price;
    const rec = await add('members', {
      name, company, phone: `+91 98${String(45000000 + i * 137731).slice(0, 8)}`, email: `${name.split(' ')[0].toLowerCase()}@${company.toLowerCase().replace(/[^a-z]/g, '').slice(0, 14) || 'mail'}.in`,
      member_code: `CW-${pad(i + 1)}`, plan_id: plan.id, space_id: seat ? S[seat].id : null, team_size: team || 1,
      start_date: start, end_date: end, billing_cycle: plan.billing_cycle, price,
      deposit: ['dedicated_desk', 'private_cabin'].includes(plan.type) ? price : 0, credit_hours: (plan.credit_hours || 0) * (team ? 2 : 1),
      gstin: i === 14 ? '29AABCQ5678K1Z2' : i === 1 ? '29AAAFI9012L1ZX' : null, status,
      notes: i === 0 ? 'Founding member. Prefers window seat.' : i === 18 ? 'Paused for 2 months while travelling; seat held.' : '',
    }, start);
    counters.member = i + 1;
    M.push(rec);
  }
  // A future member holding D10 (shows as reserved on the seat map).
  M.push(await add('members', { name: 'Zoya Khan', company: 'Khan Architects', phone: '+91 9811122233', email: 'zoya@khanarch.in', member_code: 'CW-0021', plan_id: P.ded.id, space_id: S.D10.id, start_date: addDays(T, 5), billing_cycle: 'monthly', price: 12000, deposit: 12000, credit_hours: 8, status: 'active' }, addDays(T, -3)));
  counters.member = 21;

  // ---- deposits ----
  for (const m of M) {
    if (!(m.deposit > 0) || m.start_date > T) continue;
    const ended = m.status === 'ended';
    await add('deposits', { member_id: m.id, amount: m.deposit, received_date: m.start_date < opening ? opening : m.start_date, account_id: A.bank.id, status: ended ? 'refunded' : 'held', refund_date: ended ? m.end_date : null, refund_amount: ended ? m.deposit : null }, m.start_date);
  }

  // ---- invoices & payments for the last ~3 months ----
  const histStart = `${monthKey(addMonths(T, -3))}-01`; // three full months + this month
  const unpaidPick = new Set([3, 9, 15]);
  let invCount = 0;
  const payMethods = ['upi', 'bank', 'upi', 'card', 'cash', 'upi'];
  for (let mi = 0; mi < M.length; mi++) {
    const m = M[mi];
    let d = m.start_date, g = 0;
    while (d <= T && g++ < 1000) {
      const next = cycleNext(d, m.billing_cycle);
      const stop = (m.status === 'ended' && d > m.end_date) || (m.status === 'paused' && d > addDays(T, -30));
      if (d >= histStart && !stop) {
        const key = 'inv:' + fy(d);
        const number = `TCR/${fy(d)}/${pad(bump(key))}`;
        const plan = Object.values(P).find(p => p.id === m.plan_id);
        const inv = await add('invoices', {
          number, member_id: m.id, issue_date: d, due_date: addDays(d, 7), period_start: d, period_end: next ? addDays(next, -1) : d,
          items: [{ desc: `${plan.name} (${m.billing_cycle})${m.team_size > 1 ? ` · ${m.team_size} seats` : ''}`, qty: 1, rate: m.price }], gst_rate: 18, status: 'sent',
        }, d);
        invCount++;
        const age = Math.round((new Date(T) - new Date(d)) / 86400000);
        const isRecentUnpaid = age < 6 && invCount % 2 === 0;
        const overdueUnpaid = unpaidPick.has(mi) && age >= 6 && age < 70;
        if (!isRecentUnpaid && !overdueUnpaid) {
          const pd = addDays(d, Math.min(age, (invCount % 6) + 1));
          const method = pick(payMethods, invCount);
          const partial = mi === 8 && age < 40 && age >= 8;
          const amount = partial ? round2(inv.total / 2) : inv.total;
          await add('payments', { invoice_id: inv.id, member_id: m.id, date: pd, amount, method, account_id: method === 'cash' ? A.cash.id : method === 'upi' ? A.upi.id : A.bank.id, category: 'membership', reference: method === 'cash' ? '' : `UTR${String(100000000 + invCount * 7919).slice(0, 9)}`, receipt_no: `RCPT/${fy(pd)}/${pad(bump('rcpt:' + fy(pd)))}` }, pd);
        }
      }
      if (!next) break; d = next;
    }
  }
  // A draft invoice for a one-off meeting-room package
  await add('invoices', { number: `TCR/${fy(T)}/${pad(bump('inv:' + fy(T)))}`, member_id: M[16].id, issue_date: T, due_date: addDays(T, 7), items: [{ desc: 'Boardroom – half-day workshop', qty: 4, rate: 800 }, { desc: 'Projector & catering setup', qty: 1, rate: 1500 }], gst_rate: 18, status: 'draft' }, T);

  // ---- bookings: meeting rooms (past 2 weeks + next week) and day passes ----
  const rooms = [S.MR1, S.MR2, S.MR3];
  const slots = [['09:30', '10:30'], ['11:00', '12:30'], ['14:00', '15:00'], ['16:00', '17:30']];
  let bi = 0;
  for (let off = -14; off <= 7; off++) {
    const day = addDays(T, off);
    const dow = new Date(day + 'T00:00:00Z').getUTCDay();
    if (dow === 0) continue;
    const n = off === 0 ? 4 : (bi % 3) + 1;
    for (let k = 0; k < n; k++) {
      const room = rooms[(bi + k) % 3]; const [st, en] = slots[(bi + k * 2) % 4];
      const walk = (bi + k) % 5 === 0;
      const mem = walk ? null : M[(bi * 3 + k) % 17];
      await add('bookings', { kind: 'meeting_room', space_id: room.id, member_id: mem?.id || null, guest_name: walk ? pick(['Arvind (walk-in)', 'Leena Thomas', 'Startup pitch team', 'Prakash K'], bi) : null, guest_phone: walk ? '+91 9900011122' : null, title: pick(['Client call', 'Team stand-up', 'Interview', 'Investor pitch', 'Workshop'], bi + k), date: day, start_time: st, end_time: en, status: 'confirmed' }, addDays(day, -2));
    }
    bi++;
  }
  for (const [off, name, seat] of [[0, 'Harsh Vardhan', 'H12'], [0, 'Nisha Paul', null], [-1, 'Gautam R', null], [-3, 'Anjali M', 'H11'], [1, 'Deepak S', null], [-8, 'Ritu Sharma', null]]) {
    await add('bookings', { kind: 'day_pass', guest_name: name, guest_phone: '+91 9876500011', date: addDays(T, off), space_id: seat ? S[seat].id : null, title: 'Day pass', status: 'confirmed' }, addDays(T, off));
  }

  // ---- check-ins today ----
  for (const [i, tin] of [[0, '09:05'], [1, '09:20'], [2, '09:45'], [8, '10:10'], [9, '10:30'], [13, '09:15'], [14, '09:40'], [5, '11:00']]) await add('checkins', { date: T, member_id: M[i].id, time_in: tin }, T);
  await add('checkins', { date: T, name: 'Harsh Vardhan (day pass)', time_in: '10:05' }, T);

  // ---- day-pass & other direct income (payments without invoices), and money movements ----
  const months = [addMonths(T, -3), addMonths(T, -2), addMonths(T, -1), T].map(monthKey);
  const exp = (date, category, amount, description, vendor, acc = A.bank) => add('transactions', { date, type: 'expense', category, amount, account_id: acc.id, description, vendor }, date);
  for (const [mi2, mk] of months.entries()) {
    const ds = n => { const d = `${mk}-${String(n).padStart(2, '0')}`; return d <= T ? d : null; };
    const L = async (day, fn) => { const d = ds(day); if (d) await fn(d); };
    await L(1, d => exp(d, 'rent', 90000, 'Office rent', 'Residency Estates'));
    await L(5, d => exp(d, 'internet', 9000, 'Leased line 200 Mbps', 'ACT Fibernet'));
    await L(7, d => exp(d, 'electricity', 21000 + mi2 * 1400, 'BESCOM bill', 'BESCOM'));
    await L(10, d => exp(d, 'software', 4500, 'Google Workspace', 'Google'));
    await L(15, d => exp(d, 'software', 2000, 'Zoho Books', 'Zoho'));
    await L(3, d => exp(d, 'housekeeping', 18000, 'Housekeeping contract', 'CleanPro Services'));
    await L(1, d => exp(d, 'staff_salary', 38000, 'Front desk + community manager', 'Payroll'));
    await L(12, d => exp(d, 'pantry', 8500 + mi2 * 600, 'Tea, coffee, snacks', 'Metro Cash & Carry', A.cash));
    await L(18, d => exp(d, 'marketing', 10000 + (mi2 % 2) * 5000, 'Instagram + Google ads', 'Meta / Google'));
    await L(20, d => exp(d, 'taxes', 21000 + mi2 * 1000, 'GST payment (GSTR-3B)', 'GST portal'));
    await L(5, d => exp(d, 'loan_emi', 21700, 'Business loan EMI', 'HDFC Bank'));
    await L(22, d => exp(d, 'maintenance', 3500 + mi2 * 1200, pick(['AC servicing', 'Chair repairs', 'Plumbing fix', 'Pest control'], mi2), 'Local vendor', A.cash));
    for (const day of [4, 9, 13, 17, 21, 26]) await L(day, d => add('payments', { date: d, amount: 600, method: day % 2 ? 'cash' : 'upi', account_id: day % 2 ? A.cash.id : A.upi.id, category: 'day_pass', reference: 'Walk-in day pass', receipt_no: `RCPT/${fy(d)}/${pad(bump('rcpt:' + fy(d)))}` }, d));
    await L(16, d => add('payments', { date: d, amount: 3200, method: 'upi', account_id: A.upi.id, category: 'meeting_room', reference: 'Boardroom – external booking', receipt_no: `RCPT/${fy(d)}/${pad(bump('rcpt:' + fy(d)))}` }, d));
    await L(25, d => add('transactions', { date: d, type: 'transfer', category: 'transfer', amount: 90000, account_id: A.upi.id, to_account_id: A.bank.id, description: 'UPI settlement to bank' }, d));
    await L(27, d => add('transactions', { date: d, type: 'transfer', category: 'transfer', amount: 20000, account_id: A.cash.id, to_account_id: A.bank.id, description: 'Cash deposit' }, d));
    await L(24, d => add('transactions', { date: d, type: 'income', category: 'events', amount: 8500, account_id: A.upi.id, description: 'Event tickets – community meetup' }, d));
  }

  // ---- budgets (this month and last two) ----
  const budget = { rent: 90000, electricity: 24000, internet: 9000, housekeeping: 18000, staff_salary: 38000, maintenance: 6000, marketing: 15000, software: 7000, pantry: 9500, taxes: 24000, loan_emi: 21700 };
  for (const mk of months.slice(1)) for (const [c, a] of Object.entries(budget)) await add('budgets', { month: mk, category: c, amount: a });

  // ---- recurring bills ----
  const prevMonth = monthKey(addMonths(T, -1));
  const paidThisMonth = day => (Number(T.slice(8, 10)) >= day ? thisMonth : prevMonth);
  await add('recurring', { name: 'Office rent', category: 'rent', amount: 90000, day_of_month: 1, account_id: A.bank.id, vendor: 'Residency Estates', last_paid_month: paidThisMonth(1), active: true });
  await add('recurring', { name: 'Leased line internet', category: 'internet', amount: 9000, day_of_month: 5, account_id: A.bank.id, vendor: 'ACT Fibernet', last_paid_month: paidThisMonth(5), active: true });
  await add('recurring', { name: 'Google Workspace', category: 'software', amount: 4500, day_of_month: 10, account_id: A.bank.id, vendor: 'Google', last_paid_month: paidThisMonth(10), active: true });
  await add('recurring', { name: 'Zoho Books', category: 'software', amount: 2000, day_of_month: 15, account_id: A.bank.id, vendor: 'Zoho', last_paid_month: paidThisMonth(15), active: true });
  await add('recurring', { name: 'Housekeeping contract', category: 'housekeeping', amount: 18000, day_of_month: 3, account_id: A.bank.id, vendor: 'CleanPro Services', last_paid_month: paidThisMonth(3), active: true });
  await add('loans', { lender: 'HDFC Bank business loan', principal: 1000000, rate: 11, emi: 21700, start_date: addMonths(T, -14), tenure_months: 60, emis_paid: 14, day_of_month: 5, account_id: A.bank.id });

  // ---- founder capital & drawings ----
  for (const [i, f] of founders.entries()) {
    await add('capital', { founder_id: f.id, date: addDays(T, -540), type: 'capital', amount: [1000000, 750000, 750000][i], note: 'Initial capital' });
    await add('capital', { founder_id: f.id, date: addDays(T, -35), type: 'drawing', amount: 30000, account_id: A.bank.id, note: 'Monthly drawing' });
  }

  // ---- leads (15) ----
  const ldefs = [
    ['Priya Saxena', 'Bloom Media', 3, 'dedicated_desk', 30000, 'instagram', 'new', 0], ['Manoj Kumar', 'Kumar Infra', 8, 'private_cabin', 90000, 'broker', 'tour_booked', 1],
    ['Alisha Dsouza', null, 1, 'hot_desk', 7000, 'google', 'new', 0], ['Tech Tonic', 'Tech Tonic Labs', 12, 'private_cabin', 140000, 'referral', 'proposal', 2],
    ['Harini S', 'Freelance', 1, 'day_pass', 3000, 'walk-in', 'toured', -1], ['Yash Bansal', 'Bansal Traders', 2, 'virtual_office', 2000, 'google', 'proposal', 3],
    ['Omkar Patil', 'Patil Designs', 4, 'private_cabin', 40000, 'instagram', 'toured', 0], ['Ruchi Jain', null, 1, 'dedicated_desk', 9000, 'referral', 'won', null],
    ['Leo Mathew', 'Mathew Media', 5, 'private_cabin', 45000, 'broker', 'lost', null], ['Swati Mishra', 'Craftory', 2, 'dedicated_desk', 18000, 'instagram', 'tour_booked', 2],
    ['Gaurav Arora', 'Arora Legal', 3, 'dedicated_desk', 27000, 'google', 'new', 1], ['Nandini Rao', null, 1, 'meeting_credits', 5000, 'walk-in', 'toured', 4],
    ['Varun Chopra', 'Chopra Capital', 6, 'private_cabin', 60000, 'referral', 'proposal', -2], ['Ayesha Q', 'Q Studio', 1, 'hot_desk', 6000, 'instagram', 'lost', null],
    ['Rakesh Yadav', 'Yadav Logistics', 10, 'private_cabin', 100000, 'broker', 'new', 0],
  ];
  for (const [i, [name, company, team, interest, budgetL, source, stage, fu]] of ldefs.entries()) {
    await add('leads', { name, company, phone: `+91 97${String(31000000 + i * 52711).slice(0, 8)}`, email: `${name.split(' ')[0].toLowerCase()}@example.in`, team_size: team, plan_interest: interest, budget: budgetL, source, stage, lost_reason: stage === 'lost' ? (i === 8 ? 'Chose a cheaper space nearby' : 'Needed 24×7 access') : null, assigned_to: [F1, F2, F3][i % 3], next_follow_up: fu == null ? null : addDays(T, fu), notes: stage === 'proposal' ? 'Sent proposal with 10% off for a 6-month lock-in.' : '' }, addDays(T, -(i * 3 + 1)));
  }

  // ---- tasks ----
  const tdefs = [
    ['Renew trade licence', 'done', F1, 'finance', -6, null], ['Follow up Tech Tonic proposal', 'todo', F2, 'sales', 0, '16:00'],
    ['Fix flickering lights near D05', 'in_progress', F3, 'facility', 0, '12:00'], ['Plan December community mixer', 'in_progress', F2, 'community', 4, null],
    ['File GSTR-1', 'todo', F1, 'finance', 2, '18:00'], ['Order 6 new ergonomic chairs', 'todo', F3, 'facility', -2, null],
    ['Update website pricing page', 'todo', F2, 'sales', 6, null], ['Collect overdue from Rahul Menon', 'todo', F1, 'finance', -1, '11:00'],
    ['Weekly pantry restock', 'done', F3, 'ops', -1, null], ['Shortlist new housekeeping vendor', 'todo', F3, 'ops', 9, null],
    ['Instagram reel: member spotlight', 'todo', F2, 'sales', 0, '19:00'], ['Review Q4 budget', 'todo', F1, 'finance', 3, null],
  ];
  for (const [title, status, owner, area, off, time] of tdefs) {
    await add('tasks', { title, status, owner_id: owner, area, due_date: addDays(T, off), due_time: time, subtasks: title.includes('mixer') ? [{ text: 'Book caterer', done: true }, { text: 'Design poster', done: false }, { text: 'Send WhatsApp invite', done: false }] : title.includes('chairs') ? [{ text: 'Get 3 quotes', done: true }, { text: 'Approve budget', done: false }] : [] });
  }

  // ---- facility ----
  for (const [title, category, priority, status, off, loc] of [['AC in Boardroom not cooling', 'ac', 'high', 'open', -1, 'MR1'], ['Wi-Fi drops on first floor', 'wifi', 'urgent', 'in_progress', 0, 'First floor'], ['Chair D07 wobbly', 'chairs', 'low', 'open', -4, 'D07'], ['Deep clean pantry', 'cleaning', 'medium', 'resolved', -6, 'Pantry'], ['Washroom tap leaking', 'plumbing', 'medium', 'open', -2, 'Ground floor']]) {
    await add('tickets', { title, category, priority, status, reported_on: addDays(T, off), location: loc, assigned_to: F3 });
  }
  for (const [name, cat, qty, cost, pOff, wOff, amcOff, vendor] of [
    ['Daikin split AC 1.5T', 'HVAC', 8, 360000, -500, 230, 20, 'CoolAir Services'], ['Cisco Meraki access points', 'Network', 4, 120000, -400, 330, null, 'NetSecure'],
    ['Herman ergonomic chairs', 'Furniture', 40, 480000, -520, 210, null, 'OfficeKart'], ['HP LaserJet printer', 'IT', 1, 32000, -300, 10, null, 'HP'],
    ['Kent RO water purifier', 'Pantry', 2, 36000, -250, 115, 12, 'Kent'], ['Diesel generator 25 kVA', 'Power', 1, 410000, -600, 120, 45, 'Kirloskar'],
    ['Boardroom TV 65"', 'AV', 1, 89000, -200, 165, null, 'Samsung'], ['CCTV system (12 cams)', 'Security', 1, 95000, -450, -85, 28, 'SecureEye'],
  ]) await add('assets', { name, category: cat, quantity: qty, cost, purchase_date: addDays(T, pOff), warranty_until: addDays(T, wOff), amc_until: amcOff == null ? null : addDays(T, amcOff), vendor, location: 'Main floor' });
  for (let off = -3; off <= -1; off++) {
    for (const kind of ['open', 'close']) await add('checklists', { date: addDays(T, off), kind, items: settings[`checklist_${kind}`].map(t => ({ text: t, done: true })), completed_by: [F1, F2, F3][(off + 3) % 3] });
  }

  // ---- community ----
  const ev = [
    ['Founders’ breakfast', -20, '08:30', 25, ['Ananya Rao', 'Vikram Iyer', 'Devika Reddy', 'Sameer Kohli']], ['Design critique night', -6, '18:30', 30, ['Sneha Kulkarni', 'Ananya Rao', 'Pooja Bhat']],
    ['December community mixer', 5, '18:00', 60, ['Arjun Nair', 'Farah Sheikh', 'Rohan Das']], ['GST basics for freelancers', 11, '17:00', 20, ['Ishaan Gupta']],
  ];
  for (const [title, off, time, cap, people] of ev) await add('events', { title, date: addDays(T, off), start_time: time, location: 'Community lounge', capacity: cap, fee: off === 11 ? 300 : 0, attendees: people.map(n => ({ name: n, member_id: M.find(m => m.name === n)?.id || null })), description: '' });
  for (const [off, title, body, ch] of [[-25, 'Diwali hours', 'We are closed on Diwali day. Hot desk members can use the space on Saturday instead.', 'whatsapp'], [-10, 'New coffee machine!', 'Say hello to the new bean-to-cup machine in the pantry.', 'notice_board'], [-3, 'Wi-Fi maintenance Saturday', 'Internet will be down 7–9 am this Saturday for an upgrade.', 'whatsapp'], [0, 'December mixer RSVP', 'RSVP for the mixer by Thursday.', 'email']]) {
    await add('announcements', { date: addDays(T, off), title, body, channel: ch, audience: 'All members' });
  }

  // ---- founder meetings ----
  for (const [off, title, decisions, actions] of [
    [-21, 'Monthly review – pricing', ['Raise hot desk price to ₹8,000 from next month', 'Offer 10% off for 6-month lock-in'], [{ text: 'Update pricing page', owner_id: F2, due: addDays(T, 6), task_title: 'Update website pricing page' }]],
    [-14, 'Facility upgrades', ['Buy 6 ergonomic chairs (budget ₹72,000)', 'Switch housekeeping vendor if no improvement by Jan'], [{ text: 'Order chairs', owner_id: F3, due: addDays(T, -2), task_title: 'Order 6 new ergonomic chairs' }, { text: 'Shortlist vendors', owner_id: F3, due: addDays(T, 9), task_title: 'Shortlist new housekeeping vendor' }]],
    [-7, 'Weekly founders sync', ['Push Instagram reels twice a week'], [{ text: 'Plan December mixer', owner_id: F2, due: addDays(T, 4), task_title: 'Plan December community mixer' }, { text: 'Book AC service before summer', owner_id: F3, due: addDays(T, 20) }]],
  ]) {
    await add('meetings', { title, date: addDays(T, off), agenda: '1. Numbers review\n2. Pipeline\n3. Facility\n4. AOB', notes: 'All three founders present.', decisions: decisions.map(t => ({ text: t, date: addDays(T, off) })), actions: actions.map(a => ({ text: a.text, owner_id: a.owner_id, due: a.due, task_id: a.task_title ? store.tasks.find(t => t.title === a.task_title)?.id || null : null })) }, addDays(T, off));
  }

  // ---- goals ----
  for (const [i, mk] of months.slice(1).entries()) await add('goals', { month: mk, occupancy_pct: 70 + i * 5, revenue: 280000 + i * 20000, new_members: 3 + i });

  // ---- write everything ----
  const stmts = [];
  for (const [entity, rows] of Object.entries(store)) {
    const fields = ENTITIES[entity].fields;
    const cols = ['id', 'version', 'seq', 'created_at', 'updated_at', 'created_by', 'updated_by', 'deleted', ...Object.keys(fields)];
    for (const r of rows) stmts.push({ sql: `INSERT INTO ${entity} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, args: cols.map(c => c === 'deleted' ? 0 : encodeValue(fields[c], r[c] ?? null)) });
  }
  for (const [k, v] of Object.entries(counters)) stmts.push({ sql: 'INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', args: [k, v] });
  for (let i = 0; i < stmts.length; i += 200) await db.batch(stmts.slice(i, i + 200), 'write');
  await logActivity(F1, 'system', null, 'create', 'Loaded sample data');
  console.log(`Seeded ${Object.values(store).reduce((a, r) => a + r.length, 0)} records.`);
  console.log('Founder PINs:', founders.map(f => `${f.name}: ${f.pin}`).join(' · '), '· Vault PIN:', process.env.SEED_VAULT_PIN || '864209');
}
