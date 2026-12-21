# Architecture

TikKlok is a web app for time clocking and leave requests, used by three kinds
of people: **employees**, **employers** and **HR staff**. This document
describes how it is built and why. The look is in [BRANDING.md](BRANDING.md),
access control in [ROLES-PERMISSIONS.md](ROLES-PERMISSIONS.md), and hosting in
[DEPLOYMENT.md](DEPLOYMENT.md).

## Overview

```
 Phone / PC browser
        │  HTTPS (certificate on the Sophos XGS)
        ▼
 Sophos XGS ── WAF + web server (TLS termination, Let's Encrypt or own cert)
        │  HTTP, port 8080, only from the XGS IP (ufw)
        ▼
 Ubuntu VPS
   ├─ systemd: tikklok.service ── Node.js 24 (Fastify)
   │     ├─ /api/*        JSON API
   │     └─ /*            built React app (web/dist), SPA fallback
   ├─ PostgreSQL (localhost only)
   └─ systemd timer: daily pg_dump to /var/backups/tikklok
        │
        └─▶ login.microsoftonline.com (OpenID Connect, outbound only)
```

One process serves both the API and the web app, so there is no CORS, one
origin, and one port to publish on the Sophos.

## Stack

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere | One language; the permission catalog and API types are shared between server and web. |
| Server | Node.js 24 LTS, Fastify 5 | Fast, small, good plugin set (cookies, helmet, rate limit, static). |
| Database | PostgreSQL (Ubuntu package) | Reliable, transactional, good with time data (`timestamptz`). |
| ORM / migrations | Drizzle ORM + drizzle-kit | Typed queries close to SQL; migrations are plain SQL files in git. |
| Validation | Zod 4 | Every request body is parsed before use. |
| Sign-in | openid-client 6 (Entra ID), Argon2id (local) | Standard OIDC with PKCE; strong password hashing for the one local admin. |
| Web | React 19, Vite, React Router, TanStack Query | Mainstream, fast builds, simple data fetching and caching. |
| Styling | Plain CSS with tokens from BRANDING.md | No CSS framework to fight; light mode only. |
| Fonts / icons | Inter (self-hosted), Material Icons Outlined (self-hosted) | No requests to Google; works behind a strict CSP. |

## Repository layout

```
├─ install.sh                 One-line installer / updater (bootstrap)
├─ deploy/
│  ├─ tikklok.sh              Server management: install, update, backup, restore, ...
│  ├─ tikklok.service         systemd unit (hardened)
│  └─ tikklok-backup.{service,timer}
├─ shared/src/                Shared by server and web
│  ├─ permissions.ts          Permission catalog (single source of truth)
│  ├─ roles.ts                Built-in roles
│  └─ api-types.ts            Request/response shapes
├─ server/
│  ├─ src/
│  │  ├─ index.ts             Start: migrate, sync built-in roles, listen
│  │  ├─ app.ts               Fastify setup: security headers, CSRF, errors, static files
│  │  ├─ cli.ts               Maintenance commands (migrate, reset-password, seed-demo, ...)
│  │  ├─ config.ts            Bootstrap env (DB URL, encryption key, port)
│  │  ├─ db/schema.ts         Database schema (Drizzle)
│  │  ├─ auth/                Sessions, passwords, Entra ID, Graph, RBAC
│  │  ├─ lib/                 Settings, audit, crypto, errors, messages
│  │  ├─ security/            IP blocking: detector (memory), service (database), glob, IP helpers
│  │  ├─ time/                planning and time clock calculations (model.ts)
│  │  └─ routes/              setup, auth, admin, employees, equipment, security, planning, time (one file per area)
│  └─ drizzle/                Generated SQL migrations (committed)
├─ web/src/
│  ├─ App.tsx                 Routes and guards
│  ├─ components/             Layout (sidebar + phone bottom bar), UI primitives
│  ├─ pages/                  One file per screen
│  └─ lib/                    API client, auth hook, formatting
├─ scripts/check-pii.mjs      Fails CI on real e-mail addresses or secrets
└─ docs/                      This documentation
```

