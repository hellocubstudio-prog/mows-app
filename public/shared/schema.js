// Shared entity schema: used by the server (validation, tables) and the client (forms, lists).
// Field types: text, textarea, int, number, money, date, time, datetime, enum, ref, bool, email, phone, gstin, json

export const BILLING_CYCLES = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'one-time'];
export const PLAN_TYPES = ['day_pass', 'hot_desk', 'dedicated_desk', 'private_cabin', 'virtual_office', 'meeting_credits'];
export const PLAN_TYPE_LABELS = {
  day_pass: 'Day pass', hot_desk: 'Hot desk', dedicated_desk: 'Dedicated desk',
  private_cabin: 'Private cabin', virtual_office: 'Virtual office', meeting_credits: 'Meeting-room credits',
};
export const LEAD_STAGES = ['new', 'tour_booked', 'toured', 'proposal', 'won', 'lost'];
export const LEAD_STAGE_LABELS = {
  new: 'New enquiry', tour_booked: 'Tour booked', toured: 'Toured', proposal: 'Proposal sent', won: 'Won', lost: 'Lost',
};
export const LEAD_SOURCES = ['instagram', 'google', 'walk-in', 'referral', 'broker', 'other'];
export const PAY_METHODS = ['upi', 'cash', 'bank', 'card'];
export const EXPENSE_CATEGORIES = ['rent', 'electricity', 'internet', 'housekeeping', 'staff_salary', 'maintenance',
  'marketing', 'software', 'pantry', 'taxes', 'loan_emi', 'other'];
export const INCOME_CATEGORIES = ['membership', 'day_pass', 'meeting_room', 'events', 'other_income'];
export const TASK_AREAS = ['ops', 'sales', 'finance', 'community', 'facility'];
export const TICKET_CATEGORIES = ['ac', 'wifi', 'chairs', 'cleaning', 'electrical', 'plumbing', 'other'];

const MAX_ID = 64;

