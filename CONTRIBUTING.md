# Contributing to COMPART

Thanks for helping! Bug reports, ideas and pull requests are welcome.

## Getting started

1. Fork the repository and create a branch from `main`.
2. Set up the project as described in the [README](README.md) (Docker, or
   the manual backend + frontend setup).
3. Make your change. Keep pull requests focused on one thing.

## Checks (CI)

Every pull request and every push to `main` runs the
[CI workflow](.github/workflows/ci.yml). Its last job, **CI passed**, is
green only when all the other jobs pass. Maintainers: make **CI passed** a
required status check for `main` (Settings → Rules → Rulesets, or Branches →
Branch protection) so a pull request cannot be merged while CI is red.

The jobs:

| Job | What it runs |
| --- | --- |
| Backend | ESLint, TypeScript type check, Jest unit tests with coverage, `nest build` |
| Backend API end-to-end tests | Jest + supertest against a real MongoDB replica set |
| Ranking scripts | `ruff check` and `pytest` for `backend/ranking` |
| Frontend | ESLint, TypeScript type check, Vitest unit tests with coverage, `vite build` |
| Docker images build | `docker build` for the backend and frontend images |

Unit test coverage must stay at or above these levels, or the run fails:
backend 90% for statements, branches, functions and lines; frontend 90% for
statements and lines, 80% for branches and 75% for functions.

Run the same checks locally before you push.

**Backend** (Node 20+, pnpm, Python 3 with numpy):

```bash
cd backend
pnpm lint
pnpm typecheck
PYTHON_BIN=python3 pnpm test:cov
pnpm build
```

`PYTHON_BIN` must point to a Python that has numpy: some unit tests run the
real ranking scripts.

**Backend end-to-end tests** need an empty MongoDB replica set. Each run
creates its own `compart_e2e_*` database and drops it at the end. Start a
throwaway one with Docker on a free port:

```bash
docker run -d --name compart-e2e-mongo -p 127.0.0.1:27019:27017 mongo:7 --replSet rs0 --bind_ip_all
```

Wait a few seconds for MongoDB to start, then turn it into a one-member
replica set (repeat the command if it says the server is not ready yet):

```bash
docker exec compart-e2e-mongo mongosh --quiet --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'localhost:27017'}]})"
```

```bash
cd backend && E2E_DATABASE_URL="mongodb://localhost:27019/?replicaSet=rs0&directConnection=true" PYTHON_BIN=python3 pnpm test:e2e
```

**Ranking scripts:**

```bash
cd backend/ranking
pip install -r requirements-dev.txt
ruff check .
pytest
```

**Frontend:**

```bash
cd frontend
npm run lint
npm run typecheck
npm run test:cov
npm run build
```

Use `npm run test:watch` while writing frontend tests.

## Before opening a pull request

- Add or update tests for the code you change. Backend specs sit next to the
  code as `*.spec.ts`; frontend tests sit next to the component as
  `*.test.tsx`; ranking tests are in `backend/ranking/tests`.
- Try the flow you changed in the browser, or with the Swagger UI at `/docs`.
- If you add a setting, document it in `backend/.env.example` (or
  `frontend/.env.example`) and in the configuration table of the README.
- If you add or change an API route, keep the Swagger decorators up to date.
- Never commit `.env` files, real participant data, survey exports or
  credentials. Use `example.com` addresses in samples and tests.

## Ranking algorithms

A new algorithm is a Python script in `backend/ranking/` that reads the
comparisons as JSON from standard input, takes the number of classes as
`argv[1]`, and prints a JSON list of `{"id", "score", "difficulty"}`. Add its
file name to `RANKING_ALGORITHMS` in `backend/src/common/constants.ts`; only
listed scripts can run. Add it to `ALGORITHMS` in
`backend/ranking/tests/conftest.py` too, so the shared tests check it.

## Reporting bugs

Open an issue with the steps to reproduce, what you expected, and what
happened (browser console or server log output helps). For security
problems, see [SECURITY.md](SECURITY.md) instead.