New features follow the same shape: a permission block in
`shared/src/permissions.ts`, tables in `server/src/db/schema.ts` plus a
generated migration, a route file in `server/src/routes/`, and pages in
`web/src/pages/`.

## Configuration: database first

Only what is needed to reach the database is in a file:

| Where | What |
|---|---|
| `/etc/tikklok/tikklok.env` (root:tikklok, 0640, written by the installer) | `DATABASE_URL`, `APP_ENCRYPTION_KEY`, `SETUP_TOKEN`, `PORT`, `TRUST_PROXY` |
| `settings` table, managed in the UI | Public URL, organization name, Entra tenant ID, client ID, client secret (encrypted), allowed domains, password sign-in on/off |

Secrets in the database are encrypted with AES-256-GCM using
`APP_ENCRYPTION_KEY`. A database dump alone therefore does not reveal the
Entra client secret. Keep a copy of the key outside the server.

## Authentication

### First run

1. The installer generates a random `SETUP_TOKEN` and prints it.
2. While the `users` table is empty, the web app shows the setup page.
   It asks for the setup token, organization name, public URL and the first
   admin (name, e-mail, password ≥ 12 characters).
3. The server creates the user with the built-in **Admin** role in a locked
   transaction (two simultaneous setups cannot both succeed). Setup then closes
   for good.

The token matters because the setup page is reachable through the WAF before
anyone has an account.

### Microsoft Entra ID (everyone after the first admin)

- The admin registers a single-tenant app in Entra ID (platform *Web*,
  redirect URI `<public URL>/api/auth/entra/callback`), creates a client
  secret, and enters tenant ID, client ID and secret under **Settings**.
  **Test connection** requests an app-only token to prove the three values.
- Flow: authorization code with PKCE, `state` and `nonce`. These travel in a
  short-lived (10 min) encrypted, HttpOnly cookie scoped to `/api/auth/entra`.
- The callback URL is rebuilt on the configured public URL, because behind the
  Sophos the request arrives as plain HTTP.
- After validating the ID token, the user is found by (tenant ID, object ID);
  otherwise an existing user with the same e-mail address and no Entra link is
  linked. Anyone else is refused (`not_registered`): **only imported people
  have access**. Users from another tenant or a domain outside the allowed list
  are refused as well.

### Importing employees (Microsoft Graph)

- The same app registration needs the Graph *application* permission
  `User.Read.All` with admin consent. TikKlok gets an app-only token with the
  client-credentials grant (`server/src/auth/graph.ts`) and lists enabled
  member accounts.
- On import the server reads each chosen person again from Graph (it never
  trusts names or addresses from the browser), creates the user linked to
  (tenant ID, object ID), creates the employee record prefilled from Entra and
  gives the chosen roles, under the same no-escalation rules as the Users page.
- Employee data lives in `employees`, `employee_counters` and
  `employee_documents`. National register number, identity card number and
  IBAN are encrypted with `lib/crypto.ts`; the audit log only records which
  of those fields changed. Documents are stored in PostgreSQL (so they are in
  the backups) and always served as `application/octet-stream` attachments.
- Once Microsoft sign-in works, the admin can turn off password sign-in. If
  Entra ever breaks: `sudo tikklok enable-local-login` on the server.

### Languages

- The UI exists in English (default) and Dutch. Each user picks a language on
  the profile page; it is stored in `users.ui_language` and returned by
  `/api/auth/me`. Before sign-in the web app uses the last language of this
  browser (`localStorage`).
- Web: message catalogs per page with `defineMessages({ en, nl })` and
  `useT()`; Dutch texts for the shared lists (permissions, roles, options,
  counters) in `web/src/i18n/catalog.ts`. Types require every Dutch key.
- Server: messages are keys in `server/src/lib/messages.ts`. The error handler
  answers in the user's language, else the `X-Tikklok-Language` header the
  web client sends, else English. Zod custom messages are keys too.
- Audit entries and data typed by users are stored as they are and never
  translated.

### Equipment

- `equipment_types` holds the kinds of equipment with their fields as JSON
  (`EquipmentField[]` in `shared/src/equipment.ts`): label, kind (`text`,
  `longtext`, `number`, `date`, `files`) and required. The server gives every
  field a stable id; renaming keeps the data, the kind of a saved field cannot
  change, and a removed field's values are hidden and dropped on the next save.