export const ENTITIES = {
  plans: {
    label: 'Plan', title: 'name', fields: {
      name: { type: 'text', required: true, max: 80 },
      type: { type: 'enum', options: PLAN_TYPES, required: true, labels: PLAN_TYPE_LABELS },
      price: { type: 'money', required: true, min: 0, label: 'Price (₹, before GST)' },
      billing_cycle: { type: 'enum', options: BILLING_CYCLES, required: true },
      team_size: { type: 'int', min: 1, max: 200, label: 'Team size (cabins)' },
      credit_hours: { type: 'int', min: 0, max: 1000, label: 'Meeting-room hours / month' },
      active: { type: 'bool', default: true },
    },
  },
  spaces: {
    label: 'Space', title: 'code', fields: {
      code: { type: 'text', required: true, max: 20, label: 'Code' },
      name: { type: 'text', max: 80 },
      kind: { type: 'enum', options: ['hot_desk', 'dedicated_desk', 'cabin', 'meeting_room'], required: true },
      floor: { type: 'int', required: true, min: 0, max: 50, default: 1 },
      capacity: { type: 'int', required: true, min: 1, max: 200, default: 1 },
      price: { type: 'money', min: 0, label: 'Price (₹ / month, or / hour for rooms)' },
      reserved: { type: 'bool', label: 'Reserved (held, not sellable)' },
      notes: { type: 'textarea', max: 1000 },
    },
  },
  members: {
    label: 'Member', title: 'name', fields: {
      name: { type: 'text', required: true, max: 120 },
      company: { type: 'text', max: 120 },
      phone: { type: 'phone' },
      email: { type: 'email' },
      member_code: { type: 'text', max: 20, label: 'Member ID', auto: true },
      plan_id: { type: 'ref', ref: 'plans', required: true, label: 'Plan' },
      space_id: { type: 'ref', ref: 'spaces', label: 'Seat / cabin' },
      team_size: { type: 'int', min: 1, max: 200, default: 1 },
      start_date: { type: 'date', required: true },
      end_date: { type: 'date', label: 'End date (optional)' },
      billing_cycle: { type: 'enum', options: BILLING_CYCLES, required: true, default: 'monthly' },
      price: { type: 'money', required: true, min: 0, label: 'Price per cycle (₹, before GST)' },
      deposit: { type: 'money', min: 0, label: 'Security deposit (₹)' },
      credit_hours: { type: 'int', min: 0, max: 1000, label: 'Meeting-room hours / month' },
      gstin: { type: 'gstin', label: 'Member GSTIN' },
      status: { type: 'enum', options: ['active', 'paused', 'ended'], required: true, default: 'active' },
      notes: { type: 'textarea', max: 4000 },
    },
  },
  checkins: {
    label: 'Check-in', title: 'name', fields: {
      date: { type: 'date', required: true },
      member_id: { type: 'ref', ref: 'members', label: 'Member' },
      name: { type: 'text', max: 120, label: 'Guest name (walk-in)' },
      time_in: { type: 'time' },
      time_out: { type: 'time' },
    },
  },
  bookings: {
    label: 'Booking', title: 'title', fields: {
      kind: { type: 'enum', options: ['meeting_room', 'day_pass'], required: true, default: 'meeting_room' },
      space_id: { type: 'ref', ref: 'spaces', label: 'Room / desk' },
      member_id: { type: 'ref', ref: 'members', label: 'Member' },
      guest_name: { type: 'text', max: 120, label: 'Walk-in name' },
      guest_phone: { type: 'phone', label: 'Walk-in phone' },
      title: { type: 'text', max: 120 },
      date: { type: 'date', required: true },
      start_time: { type: 'time', label: 'Start' },
      end_time: { type: 'time', label: 'End' },
      status: { type: 'enum', options: ['confirmed', 'cancelled'], required: true, default: 'confirmed' },
      credits_used: { type: 'number', min: 0, label: 'Credit hours used', computed: true },
      charge: { type: 'money', min: 0, label: 'Chargeable (₹)', computed: true },
      notes: { type: 'textarea', max: 1000 },
    },
  },
  leads: {
    label: 'Lead', title: 'name', fields: {
      name: { type: 'text', required: true, max: 120 },
      company: { type: 'text', max: 120 },
      phone: { type: 'phone' },
      email: { type: 'email' },
      team_size: { type: 'int', min: 1, max: 500, default: 1 },
      plan_interest: { type: 'enum', options: PLAN_TYPES, labels: PLAN_TYPE_LABELS },
      budget: { type: 'money', min: 0, label: 'Budget (₹ / month)' },
      source: { type: 'enum', options: LEAD_SOURCES, required: true, default: 'instagram' },
      stage: { type: 'enum', options: LEAD_STAGES, required: true, default: 'new', labels: LEAD_STAGE_LABELS },
      lost_reason: { type: 'text', max: 200 },
      assigned_to: { type: 'ref', ref: 'founders', label: 'Assigned founder' },
      next_follow_up: { type: 'date', label: 'Next follow-up' },
      member_id: { type: 'ref', ref: 'members', label: 'Converted member', hidden: true },
      notes: { type: 'textarea', max: 4000 },
    },
  },
  invoices: {
    label: 'Invoice', title: 'number', fields: {
      number: { type: 'text', max: 30, auto: true },
      member_id: { type: 'ref', ref: 'members', required: true, label: 'Member' },
      issue_date: { type: 'date', required: true },
      due_date: { type: 'date', required: true },
      period_start: { type: 'date' },
      period_end: { type: 'date' },
      items: { type: 'json', label: 'Line items', default: [] },
      subtotal: { type: 'money', computed: true },
      gst_rate: { type: 'number', min: 0, max: 28, default: 18 },
      gst: { type: 'money', computed: true },
      total: { type: 'money', computed: true },
      status: { type: 'enum', options: ['draft', 'sent', 'void'], required: true, default: 'draft' },
      notes: { type: 'textarea', max: 2000 },
    },
  },
  payments: {
    label: 'Payment', title: 'reference', fields: {
      invoice_id: { type: 'ref', ref: 'invoices', label: 'Invoice' },
      member_id: { type: 'ref', ref: 'members', label: 'Member' },
      date: { type: 'date', required: true },
      amount: { type: 'money', required: true, min: 0.01 },
      method: { type: 'enum', options: PAY_METHODS, required: true, default: 'upi' },
      account_id: { type: 'ref', ref: 'accounts', required: true, label: 'Into account' },
      category: { type: 'enum', options: INCOME_CATEGORIES, default: 'membership', required: true },
      reference: { type: 'text', max: 80, label: 'UTR / reference' },
      receipt_no: { type: 'text', max: 30, auto: true },
      notes: { type: 'textarea', max: 1000 },
    },
  },
  deposits: {
    label: 'Deposit', title: 'member_id', fields: {
      member_id: { type: 'ref', ref: 'members', required: true, label: 'Member' },
      amount: { type: 'money', required: true, min: 0 },
      received_date: { type: 'date', required: true },
      account_id: { type: 'ref', ref: 'accounts', label: 'Account' },
      status: { type: 'enum', options: ['held', 'refunded', 'adjusted'], required: true, default: 'held' },
      refund_date: { type: 'date' },
      refund_amount: { type: 'money', min: 0 },
      notes: { type: 'textarea', max: 1000 },
    },
  },
  accounts: {
    label: 'Account', title: 'name', fields: {
      name: { type: 'text', required: true, max: 60 },
      type: { type: 'enum', options: ['bank', 'cash', 'upi'], required: true },
      opening_balance: { type: 'money', default: 0 },
      opening_date: { type: 'date' },
    },
  },
  transactions: {
    label: 'Transaction', title: 'description', fields: {
      date: { type: 'date', required: true },
      type: { type: 'enum', options: ['income', 'expense', 'transfer'], required: true, default: 'expense' },
      category: { type: 'text', required: true, max: 40 },
      amount: { type: 'money', required: true, min: 0.01 },
      account_id: { type: 'ref', ref: 'accounts', required: true, label: 'Account' },
      to_account_id: { type: 'ref', ref: 'accounts', label: 'To account (transfers)' },
      description: { type: 'text', max: 200 },
      vendor: { type: 'text', max: 120 },
      source: { type: 'text', max: 80, hidden: true },
    },
  },
  budgets: {
    label: 'Budget', title: 'category', fields: {
      month: { type: 'text', required: true, pattern: '^\\d{4}-\\d{2}$', label: 'Month (YYYY-MM)' },
      category: { type: 'enum', options: EXPENSE_CATEGORIES, required: true },
      amount: { type: 'money', required: true, min: 0 },
    },
  },
  recurring: {
    label: 'Recurring bill', title: 'name', fields: {
      name: { type: 'text', required: true, max: 80 },
      category: { type: 'enum', options: EXPENSE_CATEGORIES, required: true },
      amount: { type: 'money', required: true, min: 0 },
      day_of_month: { type: 'int', required: true, min: 1, max: 28, label: 'Due day of month' },
      account_id: { type: 'ref', ref: 'accounts', label: 'Pay from' },
      vendor: { type: 'text', max: 120 },
      last_paid_month: { type: 'text', max: 7, hidden: true },
      active: { type: 'bool', default: true },
    },
  },
  loans: {
    label: 'Loan / EMI', title: 'lender', fields: {
      lender: { type: 'text', required: true, max: 80 },
      principal: { type: 'money', required: true, min: 0 },
      rate: { type: 'number', min: 0, max: 60, label: 'Interest % p.a.' },
      emi: { type: 'money', required: true, min: 0, label: 'EMI (₹)' },
      start_date: { type: 'date', required: true },
      tenure_months: { type: 'int', required: true, min: 1, max: 360 },
      emis_paid: { type: 'int', min: 0, max: 360, default: 0 },
      day_of_month: { type: 'int', min: 1, max: 28, default: 5, label: 'EMI day' },
      account_id: { type: 'ref', ref: 'accounts', label: 'Pay from' },
    },
  },
  capital: {
    label: 'Founder entry', title: 'note', fields: {
      founder_id: { type: 'ref', ref: 'founders', required: true, label: 'Founder' },
      date: { type: 'date', required: true },
      type: { type: 'enum', options: ['capital', 'drawing'], required: true, default: 'capital' },
      amount: { type: 'money', required: true, min: 0.01 },
      account_id: { type: 'ref', ref: 'accounts', label: 'Account' },
      note: { type: 'text', max: 200 },
    },
  },
  tasks: {
    label: 'Task', title: 'title', fields: {
      title: { type: 'text', required: true, max: 200 },
      status: { type: 'enum', options: ['todo', 'in_progress', 'done'], required: true, default: 'todo',
        labels: { todo: 'To do', in_progress: 'In progress', done: 'Done' } },
      owner_id: { type: 'ref', ref: 'founders', label: 'Owner' },
      area: { type: 'enum', options: TASK_AREAS, required: true, default: 'ops' },
      due_date: { type: 'date' },
      due_time: { type: 'time' },
      subtasks: { type: 'json', default: [], label: 'Subtasks' },
      meeting_id: { type: 'ref', ref: 'meetings', hidden: true },
      notes: { type: 'textarea', max: 4000 },
    },
  },
  tickets: {
    label: 'Ticket', title: 'title', fields: {
      title: { type: 'text', required: true, max: 200 },
      category: { type: 'enum', options: TICKET_CATEGORIES, required: true, default: 'other' },
      priority: { type: 'enum', options: ['low', 'medium', 'high', 'urgent'], required: true, default: 'medium' },
      status: { type: 'enum', options: ['open', 'in_progress', 'resolved'], required: true, default: 'open',
        labels: { open: 'Open', in_progress: 'In progress', resolved: 'Resolved' } },
      location: { type: 'text', max: 80 },
      reported_on: { type: 'date', required: true },
      assigned_to: { type: 'ref', ref: 'founders', label: 'Owner' },
      vendor: { type: 'text', max: 120 },
      cost: { type: 'money', min: 0 },
      notes: { type: 'textarea', max: 2000 },
    },
  },
  assets: {
    label: 'Asset', title: 'name', fields: {
      name: { type: 'text', required: true, max: 120 },
      category: { type: 'text', max: 60 },
      location: { type: 'text', max: 80 },
      quantity: { type: 'int', min: 1, max: 10000, default: 1 },
      purchase_date: { type: 'date' },
      cost: { type: 'money', min: 0 },
      vendor: { type: 'text', max: 120 },
      warranty_until: { type: 'date' },
      amc_until: { type: 'date', label: 'AMC until' },
      notes: { type: 'textarea', max: 2000 },
    },
  },
  checklists: {
    label: 'Checklist', title: 'kind', fields: {
      date: { type: 'date', required: true },
      kind: { type: 'enum', options: ['open', 'close'], required: true },
      items: { type: 'json', default: [] },
      completed_by: { type: 'ref', ref: 'founders', hidden: true },
    },
  },
  events: {
    label: 'Event', title: 'title', fields: {
      title: { type: 'text', required: true, max: 160 },
      date: { type: 'date', required: true },
      start_time: { type: 'time' },
      end_time: { type: 'time' },
      location: { type: 'text', max: 80 },
      capacity: { type: 'int', min: 0, max: 5000 },
      fee: { type: 'money', min: 0 },
      attendees: { type: 'json', default: [] },
      description: { type: 'textarea', max: 4000 },
    },
  },
  announcements: {
    label: 'Announcement', title: 'title', fields: {
      date: { type: 'date', required: true },
      title: { type: 'text', required: true, max: 160 },
      body: { type: 'textarea', max: 4000 },
      channel: { type: 'enum', options: ['whatsapp', 'email', 'notice_board', 'slack'], default: 'whatsapp' },
      audience: { type: 'text', max: 80, default: 'All members' },
    },
  },
  meetings: {
    label: 'Founder meeting', title: 'title', fields: {
      title: { type: 'text', required: true, max: 160 },
      date: { type: 'date', required: true },
      agenda: { type: 'textarea', max: 4000 },
      notes: { type: 'textarea', max: 20000 },
      decisions: { type: 'json', default: [] },
      actions: { type: 'json', default: [] },
    },
  },
  goals: {
    label: 'Monthly goal', title: 'month', fields: {
      month: { type: 'text', required: true, pattern: '^\\d{4}-\\d{2}$', label: 'Month (YYYY-MM)' },
      occupancy_pct: { type: 'number', min: 0, max: 100, label: 'Occupancy target %' },
      revenue: { type: 'money', min: 0, label: 'Revenue target (₹)' },
      new_members: { type: 'int', min: 0, max: 1000, label: 'New members target' },
    },
  },
  reviews: {
    label: 'Weekly review', title: 'week_start', readonly: true, fields: {
      week_start: { type: 'date', required: true },
      data: { type: 'json', default: {} },
    },
  },
};

