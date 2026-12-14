// The end-to-end tests run the whole API against a real MongoDB replica set.
// Point E2E_DATABASE_URL at a throwaway server; each run uses its own
// database name and drops it afterwards.
const base = process.env.E2E_DATABASE_URL;
if (!base) {
  throw new Error(
    "E2E_DATABASE_URL is not set. Example: " +
      "mongodb://localhost:27019/?replicaSet=rs0&directConnection=true (see CONTRIBUTING.md)",
  );
}
const dbName = `compart_e2e_${Date.now()}_${process.pid}`;
const url = new URL(base);
url.pathname = `/${dbName}`;

process.env.DATABASE_URL = url.toString();
process.env.E2E_DB_NAME = dbName;
process.env.JWT_SECRET_KEY = "e2e-access-secret-0123456789abcdef0123";
process.env.JWT_REFRESH_TOKEN = "e2e-refresh-secret-0123456789abcdef012";
process.env.ADMIN_EMAIL = "admin@example.com";
process.env.ADMIN_PASSWORD = "e2e-admin-password";
// Every other setting is pinned to "" (= the built-in default). dotenv and
// ConfigModule never override a variable that is set, so a developer's
// backend/.env cannot change the results. With no EMAIL_HOST, invitations
// are skipped and reminders answer 400. PYTHON_BIN is left to the caller.
for (const key of [
  "ADMIN_NAME", "ADMIN_USERNAME", "APP_URL", "CORS_ORIGIN", "CSV_MAX_ROWS",
  "DEFAULT_CLASSES", "DEFAULT_RANKING_ALGORITHM", "EMAIL_FROM", "EMAIL_HOST",
  "EMAIL_PASSWORD", "EMAIL_PORT", "EMAIL_SECURE", "EMAIL_USER", "JWT_EXPIRES_IN",
  "JWT_REFRESH_EXPIRES_IN", "NUMBER_OF_PAIRS", "RANKING_DIR", "SURVEY_BASE_URL", "UPLOAD_MAX_MB",
]) {
  process.env[key] = "";
}
