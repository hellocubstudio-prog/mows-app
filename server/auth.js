import crypto from 'node:crypto';
import express from 'express';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { db, nowISO, newId, getSettings, setSetting, logActivity } from './db.js';

const SESSION_DAYS = 30;
const COOKIE = 'cos_session';
const PIN_RE = /^\d{6}$/;

export function hashPin(pin) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pin, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
export function verifyPin(pin, stored) {
  if (typeof pin !== 'string' || !stored) return false;
  const [, saltB64, hashB64] = stored.split('$');
  const hash = crypto.scryptSync(pin, Buffer.from(saltB64, 'base64'), 32, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(hashB64, 'base64');
  return expected.length === hash.length && crypto.timingSafeEqual(hash, expected);
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function setSessionCookie(req, res, token, maxAgeSec) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`);
}

async function createSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await db.execute({ sql: 'INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)', args: [sha(token), userId, nowISO(), expires, String(req.headers['user-agent'] || '').slice(0, 200)] });
  setSessionCookie(req, res, token, SESSION_DAYS * 86400);
}

export async function loadUser(req, _res, next) {
  try {
    const token = parseCookies(req)[COOKIE];
    if (token) {
      const r = await db.execute({ sql: `SELECT u.id, u.name, u.initials, u.role, u.equity_pct, u.prefs, s.expires_at, s.token_hash FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND u.deleted = 0`, args: [sha(token)] });
      const row = r.rows[0];
      if (row && row.expires_at > nowISO()) req.user = { id: row.id, name: row.name, initials: row.initials, role: row.role, equity_pct: row.equity_pct, prefs: row.prefs, sessionHash: row.token_hash };
    }
    next();
  } catch (e) { next(e); }
}
export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in' });
  next();
}
export function requireWriter(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in' });
  if (req.user.role !== 'founder') return res.status(403).json({ error: 'Read-only account' });
  next();
}

// ---- brute-force protection ----
const ipHits = new Map();
function ipLimited(req) {
  const ip = req.ip || 'x'; const now = Date.now();
  const list = (ipHits.get(ip) || []).filter(t => now - t < 15 * 60000);
  list.push(now); ipHits.set(ip, list);
  return list.length > 30;
}

// ---- WebAuthn ----
function rpFromReq(req) {
  const origin = process.env.APP_ORIGIN || `${req.headers['x-forwarded-proto'] || req.protocol}://${req.headers['x-forwarded-host'] || req.headers.host}`;
  return { origin, rpID: new URL(origin).hostname };
}
const challenges = new Map(); // key -> { challenge, exp, userId }
function putChallenge(key, challenge, userId) { challenges.set(key, { challenge, userId, exp: Date.now() + 5 * 60000 }); }
function takeChallenge(key) {
  const c = challenges.get(key); challenges.delete(key);
  return c && c.exp > Date.now() ? c : null;
}

// ---- vault tokens (second PIN) ----
const vaultTokens = new Map(); // token -> { sessionHash, exp }
export function requireVault(req, res, next) {
  const t = req.headers['x-vault-token'];
  const v = t && vaultTokens.get(t);
  if (!v || v.exp < Date.now() || v.sessionHash !== req.user?.sessionHash) return res.status(423).json({ error: 'Vault is locked' });
  next();
}

export function authRouter() {
  const r = express.Router();

  r.get('/users', async (_req, res) => {
    const rows = (await db.execute(`SELECT id, name, initials, role FROM users WHERE deleted = 0 ORDER BY role, name`)).rows;
    res.json(rows.map(x => ({ ...x })));
  });

  r.post('/login', async (req, res) => {
    if (ipLimited(req)) return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes.' });
    const { user_id, pin } = req.body || {};
    if (typeof user_id !== 'string' || !PIN_RE.test(String(pin || ''))) return res.status(400).json({ error: 'Enter your 6-digit PIN' });
    const u = (await db.execute({ sql: 'SELECT * FROM users WHERE id = ? AND deleted = 0', args: [user_id] })).rows[0];
    if (!u) return res.status(400).json({ error: 'Unknown user' });
    if (u.locked_until && u.locked_until > nowISO()) return res.status(429).json({ error: 'Too many wrong PINs. Try again in a few minutes.' });
    if (!verifyPin(String(pin), u.pin_hash)) {
      const failed = Number(u.failed || 0) + 1;
      const lock = failed >= 5 ? new Date(Date.now() + 5 * 60000).toISOString() : null;
      await db.execute({ sql: 'UPDATE users SET failed = ?, locked_until = ? WHERE id = ?', args: [lock ? 0 : failed, lock, u.id] });
      return res.status(401).json({ error: lock ? 'Locked for 5 minutes after 5 wrong PINs' : `Wrong PIN (${5 - failed} tries left)` });
    }
    await db.execute({ sql: 'UPDATE users SET failed = 0, locked_until = NULL WHERE id = ?', args: [u.id] });
    await createSession(req, res, u.id);
    await logActivity(u.id, 'auth', u.id, 'login', `${u.name} signed in with PIN`);
    res.json({ ok: true });
  });

  r.post('/logout', async (req, res) => {
    if (req.user) await db.execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [req.user.sessionHash] });
    setSessionCookie(req, res, '', 0);
    res.json({ ok: true });
  });

  r.get('/me', requireUser, async (req, res) => {
    const creds = (await db.execute({ sql: 'SELECT id, device_name, created_at FROM webauthn_credentials WHERE user_id = ?', args: [req.user.id] })).rows;
    let prefs = {}; try { prefs = JSON.parse(req.user.prefs || '{}'); } catch {}
    res.json({ id: req.user.id, name: req.user.name, initials: req.user.initials, role: req.user.role, prefs, passkeys: creds.map(c => ({ ...c })) });
  });

  r.put('/prefs', requireUser, async (req, res) => {
    const prefs = req.body;
    if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs) || JSON.stringify(prefs).length > 20000) return res.status(400).json({ error: 'Bad preferences' });
    await db.execute({ sql: 'UPDATE users SET prefs = ? WHERE id = ?', args: [JSON.stringify(prefs), req.user.id] });
    res.json({ ok: true });
  });

  r.post('/pin', requireUser, async (req, res) => {
    const { current, next: nextPin } = req.body || {};
    if (!PIN_RE.test(String(nextPin || ''))) return res.status(400).json({ error: 'New PIN must be 6 digits' });
    if (/^(\d)\1{5}$/.test(nextPin) || ['123456', '654321'].includes(nextPin)) return res.status(400).json({ error: 'Pick a less obvious PIN' });
    const u = (await db.execute({ sql: 'SELECT pin_hash FROM users WHERE id = ?', args: [req.user.id] })).rows[0];
    if (!verifyPin(String(current || ''), u.pin_hash)) return res.status(401).json({ error: 'Current PIN is wrong' });
    await db.execute({ sql: 'UPDATE users SET pin_hash = ? WHERE id = ?', args: [hashPin(nextPin), req.user.id] });
    await logActivity(req.user.id, 'auth', req.user.id, 'update', `${req.user.name} changed their PIN`);
    res.json({ ok: true });
  });

  // Face ID / fingerprint registration (requires signed-in user)
  r.post('/webauthn/register/options', requireUser, async (req, res) => {
    const { rpID } = rpFromReq(req);
    const existing = (await db.execute({ sql: 'SELECT id, transports FROM webauthn_credentials WHERE user_id = ?', args: [req.user.id] })).rows;
    const opts = await generateRegistrationOptions({
      rpName: 'Cowork OS', rpID, userName: req.user.name, userDisplayName: req.user.name,
      userID: new TextEncoder().encode(req.user.id), attestationType: 'none',
      excludeCredentials: existing.map(c => ({ id: c.id, transports: c.transports ? JSON.parse(c.transports) : undefined })),
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
    });
    putChallenge('reg:' + req.user.id, opts.challenge, req.user.id);
    res.json(opts);
  });
  r.post('/webauthn/register/verify', requireUser, async (req, res) => {
    const { origin, rpID } = rpFromReq(req);
    const c = takeChallenge('reg:' + req.user.id);
    if (!c) return res.status(400).json({ error: 'Setup timed out, try again' });
    try {
      const v = await verifyRegistrationResponse({ response: req.body.response, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
      if (!v.verified) return res.status(400).json({ error: 'Could not verify device' });
      const { credential } = v.registrationInfo;
      await db.execute({ sql: 'INSERT INTO webauthn_credentials (id, user_id, public_key, counter, transports, device_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', args: [credential.id, req.user.id, Buffer.from(credential.publicKey).toString('base64'), credential.counter, JSON.stringify(credential.transports || []), String(req.body.device_name || 'This device').slice(0, 60), nowISO()] });
      await logActivity(req.user.id, 'auth', req.user.id, 'create', `${req.user.name} added Face ID / fingerprint on ${req.body.device_name || 'a device'}`);
      res.json({ ok: true, credential_id: credential.id });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  r.delete('/webauthn/:id', requireUser, async (req, res) => {
    await db.execute({ sql: 'DELETE FROM webauthn_credentials WHERE id = ? AND user_id = ?', args: [req.params.id, req.user.id] });
    res.json({ ok: true });
  });
  r.post('/webauthn/login/options', async (req, res) => {
    if (ipLimited(req)) return res.status(429).json({ error: 'Too many attempts' });
    const { rpID } = rpFromReq(req);
    const userId = typeof req.body?.user_id === 'string' ? req.body.user_id : null;
    const creds = userId ? (await db.execute({ sql: 'SELECT id, transports FROM webauthn_credentials WHERE user_id = ?', args: [userId] })).rows : [];
    if (userId && !creds.length) return res.status(404).json({ error: 'Face ID is not set up for this user on any device' });
    const opts = await generateAuthenticationOptions({ rpID, userVerification: 'required', allowCredentials: creds.map(c => ({ id: c.id, transports: c.transports ? JSON.parse(c.transports) : undefined })) });
    const key = crypto.randomBytes(16).toString('hex');
    putChallenge('auth:' + key, opts.challenge, userId);
    res.json({ ...opts, key });
  });
  r.post('/webauthn/login/verify', async (req, res) => {
    const { origin, rpID } = rpFromReq(req);
    const c = takeChallenge('auth:' + String(req.body?.key || ''));
    if (!c) return res.status(400).json({ error: 'Sign-in timed out, try again' });
    const resp = req.body.response;
    const cred = (await db.execute({ sql: 'SELECT * FROM webauthn_credentials WHERE id = ?', args: [String(resp?.id || '')] })).rows[0];
    if (!cred) return res.status(401).json({ error: 'This device is not registered' });
    try {
      const v = await verifyAuthenticationResponse({
        response: resp, expectedChallenge: c.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
        credential: { id: cred.id, publicKey: new Uint8Array(Buffer.from(cred.public_key, 'base64')), counter: Number(cred.counter), transports: cred.transports ? JSON.parse(cred.transports) : undefined },
      });
      if (!v.verified) return res.status(401).json({ error: 'Not verified' });
      await db.execute({ sql: 'UPDATE webauthn_credentials SET counter = ? WHERE id = ?', args: [v.authenticationInfo.newCounter, cred.id] });
      await createSession(req, res, cred.user_id);
      await logActivity(cred.user_id, 'auth', cred.user_id, 'login', 'Signed in with Face ID / fingerprint');
      res.json({ ok: true });
    } catch (e) { res.status(401).json({ error: e.message }); }
  });

  // Documents vault: second PIN
  r.post('/vault/unlock', requireUser, async (req, res) => {
    if (ipLimited(req)) return res.status(429).json({ error: 'Too many attempts' });
    const s = await getSettings();
    if (!verifyPin(String(req.body?.pin || ''), s.vault_pin_hash)) {
      await logActivity(req.user.id, 'vault', null, 'denied', `${req.user.name} entered a wrong vault PIN`);
      return res.status(401).json({ error: 'Wrong vault PIN' });
    }
    const token = crypto.randomBytes(24).toString('base64url');
    vaultTokens.set(token, { sessionHash: req.user.sessionHash, exp: Date.now() + 10 * 60000 });
    await logActivity(req.user.id, 'vault', null, 'unlock', `${req.user.name} opened the documents vault`);
    res.json({ token, expires_in: 600 });
  });
  r.post('/vault/pin', requireWriter, async (req, res) => {
    const s = await getSettings();
    const { current, next: nextPin } = req.body || {};
    if (!verifyPin(String(current || ''), s.vault_pin_hash)) return res.status(401).json({ error: 'Current vault PIN is wrong' });
    if (!PIN_RE.test(String(nextPin || ''))) return res.status(400).json({ error: 'Vault PIN must be 6 digits' });
    await setSetting('vault_pin_hash', hashPin(nextPin));
    vaultTokens.clear();
    await logActivity(req.user.id, 'vault', null, 'update', `${req.user.name} changed the vault PIN`);
    res.json({ ok: true });
  });

  return r;
}

export { newId };
