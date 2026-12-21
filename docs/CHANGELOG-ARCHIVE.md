# Changelog archive

Versions older than the three most recent ones, moved here from
[CHANGELOG.md](../CHANGELOG.md). Newest first, same format.

## [0.5.2] - 2026-12-21

### Changed

- A locked counter balance now says when the next part is released and how much, on the employee's counters and on their Leave page (for example "96.00 h locked; next 8.00 h on 15/01/2027").

## [0.5.1] - 2026-12-21

### Added

- *Planning → Counters*: an automatic counter increase now has a **release day** (1 to 28, for example the 15th) and an optional **maximum per year** (for example 12 ADV days of 8 hours = 96 hours). What is still to be released this year shows as *locked* on the employee's counters and on their Leave page; it does not count in the balance until it is released. Existing rules keep releasing on the 1st without a maximum.

## [0.5.0] - 2026-12-21

### Added

- *Planning → Counters*: automatic counter increases. A rule adds an amount to a counter at the start of every month (for example one ADV day of 8 hours on Paid compensatory rest), for every employee, only the ones you tick or everyone except them. Turn a rule on or off, follow what it added per month, and undo or restore a month. The employee's counters show the increases per month. New permission `employees.accruals` (HR role).
- *Leave* shows your counters of this year and of next year, so leave for next year can be planned against next year's balance (for example public holidays of next year that fall on a weekend). The home page shows next year once something is on it.
- *Settings → Leave e-mails*: choose who gets new leave requests and cancellations, everyone who may approve leave (as before) or only the people you tick.

### Fixed

- The leave request form showed the balances of this year for a request in another year; the balance next to each counter now follows the year of the start date.

## [0.4.0] - 2026-12-21

### Added

- **Automatic clock-out**: a clock that is still open at 22:00 closes automatically. The day is marked *Not clocked out* in Hours (highlighted row, *auto* next to the clock time) and counts no hours until the employee or HR fills in the real end time; *Approve month* skips it. The clock reminds the employee of days that are still open. Turn it off or change the time under *Planning → Time clock*.
- **Leave** tab: employees request leave on a counter for a period (whole days, or a half day or hours on one date). Weekends, public holidays and days off do not count. The form shows what it takes and the remaining balance, and warns when a counter would go below zero. A pending request can be withdrawn; cancelling approved leave is a request that the employer or HR approves. New permissions *Request leave* (Employee role), *View leave*, *Approve leave* and *Change leave on a day* (Employer and HR).
- The employer, HR or an admin approves or refuses requests under *Leave → To decide*, with an optional note; the menu shows how many are waiting. Nobody decides on their own leave.
- Approved leave shows in *Hours* and counts in the difference; HR and the employer can add, change or remove leave on a day of another employee (for example sickness) in the day correction.
- The home page shows your counters that are not at 0 and your requests waiting for a decision. The employee's counters show requested and approved leave.
- **Recuperation from overtime**: the difference of every approved day in *Hours* (overtime adds, short time takes away, to the minute) goes to the *Recuperation* counter, in the *Added* column. Reopening a day takes it out again.
- **Clock rules** under *Planning → Time clock*: turn a clock time into the calculation start or end, for example clocked in from 08:15 to 08:30 → 08:30, or round a late clock-in up to the next quarter. Each rule sets clock-in or clock-out, a time window, the days, a fixed time / keep the clock time / round up, down or to the nearest step, and applies to everyone, only some employees or everyone except some. The first matching rule counts; a *Try it* box shows the result for an employee and time. The time clock line in *Hours* keeps the real clock time, a manual correction always wins, and approved days keep the times they were approved with.
- **Leave e-mails**: new requests and cancellations go to the approvers, decisions to the employee, sent with Microsoft Graph from a mailbox you choose under *Settings → Leave e-mails* (needs the application permission `Mail.Send`), with a test button.

