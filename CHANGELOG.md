# Changelog

All notable changes to TikKlok. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions: [Semantic Versioning](https://semver.org/).

This file holds the **three most recent versions** plus *Unreleased*. Older
versions move to [docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md).

## [Unreleased]

## [0.7.0] - 2026-12-21

### Changed

- **Requesting leave**: first choose whole days, half day or hours. A half day is a date plus *morning* or *afternoon* (the planned blocks before or after the longest break; a day with one block is split in the middle). Hours are a date plus a start and end time; only the planned time in between counts, a break does not. The form shows the time it covers, and request lists and e-mails show the half or the times.
- **Calendar**: leave is now a block per working day at the planned time instead of an all-day event: a whole day from the first planned start to the last planned end (for example 08:30–17:00), a half day its morning or afternoon, hours exactly the times asked for. Existing all-day events are replaced automatically.

## [0.6.0] - 2026-12-21

### Added

- **Microsoft 365 calendar sync.** Under *Employees → the employee → Calendar*, fetch the employee's calendars and pick the one TikKlok writes to. A leave request then shows in that calendar as "Reserved: leave requested" and becomes "Leave / counter" once approved; refused, withdrawn or cancelled leave is removed. Events have no category, so Outlook shows its default color. What could not be written is shown on the employee and retried every 10 minutes.
- The home page lists, per employee with a linked calendar, the public holidays on working days that are not in their calendar yet, with *Sync* per holiday, per employee or for everyone. Synced holidays leave the list.
- New permissions `employees.calendar` and `employees.calendar.holidays` (HR role). Needs the Microsoft Graph application permission `Calendars.ReadWrite` with admin consent.

## [0.5.2] - 2026-12-21

### Changed

- A locked counter balance now says when the next part is released and how much, on the employee's counters and on their Leave page (for example "96.00 h locked; next 8.00 h on 15/01/2027").

[Unreleased]: https://github.com/404-developer-AI/TikKlok/compare/v0.7.0...HEAD
[0.7.0]: https://github.com/404-developer-AI/TikKlok/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/404-developer-AI/TikKlok/compare/v0.5.2...v0.6.0
[0.5.2]: https://github.com/404-developer-AI/TikKlok/compare/v0.5.1...v0.5.2
