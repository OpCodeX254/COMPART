# COMPART backend

NestJS API for COMPART, with Prisma (MongoDB) and the Python ranking scripts
in [`ranking/`](ranking).

Setup, configuration (every environment variable) and usage are described in
the [main README](../README.md). Short version:

```bash
cp .env.example .env              # set DATABASE_URL and the JWT secrets
pnpm install
python3 -m pip install -r ranking/requirements.txt
pnpm run db:push
pnpm run start:dev                # API on :3000, Swagger UI on /docs
```

Useful scripts:

| Command | What it does |
| --- | --- |
| `pnpm run start:dev` | Start with reload on changes |
| `pnpm run build` then `pnpm run start:prod` | Production build and start |
| `pnpm run db:push` | Create or update collections and indexes |
| `pnpm run create-admin:dev -- <email> <password> [name]` | Create an admin or reset a password (after a build: `pnpm run create-admin -- …`) |

Code layout (`src/`): `users` (admins and JWT auth), `tasks` (task sets,
tasks, CSV import, ranking), `participants`, `surveys` (surveys, participant
answers, email), `app-config` (`GET /config` and env defaults), `common`
(shared helpers).
