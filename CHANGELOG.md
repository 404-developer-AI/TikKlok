# Changelog

All notable changes to TikKlok. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions: [Semantic Versioning](https://semver.org/).

This file holds the **three most recent versions** plus *Unreleased*. Older
versions move to [docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md).

## [Unreleased]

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

[Unreleased]: https://github.com/404-developer-AI/TikKlok/compare/v0.5.2...HEAD
[0.5.2]: https://github.com/404-developer-AI/TikKlok/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/404-developer-AI/TikKlok/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/404-developer-AI/TikKlok/compare/v0.4.0...v0.5.0
