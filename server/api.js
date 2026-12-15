import express from 'express';
import zlib from 'node:zlib';
import ExcelJS from 'exceljs';
import { ENTITIES, SYNC_ENTITIES, validateRecord, isValidId, fieldLabel, optionLabel } from '../public/shared/schema.js';
import { applyRules, todayIST } from '../public/shared/logic.js';
import {
  db, getRow, listRows, writeRow, nextCounter, getCounter, nowISO, newId, getSettings, setSetting, logActivity, withLock, decode,
} from './db.js';
import { requireUser, requireWriter, requireVault, hashPin, verifyPin } from './auth.js';

// ---------- core save (used by API, jobs and seed) ----------
function fyLabel(date) {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(2)}-${String(start + 1).slice(2)}`;
}
const pad = (n, w = 4) => String(n).padStart(w, '0');

async function assignAuto(entity, rec, settings) {
  if (entity === 'members' && !rec.member_code) rec.member_code = `${settings.member_prefix || 'CW'}-${pad(await nextCounter('member'))}`;
  if (entity === 'invoices' && !rec.number) {
    const fy = fyLabel(rec.issue_date || todayIST());
    rec.number = `${settings.invoice_prefix || 'INV'}/${fy}/${pad(await nextCounter('inv:' + fy))}`;
  }
  if (entity === 'payments' && !rec.receipt_no) {
    const fy = fyLabel(rec.date || todayIST());
    rec.receipt_no = `RCPT/${fy}/${pad(await nextCounter('rcpt:' + fy))}`;
  }
}

const ctx = {
  get: (entity, id) => (entity === 'founders' ? null : getRow(entity, id)),
  list: (entity) => listRows(entity),
};

async function titleOf(entity, rec) {
  const spec = ENTITIES[entity]; const f = spec.title; const def = spec.fields[f];
  if (def?.type === 'ref' && rec[f]) { const ref = await getRow(def.ref, rec[f]).catch(() => null); return ref ? (ref[ENTITIES[def.ref].title] || '') : ''; }
  return rec[f] ?? '';
}

function describeChanges(entity, before, after) {
  const spec = ENTITIES[entity]; const out = [];
  for (const [k, def] of Object.entries(spec.fields)) {
    if (def.computed || def.type === 'json') { if (def.type === 'json' && JSON.stringify(before[k]) !== JSON.stringify(after[k])) out.push(fieldLabel(k, def).toLowerCase()); continue; }
    if ((before[k] ?? null) !== (after[k] ?? null)) {
      if (def.type === 'enum') out.push(`${fieldLabel(k, def).toLowerCase()}: ${optionLabel(def, before[k]) || '—'} → ${optionLabel(def, after[k])}`);
      else out.push(fieldLabel(k, def).toLowerCase());
    }
  }
  return out.slice(0, 6).join(', ');
}

/** Apply one mutation. Returns { status: 'ok'|'conflict'|'error', row?, errors? } */
export async function applyOp(op, user, settings, { quiet = false, rules = ctx } = {}) {
  const { entity, id } = op;
  const spec = ENTITIES[entity];
  if (!spec) return { status: 'error', errors: { _: 'Unknown entity' } };
  if (spec.readonly && user.id !== 'system') return { status: 'error', errors: { _: `${spec.label} is read-only` } };
  if (!isValidId(id)) return { status: 'error', errors: { _: 'Invalid id' } };
  const existing = await getRow(entity, id);
  // Idempotency: a retried op (response lost on a flaky network) returns the stored row instead of a false conflict.
  const opId = typeof op.op_id === 'string' && op.op_id.length <= 64 ? op.op_id : null;
  if (opId && (await db.execute({ sql: 'SELECT 1 FROM applied_ops WHERE op_id = ?', args: [opId] })).rows.length) return { status: 'ok', row: existing };
  // Optimistic concurrency: an edit must be based on the version currently stored.
  // A device that was offline with an older copy gets a conflict and the newer row back, never an overwrite.
  if (existing && user.id !== 'system' && existing.version !== op.base_version) return { status: 'conflict', row: existing };
  // An edit to a record that no longer exists (e.g. sample data was cleared) must not bring back a half record.
  if (!existing && op.op === 'upsert' && op.base_version != null && user.id !== 'system') return { status: 'error', errors: { _: 'This record no longer exists' } };
  const now = nowISO();
  const stamp = async rec => { rec.version = (existing?.version || 0) + 1; rec.seq = await nextCounter('seq'); rec.updated_at = now; rec.updated_by = user.id; };

  if (op.op === 'delete' || op.op === 'restore') {
    if (!existing) return { status: 'ok', row: null };
    const rec = { ...existing, deleted: op.op === 'delete' };
    await stamp(rec);
    await writeRow(entity, rec, { isNew: false });
    if (opId) await db.execute({ sql: 'INSERT OR IGNORE INTO applied_ops (op_id, at) VALUES (?, ?)', args: [opId, now] });
    await logActivity(user.id, entity, id, op.op, `${op.op === 'delete' ? 'Deleted' : 'Restored'} ${spec.label.toLowerCase()} ${await titleOf(entity, rec)}`);
    return { status: 'ok', row: rec };
  }
  if (op.op !== 'upsert') return { status: 'error', errors: { _: 'Unknown operation' } };

  const input = { ...(op.data || {}) };
  for (const [k, def] of Object.entries(spec.fields)) if (def.computed) delete input[k];
  delete input.id; delete input.version;
  for (const k of Object.keys(input)) if (k.startsWith('_')) delete input[k];
  const { value, errors } = validateRecord(entity, input, { isCreate: !existing });
  if (Object.keys(errors).length) return { status: 'error', errors };
  const rec = existing ? { ...existing, ...value } : { id, ...value, created_at: now, created_by: user.id, deleted: false };
  if (existing?.deleted) rec.deleted = false;
  const ruleErrors = await applyRules(entity, rec, rules);
  if (Object.keys(ruleErrors).length) return { status: 'error', errors: ruleErrors };
  await assignAuto(entity, rec, settings);
  await stamp(rec);
  await writeRow(entity, rec, { isNew: !existing });
  if (opId) await db.execute({ sql: 'INSERT OR IGNORE INTO applied_ops (op_id, at) VALUES (?, ?)', args: [opId, now] });
  if (quiet) return { status: 'ok', row: rec };
  const title = await titleOf(entity, rec);
  const summary = existing ? `Updated ${spec.label.toLowerCase()} ${title}${(() => { const c = describeChanges(entity, existing, rec); return c ? ` (${c})` : ''; })()}` : `Added ${spec.label.toLowerCase()} ${title}`;
  await logActivity(user.id, entity, id, existing ? 'update' : 'create', summary);
  return { status: 'ok', row: rec };
}

export const saveAsSystem = (entity, data, id = newId()) =>
  withLock(async () => applyOp({ entity, id, op: 'upsert', data }, { id: 'system', name: 'System' }, await getSettings()));

// ---------- settings ----------
const SETTING_RULES = {
  company_name: v => typeof v === 'string' && v.length <= 120,
  legal_name: v => typeof v === 'string' && v.length <= 160,
  address: v => typeof v === 'string' && v.length <= 400,
  gstin: v => v === '' || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v),
  state: v => typeof v === 'string' && v.length <= 60,
  invoice_prefix: v => /^[A-Z0-9-]{1,10}$/.test(v),
  member_prefix: v => /^[A-Z0-9-]{1,10}$/.test(v),
  invoice_due_days: v => Number.isInteger(v) && v >= 0 && v <= 90,
  auto_invoice: v => typeof v === 'boolean',
  bank_details: v => typeof v === 'string' && v.length <= 600,
  upi_id: v => v === '' || /^[\w.-]{2,64}@[\w.-]{2,64}$/.test(v),
  phone: v => v === '' || /^\+?[0-9 ()-]{7,20}$/.test(v),
  email: v => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v),
  checklist_open: v => Array.isArray(v) && v.length <= 40 && v.every(s => typeof s === 'string' && s.length <= 120),
  checklist_close: v => Array.isArray(v) && v.length <= 40 && v.every(s => typeof s === 'string' && s.length <= 120),
  floor_names: v => v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(s => typeof s === 'string' && s.length <= 40),
};
export const publicSettings = s => Object.fromEntries(Object.entries(s).filter(([k]) => k in SETTING_RULES));

async function founders() {
  const rows = (await db.execute('SELECT id, name, initials, role, equity_pct, deleted FROM users ORDER BY name')).rows;
  return rows.map(r => ({ ...r, deleted: !!r.deleted }));
}

// ---------- export helpers ----------
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = s => s ? `${s.slice(8, 10)} ${MON[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}` : '';
async function exportRows(entity) {
  const spec = ENTITIES[entity];
  const rows = await listRows(entity);
  const refCache = {};
  const refTitle = async (ref, id) => {
    if (!id) return '';
    if (ref === 'founders') { refCache.f ??= Object.fromEntries((await founders()).map(f => [f.id, f.name])); return refCache.f[id] || ''; }
    refCache[ref] ??= Object.fromEntries((await listRows(ref)).map(r => [r.id, r[ENTITIES[ref].title]]));
    return refCache[ref][id] ?? '';
  };
  const cols = [{ key: 'id', label: 'ID' }];
  for (const [k, def] of Object.entries(spec.fields)) cols.push({ key: k, label: def.type === 'ref' ? fieldLabel(k, def) : fieldLabel(k, def), def });
  cols.push({ key: 'created_at', label: 'Created' }, { key: 'updated_at', label: 'Updated' });
  const out = [];
  for (const r of rows) {
    const o = {};
    for (const c of cols) {
      let v = r[c.key];
      if (c.def?.type === 'ref') v = await refTitle(c.def.ref, v);
      else if (c.def?.type === 'json') v = v == null ? '' : (Array.isArray(v) ? v.map(x => typeof x === 'object' ? (x.desc ?? x.text ?? x.name ?? JSON.stringify(x)) : x).join('; ') : JSON.stringify(v));
      else if (c.def?.type === 'enum') v = optionLabel(c.def, v);
      else if (c.def?.type === 'bool') v = v ? 'Yes' : 'No';
      o[c.key] = v ?? '';
    }
    out.push(o);
  }
  return { cols, rows: out };
}
const csvCell = v => {
  let s = v == null ? '' : String(v);
  if (/^[=@\t\r]/.test(s) || /^[+-](?![\d .()-]+$)/.test(s)) s = "'" + s; // block spreadsheet formula injection (phone numbers stay as-is)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// ---------- backups ----------
export async function runBackup(label = 'auto') {
  const dump = { created_at: nowISO(), label, tables: {} };
  for (const e of SYNC_ENTITIES) dump.tables[e] = (await db.execute(`SELECT * FROM ${e}`)).rows.map(r => ({ ...r }));
  dump.tables.users = (await db.execute('SELECT id, name, initials, role, pin_hash, equity_pct, prefs, deleted FROM users')).rows.map(r => ({ ...r }));
  dump.tables.settings = (await db.execute('SELECT * FROM settings')).rows.map(r => ({ ...r }));
  dump.tables.meta = (await db.execute('SELECT * FROM meta')).rows.map(r => ({ ...r }));
  dump.tables.documents = (await db.execute('SELECT id, title, category, member_id, file_name, mime, size, expires_on, uploaded_by, created_at, deleted FROM documents')).rows.map(r => ({ ...r }));
  dump.tables.activity = (await db.execute('SELECT * FROM activity ORDER BY id DESC LIMIT 5000')).rows.map(r => ({ ...r }));
  const json = JSON.stringify(dump, (_k, v) => typeof v === 'bigint' ? Number(v) : v);
  const gz = zlib.gzipSync(json);
  const id = newId();
  await db.execute({ sql: 'INSERT INTO backups (id, created_at, day, size, data) VALUES (?, ?, ?, ?, ?)', args: [id, dump.created_at, todayIST(), gz.length, gz.toString('base64')] });
  const old = (await db.execute('SELECT id FROM backups ORDER BY created_at DESC LIMIT -1 OFFSET 14')).rows;
  for (const o of old) await db.execute({ sql: 'DELETE FROM backups WHERE id = ?', args: [o.id] });
  return { id, size: gz.length };
}

// ---------- router ----------
export function apiRouter({ generateInvoices }) {
  const r = express.Router();

  r.get('/sync', requireUser, async (req, res) => {
    const since = Math.max(0, parseInt(req.query.since, 10) || 0);
    const out = await withLock(async () => {
      const seq = await getCounter('seq');
      const changes = {};
      for (const e of SYNC_ENTITIES) {
        const rows = (await db.execute({ sql: `SELECT * FROM ${e} WHERE seq > ?`, args: [since] })).rows;
        if (rows.length) changes[e] = rows.map(row => decode(e, row));
      }
      return { seq, changes };
    });
    res.json({ ...out, reset: await getCounter('reset'), full: since === 0, founders: await founders(), settings: publicSettings(await getSettings()), server_time: nowISO(), today: todayIST() });
  });

  r.post('/mutate', requireWriter, async (req, res) => {
    const ops = req.body?.ops;
    if (!Array.isArray(ops) || ops.length > 500) return res.status(400).json({ error: 'Send 1–500 operations' });
    const settings = await getSettings();
    const results = [];
    for (const op of ops) {
      if (!op || typeof op !== 'object') { results.push({ status: 'error', errors: { _: 'Bad operation' } }); continue; }
      try {
        const r1 = await withLock(() => applyOp(op, req.user, settings));
        results.push({ op_id: op.op_id, entity: op.entity, id: op.id, ...r1 });
      } catch (e) {
        console.error('mutate failed', e);
        results.push({ op_id: op.op_id, entity: op.entity, id: op.id, status: 'error', errors: { _: 'Server error' } });
      }
    }
    res.json({ results });
  });

  r.get('/activity', requireUser, async (req, res) => {
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const before = parseInt(req.query.before, 10) || 2 ** 53;
    const args = [before];
    let where = 'id < ?';
    if (req.query.entity_id && isValidId(String(req.query.entity_id))) { where += ' AND entity_id = ?'; args.push(String(req.query.entity_id)); }
    if (req.query.user_id && isValidId(String(req.query.user_id))) { where += ' AND user_id = ?'; args.push(String(req.query.user_id)); }
    const rows = (await db.execute({ sql: `SELECT * FROM activity WHERE ${where} ORDER BY id DESC LIMIT ${limit}`, args })).rows;
    res.json(rows.map(r => ({ ...r, id: Number(r.id) })));
  });

  r.put('/settings', requireWriter, async (req, res) => {
    const body = req.body || {};
    const errors = {};
    for (const [k, v] of Object.entries(body)) if (!(k in SETTING_RULES) || !SETTING_RULES[k](v)) errors[k] = `Invalid value for ${k}`;
    if (Object.keys(errors).length) return res.status(400).json({ error: 'Check the highlighted settings', errors });
    for (const [k, v] of Object.entries(body)) await setSetting(k, v);
    await logActivity(req.user.id, 'settings', null, 'update', `Updated settings (${Object.keys(body).join(', ')})`);
    res.json({ ok: true, settings: publicSettings(await getSettings()) });
  });

  // Users: founders and read-only front desk
  r.post('/users', requireWriter, async (req, res) => {
    const { name, role, pin } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || name.length > 60) return res.status(400).json({ error: 'Name is required' });
    if (!['founder', 'frontdesk'].includes(role)) return res.status(400).json({ error: 'Role must be founder or frontdesk' });
    if (!/^\d{6}$/.test(String(pin || ''))) return res.status(400).json({ error: 'PIN must be 6 digits' });
    const id = newId();
    const initials = name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    await db.execute({ sql: 'INSERT INTO users (id, name, initials, role, pin_hash, equity_pct, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)', args: [id, name.trim(), initials, role, hashPin(String(pin)), nowISO(), nowISO()] });
    await logActivity(req.user.id, 'users', id, 'create', `Added ${role === 'frontdesk' ? 'front-desk user' : 'founder'} ${name.trim()}`);
    res.json({ ok: true, id });
  });
  r.put('/users/:id', requireWriter, async (req, res) => {
    const { name, equity_pct } = req.body || {};
    const u = (await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [req.params.id] })).rows[0];
    if (!u) return res.status(404).json({ error: 'Not found' });
    if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 60)) return res.status(400).json({ error: 'Name is required' });
    if (equity_pct !== undefined && !(Number.isFinite(equity_pct) && equity_pct >= 0 && equity_pct <= 100)) return res.status(400).json({ error: 'Equity must be 0–100' });
    await db.execute({ sql: 'UPDATE users SET name = COALESCE(?, name), equity_pct = COALESCE(?, equity_pct), updated_at = ? WHERE id = ?', args: [name?.trim() ?? null, equity_pct ?? null, nowISO(), u.id] });
    await logActivity(req.user.id, 'users', u.id, 'update', `Updated ${u.name}${equity_pct !== undefined ? ` (equity ${u.equity_pct}% → ${equity_pct}%)` : ''}`);
    res.json({ ok: true });
  });
  r.delete('/users/:id', requireWriter, async (req, res) => {
    const u = (await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [req.params.id] })).rows[0];
    if (!u) return res.status(404).json({ error: 'Not found' });
    if (u.role === 'founder') return res.status(400).json({ error: 'Founder accounts cannot be removed here' });
    await db.execute({ sql: 'UPDATE users SET deleted = 1 WHERE id = ?', args: [u.id] });
    await db.execute({ sql: 'DELETE FROM sessions WHERE user_id = ?', args: [u.id] });
    await logActivity(req.user.id, 'users', u.id, 'delete', `Removed ${u.name}`);
    res.json({ ok: true });
  });

  r.post('/billing/generate', requireWriter, async (req, res) => {
    const created = await generateInvoices(req.user);
    res.json({ created });
  });

  // Exports
  r.get('/export/:entity.csv', requireUser, async (req, res) => {
    const entity = req.params.entity;
    if (!ENTITIES[entity]) return res.status(404).json({ error: 'Unknown table' });
    const { cols, rows } = await exportRows(entity);
    const lines = [cols.map(c => csvCell(c.label)).join(',')];
    for (const row of rows) lines.push(cols.map(c => csvCell(c.def?.type === 'date' || ['created_at', 'updated_at'].includes(c.key) ? fmtDate(String(row[c.key] || '').slice(0, 10)) : row[c.key])).join(','));
    await logActivity(req.user.id, 'export', null, 'export', `Exported ${entity} to CSV`);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${entity}-${todayIST()}.csv"`);
    res.send('﻿' + lines.join('\r\n'));
  });
  r.get('/export.xlsx', requireUser, async (req, res) => {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Cowork OS';
    const INR = '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"##,##0.00';
    for (const entity of SYNC_ENTITIES.filter(e => e !== 'reviews')) {
      const { cols, rows } = await exportRows(entity);
      const ws = wb.addWorksheet(ENTITIES[entity].label.replace(/[*?:\\/\[\]]/g, '-').slice(0, 31));
      ws.columns = cols.map(c => ({ header: c.label, key: c.key, width: Math.min(40, Math.max(12, c.label.length + 4)) }));
      for (const row of rows) {
        const o = { ...row };
        for (const c of cols) {
          if ((c.def?.type === 'date' || ['created_at', 'updated_at'].includes(c.key)) && o[c.key]) o[c.key] = new Date(String(o[c.key]).slice(0, 10) + 'T00:00:00Z');
        }
        ws.addRow(o);
      }
      cols.forEach((c, i) => {
        const col = ws.getColumn(i + 1);
        if (c.def?.type === 'money') col.numFmt = INR;
        if (c.def?.type === 'date' || ['created_at', 'updated_at'].includes(c.key)) col.numFmt = 'dd mmm yyyy';
      });
      ws.getRow(1).font = { bold: true };
      ws.views = [{ state: 'frozen', ySplit: 1 }];
    }
    await logActivity(req.user.id, 'export', null, 'export', 'Exported everything to Excel');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="cowork-os-${todayIST()}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  });

  // Backups
  r.get('/backups', requireUser, async (_req, res) => {
    const rows = (await db.execute('SELECT id, created_at, size FROM backups ORDER BY created_at DESC')).rows;
    res.json(rows.map(x => ({ ...x })));
  });
  r.post('/backups', requireWriter, async (req, res) => {
    const b = await runBackup('manual');
    await logActivity(req.user.id, 'backup', b.id, 'create', 'Ran a manual backup');
    res.json(b);
  });
  r.get('/backups/:id', requireUser, async (req, res) => {
    const row = (await db.execute({ sql: 'SELECT * FROM backups WHERE id = ?', args: [req.params.id] })).rows[0];
    if (!row) return res.status(404).json({ error: 'Not found' });
    await logActivity(req.user.id, 'backup', row.id, 'export', 'Downloaded a backup');
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="cowork-os-backup-${String(row.created_at).slice(0, 10)}.json.gz"`);
    res.send(Buffer.from(row.data, 'base64'));
  });

  // Clear sample data: wipes the business records so the founders can start fresh.
  // Founder logins, passkeys, preferences, checklists and backups stay. A backup is taken first.
  const SETUP_ENTITIES = ['plans', 'spaces', 'accounts'];
  r.post('/admin/clear-data', requireWriter, async (req, res) => {
    const s = await getSettings();
    if (!verifyPin(String(req.body?.vault_pin || ''), s.vault_pin_hash)) {
      await logActivity(req.user.id, 'admin', null, 'denied', `${req.user.name} entered a wrong vault PIN to clear data`);
      return res.status(401).json({ error: 'Wrong vault PIN' });
    }
    const keepSetup = req.body?.keep_setup === true;
    const out = await withLock(async () => {
      const backup = await runBackup('before-clear');
      const cleared = {};
      for (const e of SYNC_ENTITIES) {
        if (keepSetup && SETUP_ENTITIES.includes(e)) continue;
        const n = Number((await db.execute(`SELECT COUNT(*) AS n FROM ${e}`)).rows[0].n);
        await db.execute(`DELETE FROM ${e}`);
        if (n) cleared[e] = n;
      }
      await db.execute('DELETE FROM documents');
      await db.execute('DELETE FROM applied_ops');
      await db.execute('DELETE FROM activity');
      // Restart numbering (member codes, invoice and receipt numbers) at 0001; keep the sync counter moving forward.
      await db.execute("DELETE FROM meta WHERE key NOT IN ('seq', 'reset')");
      await nextCounter('seq');
      await nextCounter('reset'); // tells every device to re-download everything
      // Sample company details go too; the founders fill in their own in Settings.
      for (const [k, v] of Object.entries({ company_name: '', legal_name: '', address: '', gstin: '', phone: '', email: '', upi_id: '', bank_details: '', invoice_prefix: 'INV' })) await setSetting(k, v);
      if (!keepSetup) await setSetting('floor_names', {});
      return { backup: backup.id, cleared };
    });
    const total = Object.values(out.cleared).reduce((a, b) => a + b, 0);
    await logActivity(req.user.id, 'admin', null, 'delete', `${req.user.name} cleared the sample data (${total} records${keepSetup ? '; kept plans, spaces and accounts' : ''}). A backup was taken first.`);
    res.json({ ok: true, ...out });
  });

  // Import (e.g. from Zoho Books). The browser sends creates in chunks; each goes through the same
  // validation and rules as a normal save. Re-importing the same file skips what is already there.
  const IMPORT_ORDER = ['plans', 'accounts', 'members', 'invoices', 'payments', 'transactions'];
  r.post('/import', requireWriter, async (req, res) => {
    const { ops, first, last, source } = req.body || {};
    if (!Array.isArray(ops) || ops.length > 400) return res.status(400).json({ error: 'Send 1–400 records per request' });
    if (first) await withLock(() => runBackup('before-import'));
    const settings = await getSettings();
    // Cache whole tables for this chunk so rule checks don't re-read the database for every record.
    const lists = {};
    const rules = {
      get: async (e, id) => (e === 'founders' ? null : (lists[e]?.find(x => x.id === id) || getRow(e, id))),
      list: async e => (lists[e] ??= await listRows(e)),
    };
    const out = { created: {}, skipped: 0, errors: [] };
    const sorted = ops.filter(o => o && IMPORT_ORDER.includes(o.entity)).sort((a, b) => IMPORT_ORDER.indexOf(a.entity) - IMPORT_ORDER.indexOf(b.entity));
    for (const op of sorted) {
      try {
        const r1 = await withLock(() => applyOp({ entity: op.entity, id: op.id, op: 'upsert', base_version: null, data: op.data }, req.user, settings, { quiet: true, rules }));
        if (r1.status === 'ok') { out.created[op.entity] = (out.created[op.entity] || 0) + 1; lists[op.entity]?.push(r1.row); }
        else if (r1.status === 'conflict') out.skipped++;
        else if (out.errors.length < 50) out.errors.push({ entity: op.entity, label: String(op.label || '').slice(0, 80), error: Object.values(r1.errors || {}).join('; ') });
      } catch (e) {
        console.error('import failed', e);
        if (out.errors.length < 50) out.errors.push({ entity: op.entity, label: String(op.label || '').slice(0, 80), error: 'Server error' });
      }
    }
    if (last) {
      const t = req.body.totals || {};
      const parts = Object.entries(t.created || {}).map(([e, n]) => `${n} ${ENTITIES[e]?.label.toLowerCase() || e}${n === 1 ? '' : 's'}`);
      await logActivity(req.user.id, 'import', null, 'create', `${req.user.name} imported from ${String(source || 'a file').slice(0, 40)}: ${parts.join(', ') || 'nothing new'}${t.skipped ? ` (${t.skipped} already there)` : ''}`);
      if (req.body.auto_invoice_off) await setSetting('auto_invoice', false);
    }
    res.json(out);
  });

  // Documents vault (second PIN)
  const ALLOWED_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  const DOC_CATS = ['lease', 'licence', 'agreement', 'kyc', 'tax', 'insurance', 'other'];
  r.get('/vault/docs', requireUser, requireVault, async (_req, res) => {
    const rows = (await db.execute('SELECT id, title, category, member_id, file_name, mime, size, expires_on, uploaded_by, created_at FROM documents WHERE deleted = 0 ORDER BY created_at DESC')).rows;
    res.json(rows.map(x => ({ ...x })));
  });
  r.post('/vault/docs', requireWriter, requireVault, express.json({ limit: '14mb' }), async (req, res) => {
    const b = req.body || {};
    const errors = {};
    if (typeof b.title !== 'string' || !b.title.trim() || b.title.length > 160) errors.title = 'Title is required';
    if (!DOC_CATS.includes(b.category)) errors.category = 'Pick a category';
    if (b.member_id && !isValidId(b.member_id)) errors.member_id = 'Bad member';
    if (b.expires_on && !/^\d{4}-\d{2}-\d{2}$/.test(b.expires_on)) errors.expires_on = 'Bad date';
    if (!ALLOWED_MIME.includes(b.mime)) errors.file = 'Only PDF, images or Word files';
    if (typeof b.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(b.data)) errors.file = 'File is missing';
    const size = typeof b.data === 'string' ? Math.floor(b.data.length * 3 / 4) : 0;
    if (size > 10 * 1024 * 1024) errors.file = 'File is larger than 10 MB';
    if (Object.keys(errors).length) return res.status(400).json({ error: 'Check the form', errors });
    const id = newId();
    await db.execute({ sql: 'INSERT INTO documents (id, title, category, member_id, file_name, mime, size, data, expires_on, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', args: [id, b.title.trim(), b.category, b.member_id || null, String(b.file_name || 'file').slice(0, 120), b.mime, size, b.data, b.expires_on || null, req.user.id, nowISO()] });
    await logActivity(req.user.id, 'documents', id, 'create', `Uploaded document ${b.title.trim()}`);
    res.json({ ok: true, id });
  });
  r.get('/vault/docs/:id/file', requireUser, requireVault, async (req, res) => {
    const row = (await db.execute({ sql: 'SELECT * FROM documents WHERE id = ? AND deleted = 0', args: [req.params.id] })).rows[0];
    if (!row) return res.status(404).json({ error: 'Not found' });
    await logActivity(req.user.id, 'documents', row.id, 'view', `Opened document ${row.title}`);
    res.setHeader('Content-Type', row.mime);
    res.setHeader('Content-Disposition', `attachment; filename="${String(row.file_name).replace(/[^\w.-]/g, '_')}"`);
    res.send(Buffer.from(row.data, 'base64'));
  });
  r.delete('/vault/docs/:id', requireWriter, requireVault, async (req, res) => {
    const row = (await db.execute({ sql: 'SELECT title FROM documents WHERE id = ?', args: [req.params.id] })).rows[0];
    if (!row) return res.status(404).json({ error: 'Not found' });
    await db.execute({ sql: 'UPDATE documents SET deleted = 1 WHERE id = ?', args: [req.params.id] });
    await logActivity(req.user.id, 'documents', req.params.id, 'delete', `Deleted document ${row.title}`);
    res.json({ ok: true });
  });
  r.post('/vault/docs/:id/restore', requireWriter, requireVault, async (req, res) => {
    await db.execute({ sql: 'UPDATE documents SET deleted = 0 WHERE id = ?', args: [req.params.id] });
    await logActivity(req.user.id, 'documents', req.params.id, 'restore', 'Restored a document');
    res.json({ ok: true });
  });

  return r;
}
