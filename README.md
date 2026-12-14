# Cowork OS

Private operations tracker ("business OS") for a co-working space run by three founders:
members, desks, bookings, leads, billing, finance, tasks, facility, community, founder meetings,
goals with a Monday review, a PIN-locked documents vault, global search and alerts.

Node.js + Express API · SQLite on Turso (libSQL) · plain JavaScript front end · installable PWA that works offline.

## Run locally

```bash
npm install
npm start            # http://localhost:3000 — uses ./data/local.db
npm run reset        # wipe the local database and reload sample data
```

On first run with an empty database it loads sample data (20 members, 30 desks + 3 cabins,
3 meeting rooms, 15 leads, 3 months of invoices, payments and expenses). Sample sign-in:

| Founder | PIN |
|---|---|
| Aarav Mehta | 482913 |
| Riya Kapoor | 573024 |
| Kabir Sethi | 619135 |

Documents vault PIN: `864209`. **Change every PIN in Settings before real use**, or set
`SEED_FOUNDERS`, `SEED_PINS` and `SEED_VAULT_PIN` before the first start (or `SEED=false` to start empty —
you then need at least one founder; easiest is to seed, change names/PINs, and delete sample records).

## Deploy (Render + Turso)

1. Create a Turso database: `turso db create cowork-os` then `turso db show cowork-os --url` and `turso db tokens create cowork-os`.
2. Push this folder to a **private** GitHub repo.
3. In Render: New → Blueprint → pick the repo (uses `render.yaml`). Set `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`,
   `APP_ORIGIN` (your Render URL, needed for Face ID), and optionally the `SEED_*` values.
4. Open the URL on each phone → Share → *Add to Home Screen*. Sign in with your PIN, then turn on Face ID / fingerprint
   (offered after the first sign-in on a phone, or in Settings).

Render's free plan sleeps when idle; scheduled jobs (invoices, daily backup, Monday review) run hourly while awake and
catch up when it wakes. `render.yaml` uses the free plan; switch `plan: free` to `plan: starter` to keep it awake.

## How it works

- **Single schema** — `public/shared/schema.js` defines every field once; the server validates every write with it and
  the forms are built from it. Cross-record rules (double bookings, seat already held, credit deduction, invoice totals,
  over-payment) live in `public/shared/logic.js` and run on both sides.
- **Offline + sync** — all data is cached in IndexedDB; changes go to an outbox and sync when online. Every record has a
  version number; an edit is accepted only if it was based on the current version, so an older device can never overwrite
  newer data — it gets the newer record back and a notice. Retried requests are idempotent.
- **Audit** — every change is written to the activity log with who and when (Activity log page, and per member history).
- **Security** — 6-digit PINs hashed with scrypt, lockout after 5 wrong tries, HttpOnly SameSite=Strict session cookie,
  CSRF header check, strict CSP, WebAuthn passkeys for Face ID / fingerprint, second PIN + 10-minute token for the vault
  (vault files are never cached on devices). Front-desk logins are read-only (Settings → People).
- **Billing** — invoices are generated automatically at the start of each billing cycle (GST 18% shown as CGST + SGST),
  numbered per Indian financial year (e.g. `TCR/26-27/0001`). Status draft / sent / part-paid / overdue / paid is derived
  from payments. Receipts can be printed or sent by WhatsApp / email.
- **Backups & export** — a gzip JSON backup is stored daily (last 14 kept, downloadable in Settings); one-click CSV per table
  and a full Excel workbook with ₹ Indian number formats and DD MMM YYYY dates.
- Formats: ₹ with Indian grouping (1,00,000), dates DD MMM YYYY, Asia/Kolkata time zone.

## Layout

```
server/   index.js (app, security headers) · auth.js (PIN, sessions, WebAuthn, vault PIN) · api.js (sync, mutate, exports,
          backups, vault files, settings, users) · jobs.js (invoices, backup, weekly review) · seed.js · db.js
public/   index.html · sw.js · manifest · css/app.css · shared/ (schema + business logic) · js/ (store, ui, forms, alerts, views/)
```
