# Roadmap

What is done, what comes next, and what is still to be decided. Versions follow
[Semantic Versioning](https://semver.org); until 1.0 a minor version may change
behavior. The functional scope of the time clock and leave requests is still
to be discussed: the items under 0.3 and 0.4 are placeholders until then.

Status: ✅ done · 🔨 in progress · ⏳ planned · ❓ to decide

## 0.1 — Foundation ✅

- ✅ Monorepo: shared permission catalog, Fastify server, React web app
- ✅ PostgreSQL schema with migrations
- ✅ First-run setup with setup token and local admin
- ✅ Microsoft Entra ID sign-in, configured in the UI, secrets encrypted in the database
- ✅ Roles and permissions (built-in Admin, Employer, HR, Employee; custom roles; role editor)
- ✅ Users: list, add, assign roles, turn off
- ✅ Audit log
- ✅ Responsive layout: sidebar on PC, bottom bar and drawer on phone
- ✅ One-line install and update, daily backups, rollback on failed update
- ✅ CI: typecheck, build, migration check, PII check, gitleaks

## 0.2 — Organization ⏳

- ⏳ Groups (UI): members and roles per group (tables exist)
- ⏳ Scope: an employer or HR user acts on all employees or on the members of their groups
- ⏳ Effective permissions on the user page, with where each comes from
- ✅ Employees: import from Entra ID (Microsoft Graph), personal and administrative data, encrypted sensitive fields, counters, documents
- ✅ English and Dutch user interface, chosen per user on the profile page
- ✅ Equipment per employee, with equipment types and fields defined by the organization
- ✅ IP blocking: scanners are blocked automatically for a while, other abuse is proposed to an admin
- ⏳ Employee self-service: an employee sees (and partly edits) their own data
- ⏳ Organization settings: time zone (default Europe/Brussels), working week, public holidays
- ⏳ Keep imported employees in sync with Entra ID (name, job title, disabled accounts); groups from Entra ID

## 0.3 — Time clock ⏳

- ✅ Planning: work schedule and public holiday templates, linked to several employees at once
- ✅ Belgian public holidays fetched per year; a holiday on a day off adds a day to the paid public holiday counter
- ✅ Clock in / clock out from phone or PC, always visible; break question on a long half day
- ✅ Hours per employee per month: time clock, calculation, break, difference and points to check
- ✅ Corrections by the employee, approval by employer or HR (per day or per month)
- ✅ Automatic clock-out at a set time (default 22:00); the day is marked until the end time is filled in
- ⏳ Servicedesk login and time registration columns (servicedesk link)
- ⏳ Team overview for employers: who is in, who is out
- ❓ Location check (GPS, IP range, or none)
- ❓ Rounding and overtime rules
- ❓ Offline clocking (service worker queue)

## 0.4 — Leave

- ✅ Counters with payroll codes and a yearly start balance
- ✅ Leave requests on the counters (whole days, half day, hours), approval by employer, HR or admin
- ✅ Cancelling approved leave as a request that needs approval
- ✅ Leave on a day in the hours correction (HR, employer), counted in the timesheet
- ✅ Counters on the home page (only those not at 0)
- ✅ E-mail notifications (Microsoft Graph, mailbox set in Settings)
- ⏳ Team calendar
- ✅ Sync leave requests and public holidays to Microsoft 365 calendars (calendar per employee)

## 0.5 — Reporting ⏳

- ⏳ Monthly hours per employee
- ✅ Payroll export in the social secretariat's `RegisterTime` XML format and as a PDF, only for fully approved months (see ARCHITECTURE.md)
- ✅ Contract numbers for the payroll export in the employee's administrative data
- ✅ Overtime adds to the recuperation counter, short time takes from it (approved days, to the minute)
- ⏳ Leave balances and usage

## Later / to decide ❓

- ❓ Native app icon set (PNG) and push notifications
- ❓ Two-factor authentication for the local admin account
- ❓ Multi-organization hosting on one server
