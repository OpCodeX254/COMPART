import { assertRequiredEnv, corsOrigins, resolvePort } from "./app.setup";

const good = {
  DATABASE_URL: "mongodb://localhost/compart",
  JWT_SECRET_KEY: "a".repeat(32),
  JWT_REFRESH_TOKEN: "b".repeat(32),
};

describe("assertRequiredEnv", () => {
  it("accepts valid settings", () => {
    expect(() => assertRequiredEnv(good)).not.toThrow();
  });

  it.each(["DATABASE_URL", "JWT_SECRET_KEY", "JWT_REFRESH_TOKEN"])("requires %s", (key) => {
    expect(() => assertRequiredEnv({ ...good, [key]: "" })).toThrow(new RegExp(`Missing.*${key}`));
  });

  it("refuses two equal secrets", () => {
    expect(() => assertRequiredEnv({ ...good, JWT_REFRESH_TOKEN: good.JWT_SECRET_KEY })).toThrow(/different/);
  });

  it("refuses the example secrets in any case", () => {
    expect(() =>
      assertRequiredEnv({ ...good, JWT_SECRET_KEY: "Change-Me-access-token-secret-long-enough" }),
    ).toThrow("JWT_SECRET_KEY still has the example value");
    expect(() =>
      assertRequiredEnv({ ...good, JWT_SECRET_KEY: "change-me-1", JWT_REFRESH_TOKEN: "change-me-2" }),
    ).toThrow("JWT_SECRET_KEY and JWT_REFRESH_TOKEN still have the example value");
  });

  it("refuses secrets shorter than 32 characters", () => {
    expect(() => assertRequiredEnv({ ...good, JWT_REFRESH_TOKEN: "short" })).toThrow(
      "JWT_REFRESH_TOKEN must be at least 32 characters",
    );
  });
});

describe("resolvePort", () => {
  it("uses a valid PORT", () => {
    expect(resolvePort("8080")).toEqual({ port: 8080 });
  });

  it("defaults to 3000 without a warning when unset", () => {
    expect(resolvePort(undefined)).toEqual({ port: 3000, warning: undefined });
  });

  it.each(["abc", "0", "65536", "80.5", "-1"])("falls back to 3000 with a warning for %p", (raw) => {
    const result = resolvePort(raw);
    expect(result.port).toBe(3000);
    expect(result.warning).toContain(`PORT=${raw}`);
  });
});

describe("corsOrigins", () => {
  it("allows any origin when unset", () => {
    expect(corsOrigins(undefined)).toBe(true);
    expect(corsOrigins("")).toBe(true);
  });

  it("splits and trims a comma-separated list", () => {
    expect(corsOrigins(" https://a.example , https://b.example,")).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
  });
});
