# COMPART

[![CI](https://github.com/OpCodeX254/COMPART/actions/workflows/ci.yml/badge.svg)](https://github.com/OpCodeX254/COMPART/actions/workflows/ci.yml)

COMPART is a web tool for ranking programming tasks by difficulty using
**pairwise comparison surveys**. Instead of asking people to label each task
"easy", "medium" or "hard", COMPART shows participants two tasks at a time and
asks which one is harder. A ranking algorithm (Bradley–Terry, Elo, Glicko,
TrueSkill, Bayesian or win rate) then turns those answers into a difficulty
class for every task.

- **Admins** upload task sets, register participants, create surveys, follow
  progress, export reports and run the ranking.
- **Participants** open the survey page with their access code and pick the
  harder task in each pair. No account is needed.

| Part | Technology |
| --- | --- |
| Backend API | NestJS 10, Prisma 5, MongoDB (replica set), JWT auth |
| Ranking | Python 3 + numpy scripts in [`backend/ranking`](backend/ranking) |
| Frontend | React 18, Vite, Tailwind CSS |

More background (motivation, design and algorithms) is in
[`docs/PROJECT_REPORT.md`](docs/PROJECT_REPORT.md).

---

## Quick start with Docker

You need [Docker](https://docs.docker.com/get-docker/) with Docker Compose.

```bash
git clone <this repository> compart
cd compart
cp .env.example .env
```

Edit `.env`: set `JWT_SECRET_KEY` and `JWT_REFRESH_TOKEN` to two different
random strings (for example from `openssl rand -hex 32`) and choose the first
admin's `ADMIN_EMAIL` and `ADMIN_PASSWORD` (at least 8 characters).

```bash
docker compose up -d --build
```

| URL | What |
| --- | --- |
| http://localhost:8080 | The app (admin login at `/login`, participants at `/survey`) |
| http://localhost:3000/docs | API documentation (Swagger UI) |

The stack has three containers: `mongo` (MongoDB 7 as a one-node replica set,
data kept in the `mongo-data` volume), `backend` and `frontend` (nginx, which
also forwards `/api/*` to the backend). Stop it with `docker compose down`;
add `-v` to also delete the database.

---

## Manual setup (development)

Requirements: Node.js 20+, [pnpm](https://pnpm.io/) (backend) and npm
(frontend), Python 3 with numpy, and MongoDB running as a replica set
(Prisma needs transactions). MongoDB Atlas works as is. For a local MongoDB:

```bash
docker run -d --name compart-mongo -p 27017:27017 mongo:7 --replSet rs0
docker exec compart-mongo mongosh --quiet --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'localhost:27017'}]})"
```

### Backend

```bash
cd backend
cp .env.example .env          # then edit it
pnpm install
python3 -m pip install -r ranking/requirements.txt   # inside a venv if your Python is system-managed
pnpm run db:push              # create collections and indexes
pnpm run start:dev            # http://localhost:3000, docs at /docs
```

### Frontend

```bash
cd frontend
cp .env.example .env.local    # optional, defaults to http://localhost:3000
npm install
npm run dev                   # http://localhost:5173
```

### Admin accounts

There is no public sign-up. The first admin is created on startup from
`ADMIN_EMAIL` / `ADMIN_PASSWORD` when the database has no users. After that:

- a logged-in admin can add admins with `POST /users` (see the API docs), or
- from the command line (creates the admin, or resets the password if the
  email exists):

```bash
cd backend && pnpm run create-admin:dev -- admin@example.com '<new password>'
```

```bash
docker compose exec backend npm run create-admin -- admin@example.com '<new password>'
```

---

## How to use it

1. **Log in** at `/login` with the admin account.
2. **Tasks** (Manage Tasks): create a task set, then add tasks one by one or
   import a CSV. Each task has a description, a reference solution and an
   initial difficulty (Easy/Medium/Hard).
3. **Participants**: add people one by one or import a CSV.
4. **Surveys**: create a survey from one or more task sets, choose the number
   of difficulty classes and the number of pairs per participant. Every
   registered participant gets a personal access code. If email is
   configured they are invited by email; otherwise use **Show Access Codes**
   to copy the codes or download them as CSV, with a ready-made survey link
   for each person. People registered later can be added to an existing
   survey with **Add New Participants**.
5. **Participants answer** at `/survey?code=<access code>`, entering the email
   they were registered with, and click the harder task of each pair. They can
   stop and come back later with the same code.
6. **Follow progress** on the survey page (not started / in progress /
   finished) and send reminders by email.
7. **Rank Tasks**: pick a survey (or all surveys) and an algorithm. Each
   task's ranked class (0 = easiest) is saved and shown in Manage Tasks.
   Only tasks that appear in answered pairs are ranked.
8. **Reports**: download the answers of a survey as an Excel file.

Tasks and participants that belong to a survey can't be deleted, so a running
survey always stays complete; delete the survey first.

### CSV formats

Example files are in [`samples/`](samples).

**Tasks** (`samples/tasks.csv`): header `description,solution,initial_score`.
`initial_score` is `0`, `1`, `2` or `easy`, `medium`, `hard`. Multi-line
values must be quoted.

**Participants** (`samples/participants.csv`): header
`email,name,designation,location,institution`. `email` and `name` are
required.

Invalid rows are skipped, and so are participants whose email already exists;
the upload result lists each skipped row and the reason. Tasks are not
de-duplicated, so importing the same task file twice adds the tasks twice.

### Ranking algorithms

| File | Method |
| --- | --- |
| `bradley_terry_ranking.py` | Bradley–Terry maximum-likelihood fit, lightly regularised (default) |
| `elo_ratings.py` | Elo ratings |
| `glicko_ratings.py` | Glicko ratings |
| `trueskill_ratings.py` | TrueSkill-style ratings |
| `bayesian_ratings.py` | Wilson lower bound of each task's win share after a Beta(1,1) prior (one extra win and loss) |
| `win_rate_ratings.py` | Share of its comparisons in which a task was chosen as harder (simple baseline) |

Every script reads the comparisons as JSON on standard input, takes the
number of classes as its first argument, and splits the tasks by score rank
into that many classes of near-equal size. Each pair counts as one "match", and
the task chosen as harder wins it.

---

## Configuration

All backend settings are environment variables (`backend/.env` for manual
setup, the root `.env` for Docker Compose). See
[`backend/.env.example`](backend/.env.example) and
[`.env.example`](.env.example).

### Backend

| Variable | Default | Description |
| --- | --- | --- |
| `DATABASE_URL` | **required** | MongoDB connection string (must be a replica set). Set automatically in Docker. |
| `JWT_SECRET_KEY` | **required** | Secret for access tokens (at least 32 characters). |
| `JWT_REFRESH_TOKEN` | **required** | Secret for refresh tokens (at least 32 characters, different from `JWT_SECRET_KEY`). |
| `JWT_EXPIRES_IN` | `1d` | Access token lifetime: seconds (`3600`) or a duration (`12h`, `1d`). |
| `JWT_REFRESH_EXPIRES_IN` | `30d` | Refresh token lifetime. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | – | First admin, created at startup only when there are no users. The password needs 8+ characters and can't be the example value. |
| `ADMIN_NAME`, `ADMIN_USERNAME` | `Administrator`, `admin` | Optional details of the first admin. |
| `PORT` | `3000` | Port the API listens on. |
| `HOST` | `0.0.0.0` | Address the API binds to. |
| `CORS_ORIGIN` | all origins | Comma-separated list of allowed browser origins. |
| `NUMBER_OF_PAIRS` | `20` | Default number of pairs each participant answers (the survey form starts with this value). |
| `DEFAULT_CLASSES` | `3` | Default number of difficulty classes for new surveys (2–10). |
| `DEFAULT_RANKING_ALGORITHM` | `bradley_terry_ranking.py` | Algorithm used when none is chosen; one of the file names above. |
| `UPLOAD_MAX_MB` | `5` | Maximum CSV upload size in MB (1–50). |
| `CSV_MAX_ROWS` | `10000` | Maximum rows in one CSV upload (1–100000); split bigger files. |
| `PYTHON_BIN` | `python3` | Python interpreter that runs the ranking scripts (needs numpy). |
| `RANKING_DIR` | `backend/ranking` | Folder with the ranking scripts. |
| `APP_URL` | – | Public URL of the frontend; invitation links point to `APP_URL/survey`. |
| `SURVEY_BASE_URL` | `APP_URL/survey` | Full survey page URL for invitation links, if it differs. |
| `EMAIL_HOST` | – | SMTP server. Leave empty to turn email off (invitations and reminders). |
| `EMAIL_PORT` | `587` | SMTP port. |
| `EMAIL_SECURE` | `true` on port 465, else `false` | `true` for implicit TLS. |
| `EMAIL_USER`, `EMAIL_PASSWORD` | – | SMTP login. |
| `EMAIL_FROM` | `EMAIL_USER` | Sender address, e.g. `"COMPART <no-reply@example.com>"`. |

Invalid numbers or algorithm names are ignored with a warning in the log, and
the default is used. The server will not start while `JWT_SECRET_KEY` or
`JWT_REFRESH_TOKEN` still have the example `change-me…` values, are shorter than
32 characters, or are the same.

Survey limits: 2–10 classes and 1–1000 pairs per participant. A survey can
never ask for more pairs than its tasks can form (n × (n − 1) / 2 for n
tasks); each participant gets distinct pairs in random order.

### Frontend (build time)

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_API_URL` | `http://localhost:3000` | Backend URL used by the browser. `/api` in Docker. |
| `VITE_DEV_HOST` | all interfaces | Dev server host (`npm run dev`); can also go in `.env.local`. |
| `VITE_DEV_PORT` | `5173` | Dev server port. |

### Docker Compose only

| Variable | Default | Description |
| --- | --- | --- |
| `FRONTEND_PORT` | `8080` | Host port for the app. `APP_URL` follows it unless you set `APP_URL` yourself (do so for a real domain). |
| `BACKEND_PORT` | `3000` | Host port for the API and its docs. |
| `VITE_API_URL` | `/api` | API address baked into the frontend image; keep `/api` to use the built-in proxy. |

In Docker, `HOST`, `PORT`, `PYTHON_BIN` and `RANKING_DIR` are fixed by the
image and `DATABASE_URL` points at the `mongo` container; the other backend
variables above can be set in the root `.env`.

The frontend reads the survey defaults and limits from `GET /config`, so
changing `NUMBER_OF_PAIRS`, `DEFAULT_CLASSES` or `DEFAULT_RANKING_ALGORITHM`
needs only a backend restart (with Docker: `docker compose up -d`, which picks
up the changed `.env`).

---

## API

Interactive documentation is served by the backend at `/docs`. All routes
except these need an admin access token (`Authorization: Bearer <token>`).
Each admin has one active login: logging in again (for example in another
browser), logging out, changing the password or deleting the admin ends the
earlier tokens at once.

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/users/login` | Admin login; returns access and refresh tokens |
| `POST` | `/users/refresh` | New tokens from a refresh token |
| `GET` | `/config` | Public settings (survey defaults, algorithms, email on/off) |
| `POST` | `/surveys/validate` | Participant opens a survey with access code + email |
| `POST` | `/surveys/update-difficulty` | Participant answers a pair |

---

## Project layout

```
backend/            NestJS API
  prisma/           Database schema
  ranking/          Python ranking scripts (tests in ranking/tests)
  src/              users, tasks, participants, surveys, app-config modules
                    (unit tests next to the code as *.spec.ts)
  test/             End-to-end API tests and test helpers
frontend/           React app (unit tests next to the code as *.test.tsx)
.github/workflows/  CI: lint, type check, tests and builds on every PR
samples/            Example CSV files
docs/               Project report
docker-compose.yml  MongoDB + backend + frontend
```

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md), which also explains how to run the
lint checks and tests that CI runs on every pull request. Please report
security problems privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