- `employee_equipment` holds an item per employee with `values` (field id →
  value, checked against the type on every save), hand-out and return dates
  and notes. Files of a `files` field are in `employee_equipment_files`
  (PostgreSQL, served as `application/octet-stream` attachments, like documents).
- A type with items cannot be deleted; it can be turned off so it is no longer
  handed out. Every change is audited with field labels, before → after.

### Counters and the payroll export

- Counters are a fixed list in `shared/src/employees.ts` (`COUNTER_TYPES`), not
  something users create. Each counter has the **payroll code** (salary code)
  that the social secretariat uses, because TikKlok will produce the monthly
  payroll export (roadmap 0.5) and the codes must match theirs exactly. Only
  add a counter once its code is confirmed.
- A counter can instead *count as work* (`countsAsWork`), like recuperation:
  it has no payroll code of its own, and time taken from it goes to the
  export as hours worked (`0000`). This follows the social secretariat's
  setup ("counts as performance").
- Every employee has every counter for each calendar year. HR or an admin
  (`employees.counters`) only sets the **start balance** at the beginning of
  the year; requested, approved and remaining follow from leave (see *Leave*).
  `employee_counters` stores one row per employee, counter and year; no row
  means a start balance of 0.
- Automatic counter increases (`employees.accruals`, *Planning → Counters*):
  a rule in `counter_accrual_rules` adds an amount to one counter on its
  release day (`day_of_month`, 1–28) of every month, for all employees, only
  some or all but some, optionally up to `year_total` per employee and
  calendar year (the last release of a year is cut off at that maximum). An
  hourly job (`server/src/leave/accruals.ts`, also run right after a rule
  changes) writes one `counter_accruals` row per employee, rule and month
  (unique, so it never adds twice) for every month from the rule's first
  month whose release day has come, for employees in service on that day. It
  catches up after downtime. Undoing a month deletes its rows and records the
  month in `skipped_months`, so the job does not add it again; restoring
  removes it from that list. A rule that has added something cannot be
  deleted, only turned off. The increases count in *remaining* and show as
  *added* on the employee's counters. What active rules will still release
  in a year (future release days, capped by the maximum) is `locked` on the
  counter: shown, but not part of *remaining*.
