# Changelog

All notable changes to TikKlok. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions: [Semantic Versioning](https://semver.org/).

This file holds the **three most recent versions** plus *Unreleased*. Older
versions move to [docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md).

## [Unreleased]

## [0.8.0] - 2026-12-21

### Added

- **Payroll export** (page *Export*): pick a month, tick the employees and download the approved hours as the social secretariat's XML or as a PDF. Per planned working day it holds the leave per payroll code and the rest of the planned time as worked (0000); a public holiday on a working day is 0450. The export is only made when the whole month is approved for every ticked employee; otherwise it says, per employee, what is missing (for example which days are not approved yet). New permission `payroll.export` (HR role).
- *Settings → Payroll export*: the company's office code and functional number. *Employees → the employee → Administrative data*: the internal number and contract number for the export.

## [0.7.0] - 2026-12-21

### Changed

- **Requesting leave**: first choose whole days, half day or hours. A half day is a date plus *morning* or *afternoon* (the planned blocks before or after the longest break; a day with one block is split in the middle). Hours are a date plus a start and end time; only the planned time in between counts, a break does not. The form shows the time it covers, and request lists and e-mails show the half or the times.
- **Calendar**: leave is now a block per working day at the planned time instead of an all-day event: a whole day from the first planned start to the last planned end (for example 08:30–17:00), a half day its morning or afternoon, hours exactly the times asked for. Existing all-day events are replaced automatically.

## [0.6.0] - 2026-12-21

### Added

- **Microsoft 365 calendar sync.** Under *Employees → the employee → Calendar*, fetch the employee's calendars and pick the one TikKlok writes to. A leave request then shows in that calendar as "Reserved: leave requested" and becomes "Leave / counter" once approved; refused, withdrawn or cancelled leave is removed. Events have no category, so Outlook shows its default color. What could not be written is shown on the employee and retried every 10 minutes.
- The home page lists, per employee with a linked calendar, the public holidays on working days that are not in their calendar yet, with *Sync* per holiday, per employee or for everyone. Synced holidays leave the list.
- New permissions `employees.calendar` and `employees.calendar.holidays` (HR role). Needs the Microsoft Graph application permission `Calendars.ReadWrite` with admin consent.

[Unreleased]: https://github.com/404-developer-AI/TikKlok/compare/v0.8.0...HEAD
[0.8.0]: https://github.com/404-developer-AI/TikKlok/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/404-developer-AI/TikKlok/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/404-developer-AI/TikKlok/compare/v0.5.2...v0.6.0
