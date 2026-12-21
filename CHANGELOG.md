# Changelog

All notable changes to TikKlok. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions: [Semantic Versioning](https://semver.org/).

This file holds the **three most recent versions** plus *Unreleased*. Older
versions move to [docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md).

## [Unreleased]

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

[Unreleased]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.1...HEAD
[0.2.1]: https://github.com/404-developer-AI/TikKlok/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/404-developer-AI/TikKlok/releases/tag/v0.2.0
[0.1.0]: https://github.com/404-developer-AI/TikKlok/releases/tag/v0.1.0