- **Payroll export** (`payroll.export`, page *Export*,
  `server/src/payroll/export.ts`): one month for the employees the user
  ticks, as the social secretariat's `RegisterTime` XML or as a PDF overview
  (pdfkit, standard fonts). It is refused (409 with a list of problems per
  employee) unless, for every ticked employee, every day of the month that
  needs approval (planned, worked, clocked or with leave) is approved and the
  internal number is filled in, and the office code and functional number are
  set under *Settings → Payroll export* (`settings.payrollExport`). Each
  export is audited (`payroll.exported`).
  - XML: `CreationDate`, `DateRange` (`From`, `To`) and `CostCenterType`;
    per employee a `ContractEntry` with a `ContractLogicalKey` (`OfficeCode`,
    `FunctionalNumber` from the settings; `InternalNumber`, `ContractNumber`
    from the employee's administrative data); per day a `DateEntry` with
    one or more `Calendar` lines: `SalaryCode` (inside `CombinedSalaryCode`),
    `PaymentCode` `0` and `NumberOfHours` (two decimals). CRLF line ends,
    like the files the social secretariat produces.
  - Per planned working day: the approved leave per counter payroll code and
    `0000` for the rest of the planned time (leave on a counter without a
    code, recuperation, stays in `0000`), so every day adds up to the planned
    hours. Overtime and short time only go to the recuperation counter; work
    outside the planning is not exported. A public holiday on a planned
    weekday is `0450` with that weekday's planned hours. Days without
    planning or holiday are left out.

### Sessions

- A random 256-bit token in the cookie `tikklok_sid` (HttpOnly, Secure,
  SameSite=Lax). Only its SHA-256 hash is stored in the `sessions` table.
- Idle timeout 7 days, absolute lifetime 30 days: an employee on a phone stays
  signed in, but not forever.
- Turning off a user deletes all their sessions at once.

### CSRF

Every state-changing `/api/*` request must carry the header
`X-Requested-With: tikklok`. Browsers cannot add a custom header to a
cross-site request without a CORS preflight, and the server enables no CORS.
Together with SameSite=Lax this blocks cross-site request forgery.

## Authorization

As described in [ROLES-PERMISSIONS.md](ROLES-PERMISSIONS.md):

- Each function is its own permission (`<area>.<action>`); a role is a set of
  checkboxes; users get roles directly or through groups.
- Built-in roles **Admin**, **Employer**, **HR**, **Employee** are defined in
  `shared/src/roles.ts` and rewritten to the database on every start. Copy one
  to customize it.
- Every route declares its permission (`requirePermission(...)`), and service
  code checks again (`assertPermission(...)`). The UI only hides what a user
  cannot use.
- Effective permissions come from the database (cached 5 s, cleared on any
  role change), never from the cookie.
- No escalation, admin-only changes to admins, and "at least one active admin"
  are enforced in `server/src/routes/admin.ts`, the last one inside the same
  transaction as the change.

The employee functions that every user has (own time clock, own leave) will be
permissions in the built-in Employee role, so an organization can still turn
them off per role.

### Scope (planned)

Employers and HR act on *other* people. Which people is a separate question
from what they may do: groups will define the scope (all employees, or a team
or location). See the roadmap.

## Responsive design

- **Employees** use phones and PCs equally. Below 768 px the sidebar becomes a
  drawer and a bottom bar holds the main actions (time clock, leave, menu),
  reachable with one thumb. Safe-area insets are respected for iPhones.
- **Employers and HR** work mainly on a PC (tables, role editor), but their
  own employee functions are the same pages and work the same on a phone.
- A web app manifest allows "Add to Home Screen". There is no service worker
  yet (no offline clocking); see the roadmap.

## Security measures

| Area | Measure |
|---|---|
| Transport | TLS on the Sophos XGS; app port reachable only from the XGS IP (ufw). |
| Proxy headers | `TRUST_PROXY` lists the XGS IP; only it may set `X-Forwarded-For`, so rate limits and the audit log see the real client IP. |
| Headers | Helmet: strict CSP (`default-src 'self'`, no inline scripts, `frame-ancestors 'none'`), HSTS, no-sniff, referrer policy. |
| Passwords | Argon2id (19 MiB, t=2), min. 12 characters, constant-time failure path. |
| Brute force | 10 attempts per minute per IP on login and setup (plus the Sophos WAF). |
| Scanners and abuse | IP blocking (below): scanner probes are blocked automatically for a while, other abuse becomes a proposal for an admin. |
| Input | Zod validation on every body, query and parameter. |
| Secrets | Encrypted at rest in the database; host secrets in a root-owned file; nothing in git. |
| Audit | Sign-ins, failed sign-ins, user, role and settings changes (before/after, secrets redacted). |
| Service | systemd hardening: own user, `ProtectSystem=strict`, no capabilities, private /tmp. |
| Repository | `check-pii` and gitleaks in CI; demo data only on `example.test`. |

### IP blocking

Stops vulnerability scanners and abusive clients without locking out real
users. Code in `server/src/security/`, screen *Administration → IP blocking*
(`security.view`, `security.manage`).

- **Detect in memory.** Per IP and per signal the server keeps timestamps
  in a rolling window (default 10 minutes). Signals: a scanner path
  (`/.env`, `*.php`, `/wp-*`, ... an admin-editable glob list), a 429 from the
  rate limit, a CSRF rejection, and a failed sign-in. Failed sign-ins come from
  one place: `lib/audit.ts` counts every `auth.login_failed` and
  `auth.login_refused`, so each sign-in flow (password, Entra ID) is covered by
  auditing its failures. At most 20 000 IPs are tracked. No database write per
  request.
- **Decide on a worker.** A crossed limit goes onto a bounded queue; one
  worker turns it into the open proposal of that IP (one per IP: a partial
  unique index), merging reasons and evidence (counts and up to 10 sample
  paths; never a typed user name).
- **Block on its own only in one case:** scanner paths from an IP that never
  signed in (`auth.login` or `setup.completed` in the audit log, a partial
  index). That block is temporary (default 24 hours); an admin confirms it or
  it lapses. Everything else is a proposal only: an office behind one NAT
  address can trip the other limits.
- **Enforce first.** The first `onRequest` hook, before every plugin, static
  file and authentication, answers a blocked IP with an empty `403`. Not
  logged and not audited per request; hits are counted in memory and written
  once a minute. Rules are an immutable map in memory, replaced at once on
  every change and reloaded every minute (which also drops expired
  auto-blocks). A failed reload keeps the rules in memory.
- **Never blockable**, also when a row is in the database: loopback, the
  unspecified address and the reverse proxy (`TRUST_PROXY`). An admin cannot
  block their own current IP (409 `own_ip`), and an IP from which someone
  signed in needs an extra confirmation (409 `known_logins`). In production
  without `TRUST_PROXY` the server cannot see the real client, so it never
  blocks on its own and the screen says so.
- **Admin decisions:** *Block* (permanent), *Allow* (no more proposals),
  *Dismiss* (closes the proposal and lifts a pending auto-block only), and
  adding or removing a rule by hand. Every decision, every auto-block and every
  settings change is audited (`security.*`) with the IP as target.
- **Settings** (`settings` key `ipBlocking`): on/off (off keeps existing
  blocks), window, the scanner path list, and the limits: 2 scanner requests,
  24 hours auto-block, 100 rejections for too many requests, 10 CSRF
  rejections, 10 failed sign-ins.
- **Locked out:** `sudo tikklok ip-unblock <ip>` or `sudo tikklok ip-unblock-all`
  on the server; the running app applies it within a minute.

### Planning and time clock

**Planning** (`planning.view`, `planning.manage`) holds two kinds of templates:

- *Work schedules*: per weekday up to four time blocks (`HH:MM`, Europe/Brussels).
  The gaps between blocks are the planned break. An employee is linked from a
  date (`employee_schedules`); linking a new schedule ends the current one the
  day before and replaces later ones.
- *Public holidays*: one template per year (`holiday_templates`), linked per
  employee and year. *Fetch Belgian public holidays* asks the public holiday
  service `date.nager.at` for the year; only the year and `BE` are sent. Bank
  holidays and the Sundays of Easter and Pentecost are left out; names are
  Dutch when the user's language is Dutch. HR checks the list and saves it.
  A public holiday on a day the employee does not work (weekend, or no planned
  blocks) adds one day to the *Paid public holiday* counter (`earned`).

**Time clock** (`time.clock`): the button is always visible for a user who is
an employee, in the sidebar on a PC and in the bottom bar on a phone. Punches
(`time_punches`) are raw and never change. Everything derived lives in
`time_days` per employee and date: corrected calculation start/end, a break,
a note and the approval. `server/src/time/model.ts` computes a day:

- Calculation start/end default to the first clock-in and the last clock-out.
- Break: a stored value (employee or HR), else the time between a clock-out
  and the next clock-in, else on a full day (two or more blocks) the planned
  break that the worked span covers. A half day gets no break deducted; when
  the employee clocks out more than 15 minutes after the planned length, the
  clock asks whether there was a break (`break_question`). The rest is overtime.
- Difference = worked − planned; future days and today until clock-out count 0.
- Points to check: clock-in or clock-out missing, no clock times on a planned
  day, worked on a day without planning.

**Automatic clock-out** (`server/src/time/autoClockOut.ts`, every minute): a
clock-in that is not followed by a clock-out gets an automatic clock-out
(`time_punches.auto`) at the configured time of day (setting `timeClock`,
default 22:00, managed under *Planning → Time clock* with `planning.manage`).
A clock-in after that time closes at 23:59 of the same day; a clock-in that is
followed by another clock-in (the server was down) closes before it. The
automatic punch only closes the clock: it is not used as calculation end, so
the day counts no hours and has the point to check `auto_out` until someone
fills in the real end time. The clock reminds the employee of such days of the
last 14 days. Each automatic clock-out is audited as `time.auto_clock_out`.

**Clock rules** (`clockRules` setting, Planning → Time clock, `planning.manage`;
`shared/src/clockRules.ts`, `server/src/routes/clockRules.ts`): an ordered list
the admin builds, nothing fixed in code. A rule has a kind (clock-in or
clock-out), a time window (both ends included), optional weekdays, an action
(fixed time, keep the clock time, round up / down / nearest to a step of 1–60
minutes) and a scope (everyone, only these employees, everyone except these).
`computeDay` applies the **first** active matching rule to the first clock-in
and the last clock-out; no match = the clock time. The *Time clock* line always
shows the real punch. A manual correction (`calc_start` / `calc_end`) wins; the
day dialog only stores a value that differs from the rule result, so the rules
keep applying otherwise. A rule result that would put the end at or before the
start is ignored for that day. **Approving** a day freezes the rule result
(`time_days.calc_frozen`, `frozen_start`, `frozen_end`); reopening clears it,
so changing a rule never moves an approved day. Days approved before the rules
existed were frozen on their clock times by migration 0009. Rule changes are
audited as `settings.clock_rules_changed` with before → after.

The servicedesk columns (login time, time registration start/end) are empty
placeholders until the servicedesk link exists.

**Hours** (`time.view`, `time.edit`, `time.approve`): an employee sees their own
month and may correct open days; HR edits anyone's. Approving is for HR and the
employer only and never for your own hours. *Approve month* approves every past
day without a point to check. An approved day is locked until it is reopened.
Every change, approval and reopen is audited with before → after.

### Leave

Code: `shared/src/leave.ts`, `server/src/leave/model.ts` (amounts, room on a
day, counter usage), `server/src/leave/mail.ts`, `server/src/routes/leave.ts`,
`web/src/pages/LeavePage.tsx`.

- **Requests** (`leave.request`, Employee role): an employee requests leave on
  a counter for a period (`from`–`to`, within one calendar year, at most 92
  days). *Whole days* take the planned minutes of every planned working day;
  weekends, public holidays and days without planning are skipped. *Half day*
  and *Hours* are for one date only. A half day (`half_part` `am`/`pm`) takes
  the planned blocks before or after the longest break of that day
  (`halfDayBlocks`; one block is split in the middle) and counts 0.5 day.
  Hours (`start_time`–`end_time`) take only the planned minutes inside that
  span (`overlapMinutes`), so a break in between does not count. Requests
  from before 0.7 have neither and keep their old minutes. Sickness, work accident and unauthorized
  absence cannot be requested (`REQUESTABLE_COUNTERS`); HR enters them on the
  day. Dates in the past and the future are allowed.
- **Room on a day**: approved leave + pending requests + the new request may not
  exceed the planned minutes of a date (`assertRoom`, under a per-employee
  advisory lock). Worked time and leave may share a day.
- **Below zero** is allowed: the form and the approver's list warn
  (`belowZero`), nothing blocks.
- **Deciding** (`leave.approve`, Employer and HR): any approver decides, never
  on their own request. Every status change is one guarded UPDATE on
  `status = 'pending'` inside a transaction. Approval recomputes the days from
  the planning as it is then and writes `leave_days` (one row per date).
- **Cancelling** approved leave is a request of its own (`kind = 'cancel'`,
  `cancels_id`, at most one pending per approved request); approving it
  deletes that request's `leave_days` and marks the original `cancelled`. A
  pending request can be withdrawn without approval.
- **Day correction** (`leave.edit`, Employer and HR, never on your own days):
  replaces the leave lines of one day in *Hours*; a line on the same counter
  keeps its link to the request.
- Days whose hours are **approved** take no leave changes (request, approval,
  cancellation or day correction): reopen the day first.
- **Timesheet**: approved leave counts next to the worked time in the
  difference, removes the point to check *No clock times*, and shows as a chip.
- **Recuperation from overtime**: the *earned* amount of the recuperation
  counter is the difference (worked + leave − planned) of every **approved**
  day of the year, to the minute, plus and minus, for every employee
  (`approvedDifferenceHours`). It is derived at read time, never stored, so
  approving or reopening a day moves the balance by itself. Recuperation taken
  as leave fills the day (difference 0) and is subtracted as *approved*, so
  nothing counts twice.
- **Counters**: *approved* = `leave_days` of the year (minutes / 60, or the
  `days` column for counters kept in days); *requested* = pending requests;
  *remaining* = start + earned − approved. The home page shows the counters
  that are not at 0.
- **E-mail** (`leaveMail` setting, `settings.manage`): a new request or
  cancellation is mailed to every active user with `leave.approve` (except the
  requester), or, when the admin chose *only the people I tick*
  (`recipients: "selected"`), to those of them in `recipientUserIds`; someone
  who loses `leave.approve` gets nothing. The decision to the employee, in each recipient's language, as
  plain text. Sent with Graph `sendMail` (application permission `Mail.Send`)
  from the mailbox the admin sets. Sending runs after the change is saved and
  never makes it fail; failures are logged and audited as `leave.mail_failed`.
  The Dutch counter names live in `COUNTER_LABELS_NL` (shared) because the
  server needs them for these mails.
- **Calendar** (`server/src/calendar/sync.ts`, Graph application permission
  `Calendars.ReadWrite`): `employees.calendar` links one calendar of the
  employee's mailbox (Entra object id, else e-mail) under *Employees → the
  employee → Calendar*; the dropdown only offers calendars TikKlok may write
  to. Every leave request (`take`) gets one event per working day, tracked in
  `calendar_events` (unique on `leave_request_id` + `leave_date`, with the
  times), at the planned time it covers (`leaveSpanOn` in leave/model.ts):
  a whole day from the first planned start to the last planned end, a half
  day its morning or afternoon blocks, hours the times asked for. Pending →
  "Reserved: leave requested" (tentative), approved → "Leave / counter" (out
  of office), refused, withdrawn or cancelled → deleted. Without times (no
  planning, or requests from before 0.7) the event is all day with a
  half-day or hours suffix; all-day events from 0.6 are replaced. Titles follow the employee's language. No categories, so Outlook
  shows the default color. Sync runs after the change is saved and never
  makes it fail; the last failure is kept as a message key in `error`, shown
  on the employee's Calendar section, and a job retries every 10 minutes
  (also missing events of requests still to come, for example right after a
  calendar is linked). An event deleted in Outlook is made again at the next
  change. Unlinking stops new events; existing ones stay. Day corrections by
  HR (`leave.day_changed`) are not written to the calendar.
- **Public holidays to calendars** (`employees.calendar.holidays`): the home
  page lists, per employee with a linked calendar, the public holidays from
  today to the end of next year that fall on a planned working day and are
  not in `calendar_events` yet; *Sync* adds an all-day event named after the
  holiday (out of office), after which it leaves the list.
- Audit: `leave.requested`, `leave.withdrawn`, `leave.cancel_requested`,
  `leave.approved`, `leave.refused`, `leave.day_changed`, `leave.mail_test`,
  `employee.calendar_changed`, `employee.calendar_holidays_synced`.

## Data and time

- All timestamps are `timestamptz` in UTC; the browser shows local time.
  Planning and time clock days use the organization's time zone
  (`ORG_TIME_ZONE`, Europe/Brussels).
- Migrations are forward-only and run on every start; `tikklok update` takes a
  database backup first.

## Install and update flow

```
curl … install.sh | sudo bash
   │  apt: git, PostgreSQL, ufw;  NodeSource: Node 24
   │  user tikklok, git clone → /opt/tikklok, /usr/local/bin/tikklok
   ├─ not installed → deploy/tikklok.sh install
   │     checkout newest vX.Y.Z tag → DB + role → /etc/tikklok/tikklok.env
   │     → npm ci + build → systemd units → health check → print setup token
   └─ installed     → deploy/tikklok.sh update
         backup DB → git fetch → checkout newest tag
         → run *the new version's* `apply`: npm ci + build → restart → health check
         → on failure: check out the previous version again and restart
```

Releases are git tags `vX.Y.Z`. Set `TIKKLOK_CHANNEL=main` to follow the main
branch instead (test servers).
