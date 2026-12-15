// Offline-first store: everything lives in memory + IndexedDB; changes go to an outbox and sync when online.
import { ENTITIES, SYNC_ENTITIES } from '../shared/schema.js';
import { validateLocal, toast } from './ui.js';

// ---------- tiny IndexedDB key-value wrapper ----------
const DB_NAME = 'cowork-os', STORE = 'kv';
let dbp;
function idb() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function kvGet(key) { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction(STORE).objectStore(STORE).get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
async function kvSet(key, val) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(val, key); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
async function kvClear() { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).clear(); t.oncomplete = res; t.onerror = () => rej(t.error); }); }

export function newId() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function api(path, { method = 'GET', body, headers = {}, raw = false } = {}) {
  const r = await fetch(path, {
    method, credentials: 'same-origin',
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), 'X-Requested-With': 'cowork-os', ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (raw) { if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || r.statusText), { status: r.status }); return r; }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `Request failed (${r.status})`), { status: r.status, data });
  return data;
}

class Store extends EventTarget {
  constructor() {
    super();
    this.data = Object.fromEntries(SYNC_ENTITIES.map(e => [e, new Map()]));
    this.cache = {};
    this.founders = []; this.settings = {}; this.me = null;
    this.seq = 0; this.reset = null; this.outbox = []; this.inflight = false;
    this.online = navigator.onLine; this.status = 'idle'; this.lastSync = null; this.serverToday = null;
    this.dirty = new Set();
    window.addEventListener('online', () => { this.online = true; this.sync(); this.emit('status'); });
    window.addEventListener('offline', () => { this.online = false; this.emit('status'); });
  }
  emit(type = 'change', detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  // ---------- persistence ----------
  async load() {
    const meta = await kvGet('meta').catch(() => null);
    if (meta) Object.assign(this, { seq: meta.seq || 0, reset: meta.reset ?? null, founders: meta.founders || [], settings: meta.settings || {}, me: meta.me || null, lastSync: meta.lastSync || null });
    for (const e of SYNC_ENTITIES) {
      const rows = await kvGet('t:' + e).catch(() => null);
      if (rows) this.data[e] = new Map(rows.map(r => [r.id, r]));
    }
    this.outbox = (await kvGet('outbox').catch(() => null)) || [];
    this.cache = {};
  }
  persistSoon() {
    clearTimeout(this._pt);
    this._pt = setTimeout(async () => {
      const dirty = [...this.dirty]; this.dirty.clear();
      for (const e of dirty) await kvSet('t:' + e, [...this.data[e].values()]);
      await kvSet('meta', { seq: this.seq, reset: this.reset, founders: this.founders, settings: this.settings, me: this.me, lastSync: this.lastSync });
    }, 250);
  }
  persistOutbox() { return kvSet('outbox', this.outbox); }
  async wipe() { await kvClear(); this.data = Object.fromEntries(SYNC_ENTITIES.map(e => [e, new Map()])); this.outbox = []; this.seq = 0; this.me = null; this.cache = {}; }

  // ---------- reads ----------
  all(entity) {
    if (entity === 'founders') return this.founders.filter(f => !f.deleted);
    return (this.cache[entity] ||= [...this.data[entity].values()].filter(r => !r.deleted)).slice(); // copy: callers may sort
  }
  get(entity, id) {
    if (!id) return null;
    if (entity === 'founders') return this.founders.find(f => f.id === id) || null;
    return this.data[entity]?.get(id) || null;
  }
  title(entity, id) {
    const r = this.get(entity, id); if (!r) return '';
    if (entity === 'founders') return r.name;
    if (entity === 'spaces') return r.name ? `${r.code} · ${r.name}` : r.code;
    if (entity === 'invoices') return r.number || 'Pending number';
    return String(r[ENTITIES[entity].title] ?? '');
  }
  options(entity) {
    const rows = this.all(entity);
    let list = rows.map(r => ({ id: r.id, label: this.title(entity, r.id) || '(untitled)' }));
    if (entity === 'founders') list = this.founders.filter(f => !f.deleted && f.role === 'founder').map(f => ({ id: f.id, label: f.name }));
    if (entity === 'members') list = rows.filter(m => m.status !== 'ended').map(m => ({ id: m.id, label: `${m.name}${m.company ? ' · ' + m.company : ''}` }));
    return list.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  }
  get ctx() { return { get: (e, id) => this.get(e, id), list: e => [...this.data[e].values()] }; }
  canWrite() { return this.me?.role === 'founder'; }
  snapshot() { return Object.fromEntries(SYNC_ENTITIES.map(e => [e, this.all(e)])); }

  setRow(entity, row) {
    if (row == null) return;
    this.data[entity].set(row.id, row);
    delete this.cache[entity]; this.dirty.add(entity);
  }
  dropRow(entity, id) { this.data[entity].delete(id); delete this.cache[entity]; this.dirty.add(entity); }

  // ---------- writes ----------
  async save(entity, input, existing = null) {
    if (!this.canWrite()) return { ok: false, errors: { _: 'This account is read-only' } };
    const current = existing ? this.get(entity, existing.id) || existing : null;
    const { errors, rec } = await validateLocal(entity, input, current, this.ctx);
    if (Object.keys(errors).length) return { ok: false, errors };
    const id = current?.id || newId();
    const now = new Date().toISOString();
    const row = { ...rec, id, version: current?.version || 0, created_at: current?.created_at || now, updated_at: now, created_by: current?.created_by || this.me.id, updated_by: this.me.id, deleted: false, _pending: true };
    this.queue({ entity, id, op: 'upsert', data: input, base_version: current ? current.version : null, prev: current });
    this.setRow(entity, row);
    this.changed();
    return { ok: true, record: row };
  }
  remove(entity, rec) {
    const cur = this.get(entity, rec.id) || rec;
    this.queue({ entity, id: rec.id, op: 'delete', base_version: cur.version, prev: cur });
    this.setRow(entity, { ...cur, deleted: true, _pending: true });
    this.changed();
  }
  restore(entity, rec) {
    const cur = this.get(entity, rec.id) || rec;
    this.queue({ entity, id: rec.id, op: 'restore', base_version: cur.version, prev: cur });
    this.setRow(entity, { ...cur, deleted: false, _pending: true });
    this.changed();
  }
  removeWithUndo(entity, rec, label) {
    this.remove(entity, rec);
    toast(`${label || ENTITIES[entity].label} deleted`, { undo: () => { this.restore(entity, rec); toast('Restored'); } });
  }
  changed() { this.persistSoon(); this.emit('change'); clearTimeout(this._ft); this._ft = setTimeout(() => this.flush(), 400); }

  // Coalesce with a queued (not in-flight) op for the same record.
  queue(op) {
    op.op_id = newId();
    const key = `${op.entity}:${op.id}`;
    const i = this.outbox.findIndex(o => !o._inflight && `${o.entity}:${o.id}` === key);
    if (i >= 0) {
      const prev = this.outbox[i];
      if (prev.op === 'upsert' && op.op === 'upsert') { prev.data = { ...prev.data, ...op.data }; this.persistOutbox(); return; }
      if (prev.op === 'upsert' && op.op === 'delete' && prev.base_version == null) { this.outbox.splice(i, 1); this.dropRow(op.entity, op.id); this.persistOutbox(); return; }
      if ((prev.op === 'delete' && op.op === 'restore') || (prev.op === 'restore' && op.op === 'delete')) {
        this.outbox.splice(i, 1);
        if (prev.prev) this.setRow(op.entity, prev.prev);
        this.persistOutbox(); return;
      }
      op.prev = prev.prev; op.base_version = prev.base_version; op._afterInflight = prev._afterInflight;
      this.outbox.splice(i, 1);
    } else if (this.outbox.some(o => o._inflight && `${o.entity}:${o.id}` === key)) {
      op._afterInflight = true; // base_version is fixed up when the in-flight op returns
    }
    this.outbox.push(op);
    this.persistOutbox();
  }

  async flush() {
    if (this.inflight || !this.outbox.length || !this.online || !this.me) return;
    this.inflight = true; this.setStatus('syncing');
    const batch = this.outbox.filter(o => !o._afterInflight).slice(0, 200);
    batch.forEach(o => { o._inflight = true; });
    try {
      const { results } = await api('/api/mutate', { method: 'POST', body: { ops: batch.map(({ entity, id, op, data, base_version, op_id }) => ({ entity, id, op, data, base_version, op_id })) } });
      for (const r of results) {
        const op = batch.find(o => o.op_id === r.op_id);
        if (!op) continue;
        this.outbox.splice(this.outbox.indexOf(op), 1);
        const key = `${op.entity}:${op.id}`;
        const later = this.outbox.filter(o => `${o.entity}:${o.id}` === key);
        if (r.status === 'ok') {
          if (r.row) {
            if (later.length) {
              later.forEach(o => { o.base_version = r.row.version; delete o._afterInflight; });
              const local = this.get(op.entity, op.id) || {};
              this.setRow(op.entity, { ...r.row, ...this.pickFields(op.entity, local), deleted: local.deleted, version: r.row.version, _pending: true });
            } else this.setRow(op.entity, r.row);
          }
        } else {
          later.forEach(o => this.outbox.splice(this.outbox.indexOf(o), 1));
          if (r.status === 'conflict') {
            this.setRow(op.entity, r.row);
            toast(`Someone changed this ${ENTITIES[op.entity]?.label.toLowerCase() || 'record'} on another device first — the newer version was kept.`, { error: true, ms: 8000 });
          } else {
            if (op.prev) this.setRow(op.entity, op.prev); else this.dropRow(op.entity, op.id);
            toast(`Not saved: ${Object.values(r.errors || {}).join(' ') || 'server rejected the change'}`, { error: true, ms: 8000 });
          }
        }
      }
      await this.persistOutbox();
      this.persistSoon(); this.emit('change');
      this.inflight = false;
      if (this.outbox.length) return this.flush();
      this.setStatus('idle');
    } catch (e) {
      batch.forEach(o => { delete o._inflight; });
      this.inflight = false;
      if (e.status === 401) { this.emit('auth'); return; }
      if (e.status === 403) { toast(e.message, { error: true }); this.outbox = this.outbox.filter(o => !batch.includes(o)); this.persistOutbox(); await this.pull(true); }
      this.setStatus(this.online ? 'error' : 'offline');
    }
  }
  pickFields(entity, row) { const o = {}; for (const k of Object.keys(ENTITIES[entity].fields)) if (k in row) o[k] = row[k]; return o; }

  async pull(full = false) {
    if (!this.online) { this.setStatus('offline'); return; }
    const res = await api(`/api/sync?since=${full ? 0 : this.seq}`);
    // The data was cleared on the server since this device last synced: re-download everything.
    if (!res.full && this.reset != null && res.reset !== this.reset) return this.pull(true);
    this.reset = res.reset;
    const pendingKeys = new Set(this.outbox.map(o => `${o.entity}:${o.id}`));
    if (res.full) {
      for (const e of SYNC_ENTITIES) for (const [id, row] of this.data[e]) if (!pendingKeys.has(`${e}:${id}`) && !(res.changes[e] || []).some(r => r.id === id)) this.dropRow(e, id);
    }
    for (const [e, rows] of Object.entries(res.changes)) {
      if (!this.data[e]) continue;
      for (const row of rows) {
        const key = `${e}:${row.id}`;
        if (pendingKeys.has(key)) {
          // keep local pending edits, but remember the newest server version for the conflict check
          continue;
        }
        const local = this.get(e, row.id);
        if (local && !local._pending && local.version > row.version) continue; // never move backwards
        this.setRow(e, row);
      }
      this.dirty.add(e);
    }
    this.seq = res.seq; this.founders = res.founders; this.settings = res.settings; this.serverToday = res.today;
    this.lastSync = new Date().toISOString();
    this.persistSoon(); this.emit('change');
  }

  async sync({ full = false } = {}) {
    if (!this.me || this._syncing) return;
    this._syncing = true;
    try {
      await this.flush();
      if (!this.online) { this.setStatus('offline'); return; }
      this.setStatus('syncing');
      await this.pull(full);
      this.setStatus(this.outbox.length ? 'pending' : 'idle');
    } catch (e) {
      if (e.status === 401) this.emit('auth');
      else this.setStatus(navigator.onLine ? 'error' : 'offline');
    } finally { this._syncing = false; }
  }
  setStatus(s) { this.status = s; this.emit('status'); }
}

export const store = new Store();