- The employee's counters show which public holidays on a day off were added to *Paid public holiday*, and say so when no holiday template is linked for the year. The *Added* column now also shows on a phone.

### Fixed

- Leave on a day that was also worked, or more leave than planned, no longer counts as overtime (and so no longer adds to recuperation): leave only fills the planned time that was not worked.
- Asking to cancel approved leave at the same moment as an approver decides can no longer create a cancellation for leave that is already cancelled.
- Clocking out by hand at the moment of the automatic clock-out can no longer close the clock twice, and the automatic clock-out leaves approved days alone.
- Counters and leave open on the right year around midnight on New Year's Eve (Belgian time).
- *Approve month* also approved today while the employee was still clocked in. Today can be approved once the employee has clocked out.

## [0.3.0] - 2026-12-21

### Added

- **Planning** tab with work schedule templates (time blocks per weekday, the gaps are the break) and public holiday templates per year. *Fetch Belgian public holidays* fills a template with the legal public holidays of a year; check and save. Templates are linked to several employees at once; a new work schedule starts from a chosen date. New permissions *View planning* and *Manage planning*.
- **Time clock**: employees clock in and out from the sidebar or the phone's bottom bar. On a half day that runs more than 15 minutes over the plan, clocking out asks whether there was a break. New permission *Use the time clock* (in the Employee role).
- **Hours** tab: a month overview of all employees and, per employee, every day with planning, time clock, calculation start and end, break, worked time, difference and points to check. Employees correct the calculation of their own open days; HR or the employer approves per day or per month and can reopen a day. Servicedesk columns are placeholders for a later version. New permissions *View hours*, *Correct hours* and *Approve hours*.
- The *Paid public holiday* counter adds a day for every public holiday on a day the employee does not work (column *Added*).

## [0.2.4] - 2026-12-21

### Added

- **IP blocking** under *Administration → IP blocking*. TikKlok notices vulnerability scanners and abuse per IP address. Scanner probes from an address that never signed in are blocked automatically for 24 hours; too many rejected requests, missing security headers or failed sign-ins become a proposal that an admin blocks, allows or dismisses. Admins can also block or allow an address by hand and change the limits. The menu shows how many addresses wait for a decision. New permissions *View IP blocking* and *Manage IP blocking* (only the Admin role has them).
- `sudo tikklok ip-unblock <ip>` and `sudo tikklok ip-unblock-all` on the server, for when an admin is locked out.
- Counter *Recuperation* (hours). It has no payroll code of its own: time taken counts as hours worked in the payroll export (0000), as set up at the social secretariat. The *Counters* page shows it as *Counts as work*.

### Changed

- Refused sign-ins (turned-off account, Microsoft sign-in cancelled or failed, wrong tenant or e-mail domain) are now written to the audit log as `auth.login_refused` with the reason.

## [0.2.3] - 2026-12-21

### Added

- **Dutch** user interface. Click your name at the bottom of the menu to open *Your profile* and pick English or Nederlands; TikKlok remembers it for your account. English stays the default. Messages from the server follow the same language.
- *Your profile* also shows the installed TikKlok version.

## [0.2.2] - 2026-12-21

### Added

- **Equipment** on the employee page: the car, phone, laptop, work clothing or anything else an employee has in use, with a hand-out and return date, notes and files such as invoices. Returned items stay visible under *Returned*.
- **Equipment types** under Administration: create your own types and choose their fields (text, long text, number, date or files), mark fields as required and set their order. Car, Phone, Laptop and Work equipment and clothing are there to start with.
- New permissions: `equipment.view`, `equipment.manage` and `equipment.types`. HR gets all three; Employer can view equipment.

### Changed

