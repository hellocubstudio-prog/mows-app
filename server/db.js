import { createClient } from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ENTITIES } from '../public/shared/schema.js';

const url = process.env.TURSO_DATABASE_URL || `file:${path.resolve(process.env.DATA_DIR || 'data', 'local.db')}`;
if (url.startsWith('file:')) fs.mkdirSync(path.dirname(url.slice(5)), { recursive: true });
export const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
export const dbUrlKind = url.startsWith('file:') ? 'local file' : 'Turso';

const SQL_TYPE = { int: 'INTEGER', bool: 'INTEGER', number: 'REAL', money: 'REAL' };
const BASE_COLS = {
  id: 'TEXT PRIMARY KEY', version: 'INTEGER NOT NULL DEFAULT 1', seq: 'INTEGER NOT NULL DEFAULT 0',
  created_at: 'TEXT', updated_at: 'TEXT', created_by: 'TEXT', updated_by: 'TEXT', deleted: 'INTEGER NOT NULL DEFAULT 0',
};

export const newId = () => crypto.randomBytes(12).toString('base64url');
export const nowISO = () => new Date().toISOString();

async function ensureTable(name, cols) {
  await db.execute(`CREATE TABLE IF NOT EXISTS ${name} (${Object.entries(cols).map(([c, t]) => `${c} ${t}`).join(', ')})`);
  const existing = new Set((await db.execute(`PRAGMA table_info(${name})`)).rows.map(r => r.name));
  for (const [c, t] of Object.entries(cols)) {
    if (!existing.has(c)) await db.execute(`ALTER TABLE ${name} ADD COLUMN ${c} ${t.replace('PRIMARY KEY', '').replace('NOT NULL', '')}`);
  }
}

