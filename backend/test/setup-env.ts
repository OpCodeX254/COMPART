// Fixed values for unit tests. Real secrets are never needed: tokens are
// signed and verified inside the test process only. Values are assigned (not
// defaulted) and dotenv never overrides a set variable, so a developer's
// backend/.env cannot change what the tests see.
process.env.JWT_SECRET_KEY = "unit-test-access-secret-0123456789abcdef";
process.env.JWT_REFRESH_TOKEN = "unit-test-refresh-secret-0123456789abcdef";
process.env.DATABASE_URL = "mongodb://localhost:27017/compart_unit_test";
// Empty, not deleted, so a .env loaded later cannot fill them in either.
for (const key of [
  "ADMIN_EMAIL", "ADMIN_PASSWORD", "ADMIN_NAME", "ADMIN_USERNAME",
  "EMAIL_HOST", "EMAIL_PORT", "EMAIL_SECURE", "EMAIL_USER", "EMAIL_PASSWORD", "EMAIL_FROM",
]) {
  process.env[key] = "";
}
