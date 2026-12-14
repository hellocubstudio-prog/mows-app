import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate, db, dbUrlKind } from './db.js';
import { authRouter, loadUser } from './auth.js';
import { apiRouter } from './api.js';
import { generateInvoices, runJobs } from './jobs.js';
import { seed } from './seed.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://api.fontshare.com",
    "font-src 'self' https://fonts.gstatic.com https://cdn.fontshare.com", "img-src 'self' data: blob:", "connect-src 'self'",
    "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'",
  ].join('; '));
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  next();
});

// JSON bodies (the vault upload route parses its own, larger body)
const json = express.json({ limit: '1mb' });
app.use((req, res, next) => (req.method === 'POST' && req.path === '/api/vault/docs' ? next() : json(req, res, next)));

// CSRF guard: state-changing API calls must come from our own scripts (custom header + SameSite=Strict cookie).
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.headers['x-requested-with'] !== 'cowork-os') return res.status(403).json({ error: 'Blocked request' });
  next();
});

app.get('/healthz', async (_req, res) => { await db.execute('SELECT 1'); res.json({ ok: true }); });
app.use('/api', loadUser);
app.use('/api/auth', authRouter());
app.use('/api', apiRouter({ generateInvoices }));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

app.get('/vendor/webauthn.js', (_req, res) => res.sendFile(path.join(root, 'node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js')));
app.use(express.static(path.join(root, 'public'), {
  setHeaders(res, p) {
    if (p.endsWith('sw.js') || p.endsWith('.html') || p.endsWith('.webmanifest')) res.setHeader('Cache-Control', 'no-cache');
  },
}));
app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(root, 'public/index.html')));

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Upload is too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad JSON' });
  res.status(500).json({ error: 'Something went wrong on the server' });
});

const port = Number(process.env.PORT) || 3000;
await migrate();
const users = await db.execute('SELECT COUNT(*) AS n FROM users');
if (Number(users.rows[0].n) === 0 && process.env.SEED !== 'false') await seed();
app.listen(port, () => console.log(`Cowork OS on http://localhost:${port} (database: ${dbUrlKind})`));
runJobs();
setInterval(runJobs, 60 * 60 * 1000);
