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
- ✅ Equipment per employee, with equipment types and fields defined by the organization
- ⏳ Employee self-service: an employee sees (and partly edits) their own data
- ⏳ Organization settings: time zone (default Europe/Brussels), working week, public holidays
- ⏳ Keep imported employees in sync with Entra ID (name, job title, disabled accounts); groups from Entra ID

## 0.3 — Time clock ⏳ (scope to discuss)

- ⏳ Clock in / clock out from phone or PC, with breaks
- ⏳ Today's status and history for the employee
- ⏳ Corrections requested by the employee, approved by employer or HR
- ⏳ Team overview for employers: who is in, who is out
- ❓ Location check (GPS, IP range, or none)
- ❓ Rounding and overtime rules
- ❓ Offline clocking (service worker queue)

## 0.4 — Leave ⏳ (scope to discuss)

- ✅ Counters with payroll codes and a yearly start balance
- ⏳ Leave types linked to the counters
- ⏳ Requests by employees, approval by employer or HR
- ⏳ Team calendar
- ❓ E-mail notifications (Microsoft Graph or SMTP)
- ❓ Sync approved leave to Outlook calendars

## 0.5 — Reporting ⏳

- ⏳ Monthly hours per employee
- ⏳ Payroll export in the social secretariat's `RegisterTime` XML format (salary codes per day and contract; see ARCHITECTURE.md)
- ⏳ Contract numbers for the payroll export in the employee's administrative data
- ❓ Recuperation (overtime taken as time off): no payroll code yet; decide how it is exported
- ⏳ Leave balances and usage

## Later / to decide ❓

- ❓ Dutch user interface (BRANDING.md asks for English UI text; decide per organization)
- ❓ Native app icon set (PNG) and push notifications
- ❓ Two-factor authentication for the local admin account
- ❓ Multi-organization hosting on one server
