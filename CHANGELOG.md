# Changelog

All notable changes to TikKlok. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions: [Semantic Versioning](https://semver.org/).

This file holds the **three most recent versions** plus *Unreleased*. Older
versions move to [docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md).

## [Unreleased]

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

[Unreleased]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.4...HEAD
[0.2.4]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.1...v0.2.2
