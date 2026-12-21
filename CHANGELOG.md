# Changelog

All notable changes to TikKlok. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions: [Semantic Versioning](https://semver.org/).

This file holds the **three most recent versions** plus *Unreleased*. Older
versions move to [docs/CHANGELOG-ARCHIVE.md](docs/CHANGELOG-ARCHIVE.md).

## [Unreleased]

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

[Unreleased]: https://github.com/404-developer-AI/TikKlok/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/404-developer-AI/TikKlok/releases/tag/v0.1.0
