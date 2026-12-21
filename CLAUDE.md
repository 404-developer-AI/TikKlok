# CLAUDE.md

Guidance for Claude Code (and humans) working in this repository.

## What this is

TikKlok: time clock and leave requests for **employees**, **employers** and
**HR staff**. Self-hosted on an Ubuntu VPS behind a Sophos XGS (WAF, web
server, certificate). Sign-in with Microsoft Entra ID after a first local admin.

Read before changing things:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — stack, layout, auth, security
- [docs/ROLES-PERMISSIONS.md](docs/ROLES-PERMISSIONS.md) — access model (binding)
- [docs/BRANDING.md](docs/BRANDING.md) — look and tone (binding)
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — server, Sophos, install/update
- [docs/ROADMAP.md](docs/ROADMAP.md) — what is next

## Hard rules

1. **Public repository: no real data.** No real names, e-mail addresses,
   logins, tenant IDs, IP addresses, host names, customer names or secrets in
   code, docs, tests, commit messages or screenshots. Use fictitious people on
   `example.test` / `example.com`, IPs from `192.0.2.0/24`, and zero GUIDs.
   Run `npm run check:pii` before committing.
2. **Configuration lives in the database**, managed in the UI. Only bootstrap
   values (`DATABASE_URL`, `APP_ENCRYPTION_KEY`, `SETUP_TOKEN`, `PORT`,
   `TRUST_PROXY`) come from the environment. Secrets in the database are
   encrypted with `lib/crypto.ts`. Never log or audit secret values.
3. **Every function is its own permission.** New features add keys to
   `shared/src/permissions.ts` (`<area>.<action>`, with `requires`), add them
   to the right built-in roles in `shared/src/roles.ts`, and check them on the
   server with `requirePermission(...)` on the route **and**
   `assertPermission(...)` in the handler/service. Never rename a released key.
4. **Phone and PC.** Employee functions must work on a 360 px wide screen and
   get a `bottom: true` entry in `web/src/components/Layout.tsx`. Employer/HR
   screens are designed for PC but must not break on a phone.
5. **Branding.** Use the CSS tokens and classes in `web/src/styles.css`; no new
   colors, gradients, dark mode, emoji or exclamation marks. UI text in
   English and Dutch, calm and direct; errors say the cause and the next step.
6. **Every text in English and Dutch.** No visible string is hard-coded:
   pages use `defineMessages({ en, nl })` with `useT(...)` (see
   `web/src/i18n/`), shared lists get their Dutch text in
   `web/src/i18n/catalog.ts`, and server messages are keys in
   `server/src/lib/messages.ts` thrown with the `lib/errors.ts` helpers. A
   missing Dutch text is a type error. Dates and numbers go through
   `useFormat()`. Data that users type (names, equipment types) is not translated.
7. **Database changes** go through `server/src/db/schema.ts` and
   `npm run db:generate`; commit the generated SQL. Migrations are forward-only
   and must be safe on a database with data.
8. **Audit** every change to users, roles, settings and (later) approvals,
   time entries and leave, with before → after.
9. **Install/update must keep working** from a clean Ubuntu with the one-line
   command. Steps that a new version needs belong in `cmd_apply` of
   `deploy/tikklok.sh` (it runs from the new version). Keep scripts LF, bash,
   idempotent.

## Commands

```bash
npm run dev           # server :8080 + web :5173 (proxy /api)
npm run build         # web then server
npm run typecheck     # all packages
npm run db:generate   # migration from schema changes
npm run seed:demo     # fictitious demo users (password: demo-password-123)
npm run check:pii     # privacy guard, also in CI
```

Local development needs PostgreSQL and a `.env` (see `.env.example`).

## Code map

- `shared/src` — permission catalog, built-in roles, API types, counters and equipment types (imported as `@tikklok/shared`)
- `server/src/app.ts` — Fastify, CSP, CSRF header check, error handler, static web
- `server/src/auth/` — `session.ts`, `password.ts`, `entra.ts`, `graph.ts` (Microsoft Graph), `rbac.ts`
- `server/src/routes/` — `setup.ts`, `auth.ts`, `admin.ts`, `employees.ts`, `equipment.ts`, `security.ts`, `planning.ts`, `time.ts`; add one file per feature area
- `server/src/security/` — IP blocking: `detector.ts` (in memory, no database), `service.ts` (proposals, rules, minute job), `glob.ts`, `ip.ts`. A new sign-in flow audits its failures as `auth.login_failed` or `auth.login_refused`, so they count as failed sign-ins
- `server/src/time/model.ts` — planned blocks, holidays and the calculation of a time clock day (break rule, difference, points to check); `autoClockOut.ts` — the minute job that closes open clocks
- `server/src/lib/` — `settings.ts` (typed settings), `audit.ts`, `crypto.ts`, `errors.ts`, `messages.ts` (user-facing messages, English and Dutch)
- `server/src/cli.ts` — maintenance commands used by `tikklok` on the server
- `web/src/pages/` — one file per screen; `web/src/lib/api.ts` adds the CSRF and language headers
- `web/src/i18n/` — translations: `index.tsx` (`useT`, language), `common.ts`, `catalog.ts`, `layout.ts`

Conventions: Zod-parse every input; throw `HttpError` helpers from
`lib/errors.ts` with a message key from `lib/messages.ts`; timestamps are `timestamptz` (UTC).

## Versioning and changelog

- Semantic Versioning; the version is in the root `package.json`
  (keep `shared`, `server` and `web` `package.json` versions equal).
- Every user-visible change gets a line under **[Unreleased]** in
  `CHANGELOG.md` (Added / Changed / Fixed / Removed / Security).
- **Release**: move *Unreleased* to a new version with today's date, bump the
  versions, update the compare links at the bottom, then tag `vX.Y.Z`. Servers
  on the release channel install the newest tag.
- **CHANGELOG.md keeps only the three most recent versions.** When a release
  adds a fourth, move the oldest version section (and its link) to the top of
  `docs/CHANGELOG-ARCHIVE.md`.
- Update `docs/ROADMAP.md` status when a roadmap item is done.

## Git

- Branch from `main`; commit only when asked.
- Never commit `.env`, dumps, exports or logs (see `.gitignore`).
