# Security policy

## Reporting a vulnerability

Please do not open a public issue for security problems. Use GitHub's
**Report a vulnerability** button (Security tab → Advisories) to send a
private report. Include the steps to reproduce and the affected version or
commit. We will reply as soon as we can and credit you in the fix unless you
prefer otherwise.

## Running COMPART safely

- Set `JWT_SECRET_KEY` and `JWT_REFRESH_TOKEN` to long random values and keep
  `.env` files out of version control.
- Use a strong `ADMIN_PASSWORD`; you can remove it from the environment once
  the first admin exists.
- The login endpoint has no rate limit of its own. On a public server, put a
  reverse proxy with rate limiting (for example nginx `limit_req`) in front of
  `/api/users/login`.
- Each admin has one active login: logging in again, logging out or changing
  the password ends the previous session.
- Serve the app over HTTPS when it is reachable from the internet, and set
  `CORS_ORIGIN` to the frontend's address.
- Docker Compose publishes the API on `BACKEND_PORT` (3000) for the API docs.
  On a public server, don't expose that port; the app only needs the frontend
  port, which forwards `/api` to the backend.
- Survey access codes are personal: share each one only with its
  participant.
- Survey answers and participant details are personal data. Handle exports
  and database backups accordingly.
