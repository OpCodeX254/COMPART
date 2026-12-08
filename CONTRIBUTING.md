# Contributing to COMPART

Thanks for helping! Bug reports, ideas and pull requests are welcome.

## Getting started

1. Fork the repository and create a branch from `main`.
2. Set up the project as described in the [README](README.md) (Docker, or
   the manual backend + frontend setup).
3. Make your change. Keep pull requests focused on one thing.

## Before opening a pull request

- Backend: `cd backend && pnpm run build`
- Frontend: `cd frontend && npm run build` (type-checks too)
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
listed scripts can run.

## Reporting bugs

Open an issue with the steps to reproduce, what you expected, and what
happened (browser console or server log output helps). For security
problems, see [SECURITY.md](SECURITY.md) instead.
