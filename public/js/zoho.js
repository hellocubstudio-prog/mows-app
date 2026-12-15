// One-time import from Zoho Books CSV exports (Customers, Invoices, Payments Received, Expenses).
// Everything is parsed in the browser; the server validates every record again before saving it.
import { invoiceTotals, todayIST, addDays } from '../shared/logic.js';
import { EXPENSE_CATEGORIES } from '../shared/schema.js';

// ---------- CSV ----------
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(v => v.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell); if (row.some(v => v.trim() !== '')) rows.push(row);
  if (!rows.length) return { headers: [], rows: [] };
  const headers = rows[0].map(h => h.trim());
  return { headers, rows: rows.slice(1).map(r => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()]))) };
}

const norm = s => String(s || '').toLowerCase().replace(/%/g, 'pct').replace(/#/g, 'no').replace(/[^a-z0-9]/g, '');
const key = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

// ---------- what each Zoho file holds ----------
export const FILES = {
  contacts: {
    label: 'Customers', zoho: 'Sales → Customers', fields: [
      { k: 'name', label: 'Customer name', req: true, a: ['displayname', 'contactname', 'customername', 'name'] },
      { k: 'company', label: 'Company', a: ['companyname', 'company'] },
      { k: 'first', label: 'First name', a: ['firstname'] },
      { k: 'last', label: 'Last name', a: ['lastname'] },
      { k: 'email', label: 'Email', a: ['emailid', 'email', 'emailaddress'] },
      { k: 'phone', label: 'Phone', a: ['mobilephone', 'mobile', 'phone', 'workphone', 'mobilenumber'] },
      { k: 'gstin', label: 'GSTIN', a: ['gstidentificationnumbergstin', 'gstin', 'gstno', 'gstnumber', 'gstinuin'] },
      { k: 'status', label: 'Status', a: ['status'] },
      { k: 'type', label: 'Contact type', a: ['contacttype', 'type'] },
      { k: 'created', label: 'Created on', a: ['createdtime', 'createddate', 'createdon', 'customersince'] },
      { k: 'notes', label: 'Notes', a: ['notes', 'remarks'] },
    ],
  },
  invoices: {
    label: 'Invoices', zoho: 'Sales → Invoices', fields: [
      { k: 'number', label: 'Invoice number', req: true, a: ['invoicenumber', 'invoiceno', 'invoice'] },
      { k: 'date', label: 'Invoice date', req: true, a: ['invoicedate', 'date'] },
      { k: 'due', label: 'Due date', a: ['duedate'] },
      { k: 'customer', label: 'Customer name', req: true, a: ['customername', 'customer', 'displayname', 'contactname'] },
      { k: 'status', label: 'Status', a: ['invoicestatus', 'status'] },
      { k: 'item', label: 'Item name', a: ['itemname', 'item', 'productname'] },
      { k: 'desc', label: 'Item description', a: ['itemdesc', 'itemdescription', 'description'] },
      { k: 'qty', label: 'Quantity', a: ['quantity', 'qty'] },
      { k: 'rate', label: 'Item price', a: ['itemprice', 'rate', 'unitprice', 'price'] },
      { k: 'taxpct', label: 'Tax %', a: ['itemtaxpct', 'taxpct', 'taxrate', 'gstpct', 'taxpercentage', 'itemtaxrate'] },
      { k: 'subtotal', label: 'Sub total', a: ['subtotal'] },
      { k: 'total', label: 'Total', a: ['total', 'invoicetotal', 'totalamount'] },
      { k: 'balance', label: 'Balance due', a: ['balance', 'balancedue'] },
      { k: 'notes', label: 'Notes', a: ['notes', 'customernotes'] },
    ],
  },
  payments: {
    label: 'Payments received', zoho: 'Sales → Payments Received', fields: [
      { k: 'number', label: 'Payment number', a: ['paymentnumber', 'paymentno', 'customerpaymentid', 'paymentid'] },
      { k: 'date', label: 'Date', req: true, a: ['date', 'paymentdate'] },
      { k: 'customer', label: 'Customer name', a: ['customername', 'customer', 'displayname'] },
      { k: 'amount', label: 'Amount', req: true, a: ['amount', 'amountreceived', 'paymentamount', 'total'] },
      { k: 'applied', label: 'Amount applied to invoice', a: ['amountappliedtoinvoice', 'amountapplied', 'appliedamount', 'invoicepaymentamount'] },
      { k: 'invoice', label: 'Invoice number', a: ['invoicenumber', 'invoiceno', 'invoice'] },
      { k: 'mode', label: 'Payment mode', a: ['mode', 'paymentmode', 'paymentmethod'] },
      { k: 'reference', label: 'Reference / UTR', a: ['referencenumber', 'reference', 'referenceno', 'utr'] },
      { k: 'account', label: 'Deposit to', a: ['depositto', 'depositedto', 'paidthrough', 'account', 'bankaccount'] },
      { k: 'notes', label: 'Notes', a: ['description', 'notes'] },
    ],
  },
  expenses: {
    label: 'Expenses', zoho: 'Purchases → Expenses', fields: [
      { k: 'date', label: 'Date', req: true, a: ['expensedate', 'date'] },
      { k: 'category', label: 'Expense account', req: true, a: ['expenseaccount', 'expensecategory', 'category', 'account', 'accountname'] },
      { k: 'amount', label: 'Amount', req: true, a: ['total', 'totalamount', 'amount', 'expenseamount'] },
      { k: 'paid', label: 'Paid through', a: ['paidthrough', 'paidfrom', 'paymentaccount'] },
      { k: 'vendor', label: 'Vendor', a: ['vendor', 'vendorname', 'paidto'] },
      { k: 'desc', label: 'Description', a: ['description', 'notes'] },
      { k: 'reference', label: 'Reference', a: ['referencenumber', 'reference', 'referenceno'] },
      { k: 'id', label: 'Expense ID', a: ['expenseid', 'entrynumber', 'id'] },
    ],
  },
};

/** Best guess of which Zoho column feeds each field. */
export function guessMapping(file, headers) {
  const byNorm = new Map(headers.map(h => [norm(h), h]));
  const used = new Set(); const map = {};
  for (const f of FILES[file].fields) {
    const h = f.a.map(a => byNorm.get(a)).find(x => x && !used.has(x));
    if (h) { map[f.k] = h; used.add(h); }
  }
  return map;
}

/** Which Zoho file is this? (by its columns) */
export function detectFile(headers) {
  const n = new Set(headers.map(norm));
  if (n.has('paymentnumber') || n.has('customerpaymentid') || n.has('amountappliedtoinvoice') || n.has('depositto')) return 'payments';
  if (n.has('expenseaccount') || n.has('expensedate')) return 'expenses';
  if (n.has('invoicenumber') && (n.has('itemname') || n.has('invoicedate'))) return 'invoices';
  if (n.has('displayname') || n.has('contactname') || n.has('contacttype') || n.has('companyname')) return 'contacts';
  return null;
}

// ---------- values ----------
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const p2 = n => String(n).padStart(2, '0');
const okDate = (y, m, d) => y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${p2(m)}-${p2(d)}` : null;
/** Day-first unless the file clearly uses month-first. */
export function dateOrder(values) {
  for (const v of values) { const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(v || ''); if (m && +m[1] > 12) return 'dmy'; if (m && +m[2] > 12) return 'mdy'; }
  return 'dmy';
}
export function parseDate(v, order = 'dmy') {
  v = String(v || '').trim(); if (!v) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(v); if (m) return okDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(v);
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return order === 'mdy' ? okDate(y, +m[1], +m[2]) : okDate(y, +m[2], +m[1]); }
  m = /^(\d{1,2})[\s-]([A-Za-z]{3,4})[a-z]*[\s,-]+(\d{2,4})/.exec(v);
  if (m && MON[m[2].toLowerCase()]) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return okDate(y, MON[m[2].toLowerCase()], +m[1]); }
  m = /^([A-Za-z]{3,4})[a-z]*\s+(\d{1,2}),?\s+(\d{4})/.exec(v);
  if (m && MON[m[1].toLowerCase()]) return okDate(+m[3], MON[m[1].toLowerCase()], +m[2]);
  return null;
}
export function parseAmount(v) {
  let s = String(v ?? '').trim(); if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s);
  s = s.replace(/[^0-9.]/g, '');
  if (!s || isNaN(Number(s))) return null;
  return Math.round(Number(s) * (neg ? -100 : 100)) / 100;
}
const PHONE_RE = /^\+?[0-9 ()-]{7,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const cut = (s, n) => (s ? String(s).slice(0, n) : null);
const cleanPhone = v => { const s = String(v || '').replace(/[^\d+ ()-]/g, '').trim(); return PHONE_RE.test(s) ? s : null; };
const cleanEmail = v => { const s = String(v || '').trim().split(/[;,\s]/)[0]; return EMAIL_RE.test(s) ? s.toLowerCase() : null; };
const cleanGstin = v => { const s = String(v || '').trim().toUpperCase(); return GSTIN_RE.test(s) ? s : null; };

export function payMethod(mode) {
  const s = key(mode);
  if (/upi|gpay|google pay|phonepe|paytm|bhim/.test(s)) return 'upi';
  if (/cash/.test(s)) return 'cash';
  if (/card|credit|debit|razorpay|stripe/.test(s)) return 'card';
  return 'bank';
}
const CAT_RULES = [
  [/rent|lease|licen[cs]e fee/, 'rent'], [/electric|power|bescom|tneb|msedcl|\beb\b|diesel|generator/, 'electricity'],
  [/internet|broadband|wifi|wi-fi|fibernet|airtel|\bjio\b|\bact\b|telephone/, 'internet'], [/housekeep|cleaning|sanit/, 'housekeeping'],
  [/salar|wage|payroll|staff|employee|bonus/, 'staff_salary'], [/repair|maint|amc/, 'maintenance'],
  [/market|advert|\bads?\b|promotion|instagram|facebook|google ads|print/, 'marketing'], [/software|subscription|saas|zoho|google workspace|hosting/, 'software'],
  [/pantry|tea|coffee|food|snack|grocer|meal|refresh|milk|water/, 'pantry'], [/\btax|gst|tds|professional tax|property tax/, 'taxes'],
  [/emi|loan|interest/, 'loan_emi'],
];
export function expenseCategory(name) {
  const s = key(name);
  for (const [re, c] of CAT_RULES) if (re.test(s)) return c;
  return EXPENSE_CATEGORIES.includes(s) ? s : 'other';
}
const accType = name => (/cash|petty/i.test(name) ? 'cash' : /upi/i.test(name) ? 'upi' : 'bank');

async function zid(...parts) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('|')));
  return 'z' + btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 23);
}

/**
 * Turn parsed Zoho files into create operations.
 * files: { contacts?: {rows, map}, invoices?: …, payments?: …, expenses?: … }
 * opts: { planId | null (create an "Imported from Zoho" plan), accountId | null (create "Bank"), paidFromStatus }
 */
export async function buildImport(files, store, opts) {
  const ops = []; const warn = []; const today = todayIST();
  const settings = store.settings || {};
  const dueDays = Number.isInteger(settings.invoice_due_days) ? settings.invoice_due_days : 7;
  const add = (entity, id, data, label) => ops.push({ entity, id, data, label });
  const val = (file, row, k) => { const h = files[file].map[k]; return h ? (row[h] ?? '').trim() : ''; };
  const has = (file, k) => !!files[file]?.map[k];

  // Plan for imported members
  let planId = opts.planId; let plan = planId ? store.get('plans', planId) : null;
  if (!plan) {
    planId = await zid('zoho', 'plan'); plan = { price: 0, billing_cycle: 'monthly' };
    if (!store.get('plans', planId)) add('plans', planId, { name: 'Imported from Zoho', type: 'hot_desk', price: 0, billing_cycle: 'monthly', active: true }, 'Imported from Zoho');
  }

  // Accounts: match by name, else create
  const accByName = new Map(store.all('accounts').filter(a => !a.deleted).map(a => [key(a.name), a.id]));
  let defaultAcc = opts.accountId && store.get('accounts', opts.accountId) ? opts.accountId : null;
  const newAccounts = new Set();
  const account = async name => {
    const k = key(name);
    if (!k) {
      if (!defaultAcc) { defaultAcc = accByName.get('bank') || await zid('zoho', 'acc', 'bank'); if (!accByName.has('bank')) { accByName.set('bank', defaultAcc); add('accounts', defaultAcc, { name: 'Bank', type: 'bank', opening_balance: 0 }, 'Bank'); newAccounts.add('Bank'); } }
      return defaultAcc;
    }
    if (accByName.has(k)) return accByName.get(k);
    const id = await zid('zoho', 'acc', k); accByName.set(k, id);
    add('accounts', id, { name: cut(name.trim(), 60), type: accType(name), opening_balance: 0 }, name); newAccounts.add(name.trim());
    return id;
  };

  // Members: one per customer name (existing app members with the same name are reused)
  const memberByName = new Map(store.all('members').filter(m => !m.deleted).map(m => [key(m.name), m.id]));
  const pending = new Map(); // key -> member data (created at the end, once dates are known)
  const lastInvoice = new Map(); const firstInvoice = new Map();
  const member = async (name, extra = {}) => {
    const k = key(name); if (!k) return null;
    if (memberByName.has(k) && !pending.has(k)) return memberByName.get(k);
    if (!pending.has(k)) { const id = await zid('zoho', 'member', k); memberByName.set(k, id); pending.set(k, { id, name: cut(name.trim(), 120) }); }
    Object.assign(pending.get(k), Object.fromEntries(Object.entries(extra).filter(([, v]) => v != null && v !== '')));
    return pending.get(k).id;
  };

  // 1. Customers
  if (files.contacts) {
    const f = files.contacts; const order = dateOrder(f.rows.map(r => val('contacts', r, 'created')));
    let vendors = 0;
    for (const r of f.rows) {
      if (/vendor|supplier/i.test(val('contacts', r, 'type'))) { vendors++; continue; }
      const name = val('contacts', r, 'name') || [val('contacts', r, 'first'), val('contacts', r, 'last')].filter(Boolean).join(' ') || val('contacts', r, 'company');
      if (!name) continue;
      const rawPhone = val('contacts', r, 'phone'), rawEmail = val('contacts', r, 'email'), rawG = val('contacts', r, 'gstin');
      const notes = [val('contacts', r, 'notes'), rawPhone && !cleanPhone(rawPhone) ? `Phone: ${rawPhone}` : '', rawEmail && !cleanEmail(rawEmail) ? `Email: ${rawEmail}` : '', rawG && !cleanGstin(rawG) ? `GSTIN: ${rawG}` : ''].filter(Boolean).join('\n');
      await member(name, {
        company: cut(val('contacts', r, 'company'), 120), phone: cleanPhone(rawPhone), email: cleanEmail(rawEmail), gstin: cleanGstin(rawG),
        created: parseDate(val('contacts', r, 'created'), order), zohoStatus: val('contacts', r, 'status'), notes: cut(notes, 4000),
      });
    }
    if (vendors) warn.push(`${vendors} vendor${vendors === 1 ? '' : 's'} in the customers file ${vendors === 1 ? 'was' : 'were'} skipped (they are not members).`);
  }

  // 2. Invoices (Zoho exports one row per line item)
  const invByNumber = new Map(store.all('invoices').filter(i => !i.deleted && i.number).map(i => [key(i.number), { id: i.id, total: i.total }]));
  const zohoPaid = []; // invoices Zoho shows as (part) paid
  if (files.invoices) {
    const f = files.invoices; const order = dateOrder(f.rows.flatMap(r => [val('invoices', r, 'date'), val('invoices', r, 'due')]));
    const groups = new Map();
    for (const r of f.rows) { const n = val('invoices', r, 'number'); if (!n) continue; if (!groups.has(key(n))) groups.set(key(n), []); groups.get(key(n)).push(r); }
    let badDate = 0, noCust = 0, adjusted = 0;
    for (const [nk, rows] of groups) {
      const r0 = rows[0]; const number = val('invoices', r0, 'number');
      if (invByNumber.has(nk)) continue; // already in the app
      const issue = parseDate(val('invoices', r0, 'date'), order); if (!issue) { badDate++; continue; }
      const cust = val('invoices', r0, 'customer'); if (!cust) { noCust++; continue; }
      const memberId = await member(cust);
      let due = parseDate(val('invoices', r0, 'due'), order) || addDays(issue, dueDays); if (due < issue) due = issue;
      const zStatus = key(val('invoices', r0, 'status'));
      const status = /void|cancel/.test(zStatus) ? 'void' : /draft/.test(zStatus) ? 'draft' : 'sent';
      let items = rows.map(r => {
        const name = val('invoices', r, 'item'), desc = val('invoices', r, 'desc');
        const text = (name && desc && desc !== name ? `${name} — ${desc}` : name || desc || 'Membership').replace(/\s+/g, ' ');
        const qty = parseAmount(val('invoices', r, 'qty')); const rate = parseAmount(val('invoices', r, 'rate'));
        return { desc: cut(text, 200), qty: qty > 0 ? qty : 1, rate: rate > 0 ? rate : 0 };
      }).filter(i => i.rate > 0 || rows.length === 1).slice(0, 50);
      const pct = rows.map(r => parseAmount(val('invoices', r, 'taxpct'))).find(x => x != null);
      const zTotal = parseAmount(val('invoices', r0, 'total')); const zSub = parseAmount(val('invoices', r0, 'subtotal'));
      let gst = pct != null ? pct : (zTotal > 0 && zSub > 0 ? [0, 5, 12, 18, 28].reduce((b, x) => Math.abs(zTotal / zSub - 1 - x / 100) < Math.abs(zTotal / zSub - 1 - b / 100) ? x : b, 18) : 18);
      gst = Math.min(28, Math.max(0, gst));
      if (!items.length) items = [{ desc: 'Membership', qty: 1, rate: 0 }];
      // Match Zoho's total exactly (discounts, rounding) by scaling the line rates.
      if (zTotal > 0) {
        const calc = invoiceTotals(items, gst).total;
        if (Math.abs(calc - zTotal) > 0.5) {
          const targetSub = zTotal / (1 + gst / 100); const sub = items.reduce((s, i) => s + i.qty * i.rate, 0);
          if (sub > 0) items = items.map(i => ({ ...i, rate: Math.round(i.rate * targetSub / sub * 100) / 100 }));
          else items = [{ ...items[0], qty: 1, rate: Math.round(targetSub * 100) / 100 }];
          adjusted++;
        }
      }
      const id = await zid('zoho', 'invoice', nk);
      const total = invoiceTotals(items, gst).total;
      invByNumber.set(nk, { id, total, memberId, due, issue });
      add('invoices', id, { number: cut(number, 30), member_id: memberId, issue_date: issue, due_date: due, items, gst_rate: gst, status, notes: cut(val('invoices', r0, 'notes'), 2000) }, `Invoice ${number}`);
      if (!firstInvoice.has(memberId) || issue < firstInvoice.get(memberId)) firstInvoice.set(memberId, issue);
      if (!lastInvoice.has(memberId) || issue > lastInvoice.get(memberId)) lastInvoice.set(memberId, issue);
      if (status === 'sent' && /paid/.test(zStatus)) {
        const bal = parseAmount(val('invoices', r0, 'balance'));
        const paid = bal != null ? Math.round((total - bal) * 100) / 100 : (/partial/.test(zStatus) ? 0 : total);
        if (paid > 0) zohoPaid.push({ id, number, memberId, amount: Math.min(paid, total), date: due < today ? due : issue });
      }
    }
    if (badDate) warn.push(`${badDate} invoice${badDate === 1 ? '' : 's'} skipped: the date could not be read.`);
    if (noCust) warn.push(`${noCust} invoice${noCust === 1 ? '' : 's'} skipped: no customer name.`);
    if (adjusted) warn.push(`${adjusted} invoice${adjusted === 1 ? '' : 's'} had a discount or rounding; line prices were adjusted so the total matches Zoho.`);
  }

  // 3. Payments received
  if (files.payments) {
    const f = files.payments; const order = dateOrder(f.rows.map(r => val('payments', r, 'date')));
    const groups = new Map(); let i = 0;
    for (const r of f.rows) { const n = val('payments', r, 'number') || `row${i++}`; if (!groups.has(n)) groups.set(n, []); groups.get(n).push(r); }
    let badDate = 0, unlinked = 0;
    for (const [num, rows] of groups) {
      const r0 = rows[0];
      const date = parseDate(val('payments', r0, 'date'), order); if (!date) { badDate++; continue; }
      const total = parseAmount(val('payments', r0, 'amount')) || 0;
      const accountId = await account(val('payments', r0, 'account'));
      const cust = val('payments', r0, 'customer');
      const base = { date, method: payMethod(val('payments', r0, 'mode')), account_id: accountId, category: 'membership', reference: cut(val('payments', r0, 'reference') || (num.startsWith('row') ? '' : num), 80), notes: cut(val('payments', r0, 'notes'), 1000) };
      const receipt = num.startsWith('row') ? null : cut(num, 30);
      let applied = 0; let part = 0;
      for (const r of rows) {
        const invNo = val('payments', r, 'invoice'); const inv = invNo ? invByNumber.get(key(invNo)) : null;
        const amt = has('payments', 'applied') ? parseAmount(val('payments', r, 'applied')) : (rows.length === 1 ? total : null);
        if (!inv || !(amt > 0)) continue;
        applied += amt;
        add('payments', await zid('zoho', 'payment', num, invNo), { ...base, invoice_id: inv.id, member_id: inv.memberId || store.get('invoices', inv.id)?.member_id, amount: amt, receipt_no: receipt && rows.length > 1 ? cut(`${receipt}-${++part}`, 30) : receipt }, `Payment ${num.startsWith('row') ? date : num}`);
      }
      const rest = Math.round((total - applied) * 100) / 100;
      if (rest > 0.5) {
        unlinked++;
        add('payments', await zid('zoho', 'payment', num, 'advance'), { ...base, member_id: cust ? await member(cust) : null, amount: rest, receipt_no: receipt && applied ? cut(`${receipt}-A`, 30) : receipt }, `Payment ${num.startsWith('row') ? date : num}`);
      }
    }
    if (badDate) warn.push(`${badDate} payment${badDate === 1 ? '' : 's'} skipped: the date could not be read.`);
    if (unlinked) warn.push(`${unlinked} payment${unlinked === 1 ? ' is' : 's are'} not linked to an invoice (advance, or invoice not in the file) and will count as income on its date.`);
  } else if (zohoPaid.length && opts.paidFromStatus) {
    const accountId = await account('');
    for (const p of zohoPaid) add('payments', await zid('zoho', 'paidstatus', p.number), { invoice_id: p.id, member_id: p.memberId, date: p.date, amount: p.amount, method: 'bank', account_id: accountId, category: 'membership', reference: 'Zoho', notes: 'Marked paid in Zoho (imported without payment details)' }, `Payment for ${p.number}`);
    warn.push(`${zohoPaid.length} invoice${zohoPaid.length === 1 ? '' : 's'} marked paid in Zoho will get a payment dated on the due date (no payments file chosen).`);
  } else if (zohoPaid.length) {
    warn.push(`${zohoPaid.length} invoice${zohoPaid.length === 1 ? ' is' : 's are'} paid in Zoho but no payments file was chosen; they will show as unpaid.`);
  }

  // 4. Expenses
  if (files.expenses) {
    const f = files.expenses; const order = dateOrder(f.rows.map(r => val('expenses', r, 'date')));
    const seen = new Map(); let badDate = 0, zero = 0;
    for (const r of f.rows) {
      const date = parseDate(val('expenses', r, 'date'), order); if (!date) { badDate++; continue; }
      const amount = parseAmount(val('expenses', r, 'amount')); if (!(amount > 0)) { zero++; continue; }
      const zAcc = val('expenses', r, 'category'); const cat = expenseCategory(zAcc);
      const desc = [val('expenses', r, 'desc'), cat === 'other' && zAcc ? `(${zAcc})` : ''].filter(Boolean).join(' ') || zAcc || 'Expense';
      const sig = val('expenses', r, 'id') || [date, amount, zAcc, val('expenses', r, 'vendor'), val('expenses', r, 'desc'), val('expenses', r, 'reference')].join('|');
      const n = (seen.get(sig) || 0) + 1; seen.set(sig, n);
      add('transactions', await zid('zoho', 'expense', sig, n), { date, type: 'expense', category: cat, amount, account_id: await account(val('expenses', r, 'paid')), description: cut(desc, 200), vendor: cut(val('expenses', r, 'vendor'), 120), source: 'zoho' }, `Expense ${date} ${zAcc}`);
    }
    if (badDate) warn.push(`${badDate} expense${badDate === 1 ? '' : 's'} skipped: the date could not be read.`);
    if (zero) warn.push(`${zero} expense row${zero === 1 ? '' : 's'} with no amount skipped.`);
  }

  // Members last (their dates and status depend on the invoices), but saved first.
  const recent = addDays(today, -60);
  const memberOps = [];
  let active = 0;
  for (const m of pending.values()) {
    const first = firstInvoice.get(m.id); const last = lastInvoice.get(m.id);
    const start = [m.created, first].filter(Boolean).sort()[0] || today;
    const status = files.invoices ? (last && last >= recent ? 'active' : 'ended') : (/inactive/i.test(m.zohoStatus || '') ? 'ended' : 'active');
    if (status === 'active') active++;
    memberOps.push({ entity: 'members', id: m.id, label: m.name, data: {
      name: m.name, company: m.company || null, phone: m.phone || null, email: m.email || null, gstin: m.gstin || null,
      plan_id: planId, start_date: start > today ? today : start, billing_cycle: plan.billing_cycle === 'one-time' ? 'monthly' : (plan.billing_cycle || 'monthly'),
      price: Number(plan.price) || 0, team_size: 1, status, end_date: status === 'ended' && last ? (last < start ? start : last) : null, notes: m.notes || null,
    } });
  }
  ops.unshift(...memberOps);
  if (newAccounts.size) warn.push(`New money account${newAccounts.size === 1 ? '' : 's'}: ${[...newAccounts].join(', ')} (opening balance ₹0 — set it in Finance).`);

  const count = e => ops.filter(o => o.entity === e).length;
  return { ops, warn, counts: { members: count('members'), active, invoices: count('invoices'), payments: count('payments'), expenses: count('transactions'), accounts: count('accounts') } };
}