export async function migrate() {
  for (const [name, spec] of Object.entries(ENTITIES)) {
    const cols = { ...BASE_COLS };
    for (const [f, def] of Object.entries(spec.fields)) cols[f] = SQL_TYPE[def.type] || 'TEXT';
    await ensureTable(name, cols);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_${name}_seq ON ${name}(seq)`);
  }
  await ensureTable('users', {
    id: 'TEXT PRIMARY KEY', name: 'TEXT NOT NULL', initials: 'TEXT', role: "TEXT NOT NULL DEFAULT 'founder'",
    pin_hash: 'TEXT NOT NULL', equity_pct: 'REAL DEFAULT 0', prefs: "TEXT DEFAULT '{}'", failed: 'INTEGER DEFAULT 0',
    locked_until: 'TEXT', version: 'INTEGER NOT NULL DEFAULT 1', seq: 'INTEGER NOT NULL DEFAULT 0',
    created_at: 'TEXT', updated_at: 'TEXT', deleted: 'INTEGER NOT NULL DEFAULT 0',
  });
  await ensureTable('sessions', { token_hash: 'TEXT PRIMARY KEY', user_id: 'TEXT NOT NULL', created_at: 'TEXT', expires_at: 'TEXT', user_agent: 'TEXT' });
  await ensureTable('webauthn_credentials', {
    id: 'TEXT PRIMARY KEY', user_id: 'TEXT NOT NULL', public_key: 'TEXT NOT NULL', counter: 'INTEGER DEFAULT 0',
    transports: 'TEXT', device_name: 'TEXT', created_at: 'TEXT',
  });
  await ensureTable('activity', {
    id: 'INTEGER PRIMARY KEY AUTOINCREMENT', at: 'TEXT NOT NULL', user_id: 'TEXT', entity: 'TEXT', entity_id: 'TEXT',
    action: 'TEXT', summary: 'TEXT',
  });
  await db.execute('CREATE INDEX IF NOT EXISTS idx_activity_entity ON activity(entity_id)');
  await ensureTable('settings', { key: 'TEXT PRIMARY KEY', value: 'TEXT' });
  await ensureTable('meta', { key: 'TEXT PRIMARY KEY', value: 'INTEGER NOT NULL DEFAULT 0' });
  await ensureTable('documents', {
    id: 'TEXT PRIMARY KEY', title: 'TEXT NOT NULL', category: 'TEXT', member_id: 'TEXT', file_name: 'TEXT', mime: 'TEXT',
    size: 'INTEGER', data: 'TEXT', expires_on: 'TEXT', uploaded_by: 'TEXT', created_at: 'TEXT', deleted: 'INTEGER NOT NULL DEFAULT 0',
  });
  await ensureTable('applied_ops', { op_id: 'TEXT PRIMARY KEY', at: 'TEXT' });
  await ensureTable('backups', { id: 'TEXT PRIMARY KEY', created_at: 'TEXT', day: 'TEXT', size: 'INTEGER', data: 'TEXT' });
}

// Monotonic counter for sync ordering (independent of device clocks).
export async function nextCounter(key) {
  const r = await db.execute({ sql: `INSERT INTO meta(key, value) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET value = value + 1 RETURNING value`, args: [key] });
  return Number(r.rows[0].value);
}
export async function getCounter(key) {
  const r = await db.execute({ sql: 'SELECT value FROM meta WHERE key = ?', args: [key] });
  return r.rows.length ? Number(r.rows[0].value) : 0;
}

// Convert a DB row to plain JSON according to the schema.
export function decode(entity, row) {
  if (!row) return null;
  const out = {};
  const fields = ENTITIES[entity]?.fields || {};
  for (const [k, v] of Object.entries(row)) {
    const def = fields[k];
    if (k === 'deleted') out[k] = !!v;
    else if (def?.type === 'bool') out[k] = v == null ? null : !!v;
    else if (def?.type === 'json') { try { out[k] = v == null ? null : JSON.parse(v); } catch { out[k] = null; } }
    else if (typeof v === 'bigint') out[k] = Number(v);
    else out[k] = v;
  }
  return out;
}
export function encodeValue(def, v) {
  if (v === undefined) return null;
  if (def?.type === 'json') return v == null ? null : JSON.stringify(v);
  if (def?.type === 'bool') return v == null ? null : (v ? 1 : 0);
  return v;
}

export async function getRow(entity, id) {
  const r = await db.execute({ sql: `SELECT * FROM ${entity} WHERE id = ?`, args: [id] });
  return decode(entity, r.rows[0]);
}
export async function listRows(entity, { includeDeleted = false } = {}) {
  const r = await db.execute(`SELECT * FROM ${entity}${includeDeleted ? '' : ' WHERE deleted = 0'}`);
  return r.rows.map(row => decode(entity, row));
}

export async function writeRow(entity, rec, { isNew }) {
  const fields = ENTITIES[entity].fields;
  const cols = ['id', 'version', 'seq', 'created_at', 'updated_at', 'created_by', 'updated_by', 'deleted', ...Object.keys(fields)];
  const vals = cols.map(c => c === 'deleted' ? (rec.deleted ? 1 : 0) : encodeValue(fields[c], rec[c]));
  if (isNew) {
    await db.execute({ sql: `INSERT INTO ${entity} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, args: vals });
  } else {
    const set = cols.filter(c => c !== 'id');
    await db.execute({
      sql: `UPDATE ${entity} SET ${set.map(c => `${c} = ?`).join(', ')} WHERE id = ?`,
      args: [...set.map(c => vals[cols.indexOf(c)]), rec.id],
    });
  }
}

export async function getSettings() {
  const r = await db.execute('SELECT key, value FROM settings');
  const out = {};
  for (const row of r.rows) { try { out[row.key] = JSON.parse(row.value); } catch { out[row.key] = row.value; } }
  return out;
}
export async function setSetting(key, value) {
  await db.execute({ sql: 'INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', args: [key, JSON.stringify(value)] });
}

export async function logActivity(user_id, entity, entity_id, action, summary) {
  await db.execute({
    sql: 'INSERT INTO activity (at, user_id, entity, entity_id, action, summary) VALUES (?, ?, ?, ?, ?, ?)',
    args: [nowISO(), user_id, entity, entity_id, action, String(summary || '').slice(0, 500)],
  });
}

// Simple in-process mutex: all writes go through one queue so version checks are atomic.
let chain = Promise.resolve();
export function withLock(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}