- Counters are now a fixed list, each with the payroll code the social secretariat uses: statutory holiday (0409), carried-over statutory holiday after suspension (0498, 0497), paid public holiday (0450, in days), paid compensatory rest (0430), short leave (0440), family leave (0706), paternity leave (0708), authorized absence (0640), unauthorized absence (0641), sickness (99zz) and work accident (99ao). Every employee has them for every year; pick the year on the *Counters* page.
- HR and admins only set the start balance of a counter at the beginning of the year. Adding, renaming and deleting counters is no longer possible.

### Removed

- Counters that were added by hand. They had no payroll code and are deleted by the update.

### Fixed

- Sign out did nothing until the page was reloaded. It now goes straight to the sign-in page.

## [0.2.1] - 2026-12-21

### Fixed

- Install and update failed on 0.2.0: the `server` and `web` packages asked npm for `@tikklok/shared` from the public registry. They now always use the copy in this repository.

## [0.2.0] - 2026-12-21

Do not install this version; use 0.2.1.

### Added

- **Employees** in the main menu: a list of everyone with access, with search. Each employee has a page with *Personal data*, *Administrative data*, *Counters* and *Documents*.
- Import from Microsoft: pick people from Entra ID (via Microsoft Graph) in a searchable list, choose their roles, and import them. Imported people can sign in and are employees straight away.
- Sensitive employee data (national register number, identity card number, IBAN) is stored encrypted, shown only with the new permission `employees.sensitive`, and audited without the values.
- Counters per employee and period (leave in days or hours), with opening balance; requested and approved amounts follow with leave requests.
- Documents per employee (up to 15 MB each), stored in the database, always downloaded as a file.
- New permissions: `employees.view`, `employees.edit`, `employees.sensitive`, `employees.import`, `employees.counters`, `employees.documents.view`, `employees.documents.manage`. HR gets all of them; Employer can view employees and their documents.
- Demo data now includes employee records and counters.

### Changed

- Only imported people can sign in with Microsoft. A Microsoft account that was not imported is refused with a clear message.
- The Entra app needs the Microsoft Graph application permission `User.Read.All` with admin consent for the import.

### Removed

- *Create users on first sign-in* and *Role for new users* under Settings, and *Add user* on the Users page: people are now added by importing them.

## [0.1.0] - 2026-12-21

### Added

- Project foundation: TypeScript monorepo with `shared`, `server` (Fastify, Drizzle, PostgreSQL) and `web` (React, Vite).
- First-run setup page that creates the first local administrator, protected by a setup token from the installer.
- Sign-in with Microsoft Entra ID (OpenID Connect with PKCE). Tenant, client ID and client secret are entered in the app and stored in the database; the secret is encrypted.
- Option to turn off password sign-in once Microsoft sign-in works, with `tikklok enable-local-login` as a way back.
- Roles and permissions per `docs/ROLES-PERMISSIONS.md`: built-in Admin, Employer, HR and Employee roles; custom roles with a checkbox editor; no-escalation and last-admin rules on the server.
- User management: list, add before first sign-in, assign roles, turn off (signs the user out everywhere).
- Audit log of sign-ins, failed sign-ins, and changes to users, roles and settings.
- Responsive layout from `docs/BRANDING.md`: sidebar on PC; bottom bar and drawer on phones; web app manifest.
- One-line installer and updater for Ubuntu (`install.sh`, `deploy/tikklok.sh`): PostgreSQL, Node.js 24, systemd service with hardening, firewall rule for the Sophos XGS, daily database backups, automatic rollback when an update does not start.
- CI: typecheck, build, check that migrations match the schema, check for real e-mail addresses and secrets, gitleaks.
- Documentation: architecture, deployment, roadmap, changelog, CLAUDE.md.

[0.5.2]: https://github.com/404-developer-AI/TikKlok/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/404-developer-AI/TikKlok/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/404-developer-AI/TikKlok/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/404-developer-AI/TikKlok/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.4...v0.3.0
[0.2.4]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/404-developer-AI/TikKlok/releases/tag/v0.2.0
[0.1.0]: https://github.com/404-developer-AI/TikKlok/releases/tag/v0.1.0
