# Changelog

All notable changes to TikKlok. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions: [Semantic Versioning](https://semver.org/).

This file holds the **three most recent versions** plus *Unreleased*. Older
versions move to [docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md).

## [Unreleased]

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

[Unreleased]: https://github.com/404-developer-AI/TikKlok/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.4...v0.3.0
[0.2.4]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.2...v0.2.3