// Entities synced to devices (documents/files are vault-only, never synced).
export const SYNC_ENTITIES = Object.keys(ENTITIES);

const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9 ()-]{7,20}$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function isValidId(id) { return typeof id === 'string' && ID_RE.test(id) && id.length <= MAX_ID; }

function validDate(s) {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

export function fieldLabel(name, def) {
  if (def && def.label) return def.label;
  const s = name.replace(/_id$/, '').replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function optionLabel(def, v) {
  if (v == null || v === '') return '';
  if (def && def.labels && def.labels[v]) return def.labels[v];
  const s = String(v).replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Validate and normalise a record. Returns { value, errors }.
// `partial` = only validate fields present (still enforces required on create).
export function validateRecord(entity, input, { isCreate = true } = {}) {
  const spec = ENTITIES[entity];
  const errors = {};
  const value = {};
  if (!spec) return { value, errors: { _: 'Unknown entity' } };
  if (input == null || typeof input !== 'object' || Array.isArray(input)) return { value, errors: { _: 'Bad data' } };
  for (const key of Object.keys(input)) {
    if (!spec.fields[key] && !['id', 'version'].includes(key) && !key.startsWith('_')) errors[key] = 'Unknown field';
  }
  for (const [name, def] of Object.entries(spec.fields)) {
    const label = fieldLabel(name, def);
    let v = input[name];
    if (v === undefined) {
      if (isCreate) {
        if (def.default !== undefined) value[name] = typeof def.default === 'object' ? JSON.parse(JSON.stringify(def.default)) : def.default;
        else if (def.required && !def.auto) errors[name] = `${label} is required`;
      }
      continue;
    }
    if (typeof v === 'string' && def.type !== 'textarea') v = v.trim();
    const empty = v === null || v === '';
    if (empty) {
      if (def.required && !def.auto) errors[name] = `${label} is required`;
      else value[name] = def.type === 'json' ? (Array.isArray(def.default) ? [] : {}) : (def.type === 'bool' ? false : null);
      continue;
    }
    switch (def.type) {
      case 'text': case 'textarea': {
        if (typeof v !== 'string') { errors[name] = `${label} must be text`; break; }
        const max = def.max || (def.type === 'textarea' ? 4000 : 200);
        if (v.length > max) { errors[name] = `${label} is too long (max ${max})`; break; }
        if (def.pattern && !new RegExp(def.pattern).test(v)) { errors[name] = `${label} has the wrong format`; break; }
        value[name] = v; break;
      }
      case 'email':
        if (typeof v !== 'string' || v.length > 160 || !EMAIL_RE.test(v)) { errors[name] = `${label} is not a valid email`; break; }
        value[name] = v.toLowerCase(); break;
      case 'phone':
        if (typeof v !== 'string' || !PHONE_RE.test(v)) { errors[name] = `${label} is not a valid phone number`; break; }
        value[name] = v; break;
      case 'gstin': {
        const g = String(v).toUpperCase();
        if (!GSTIN_RE.test(g)) { errors[name] = `${label} is not a valid 15-character GSTIN`; break; }
        value[name] = g; break;
      }
      case 'int': case 'number': case 'money': {
        const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''));
        if (!Number.isFinite(n)) { errors[name] = `${label} must be a number`; break; }
        if (def.type === 'int' && !Number.isInteger(n)) { errors[name] = `${label} must be a whole number`; break; }
        if (def.min != null && n < def.min) { errors[name] = `${label} must be at least ${def.min}`; break; }
        if (def.max != null && n > def.max) { errors[name] = `${label} must be at most ${def.max}`; break; }
        if (def.type === 'money' && Math.abs(n) > 1e11) { errors[name] = `${label} is too large`; break; }
        value[name] = def.type === 'money' ? Math.round(n * 100) / 100 : n; break;
      }
      case 'date':
        if (typeof v !== 'string' || !validDate(v)) { errors[name] = `${label} must be a valid date`; break; }
        value[name] = v; break;
      case 'time':
        if (typeof v !== 'string' || !TIME_RE.test(v)) { errors[name] = `${label} must be a time like 09:30`; break; }
        value[name] = v; break;
      case 'enum':
        if (!def.options.includes(v)) { errors[name] = `${label} must be one of: ${def.options.join(', ')}`; break; }
        value[name] = v; break;
      case 'ref':
        if (!isValidId(v)) { errors[name] = `${label} is not a valid reference`; break; }
        value[name] = v; break;
      case 'bool':
        if (typeof v !== 'boolean' && v !== 0 && v !== 1) { errors[name] = `${label} must be yes/no`; break; }
        value[name] = !!v; break;
      case 'json': {
        let j = v;
        if (typeof j === 'string') { try { j = JSON.parse(j); } catch { errors[name] = `${label} is not valid`; break; } }
        if (typeof j !== 'object') { errors[name] = `${label} is not valid`; break; }
        if (JSON.stringify(j).length > 50000) { errors[name] = `${label} is too large`; break; }
        value[name] = j; break;
      }
      default: errors[name] = 'Unsupported field';
    }
  }
  return { value, errors };
}
