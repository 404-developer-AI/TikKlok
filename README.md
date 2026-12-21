# TikKlok

Time clock and leave requests for employees, employers and HR, on phone and PC.
Sign-in with Microsoft Entra ID. Self-hosted on an Ubuntu server.

> Status: foundation (0.1). The time clock and leave functions are on the
> [roadmap](docs/ROADMAP.md).

## Install on a server

```bash
curl -fsSL https://raw.githubusercontent.com/404-developer-AI/TikKlok/main/install.sh | sudo bash
```

Run the same command again, or `sudo tikklok update`, to update.
See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the Sophos XGS and Entra ID setup.

## Develop

Requirements: Node.js 24+, PostgreSQL 16+.

```bash
npm install
cp .env.example .env          # set DATABASE_URL and APP_ENCRYPTION_KEY
npm run dev                   # API on :8080, web on http://localhost:5173
npm run seed:demo             # optional: fictitious demo users
```

| Command | What it does |
|---|---|
| `npm run dev` | Server (watch) and Vite dev server |
| `npm run build` | Build web and server |
| `npm run typecheck` | Type-check all packages |
| `npm run db:generate` | Create a migration after changing `server/src/db/schema.ts` |
| `npm run check:pii` | Look for real e-mail addresses and secrets before you commit |

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Roles and permissions](docs/ROLES-PERMISSIONS.md)
- [Branding](docs/BRANDING.md)
- [Roadmap](docs/ROADMAP.md)
- [Changelog](CHANGELOG.md)

## Privacy

This repository is public. It contains no real names, e-mail addresses,
credentials or customer data. Demo data uses fictitious people on
`example.test`. CI blocks commits that look otherwise.
