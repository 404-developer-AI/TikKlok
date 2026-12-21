# Changelog

All notable changes to TikKlok. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions: [Semantic Versioning](https://semver.org/).

This file holds the **three most recent versions** plus *Unreleased*. Older
versions move to [docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md).

## [Unreleased]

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
