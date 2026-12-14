import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";
import { asPrisma, createPrismaMock } from "../../test/helpers/prisma-mock";
import { createOrResetAdmin, parseArgs } from "./create-admin";

describe("create-admin parseArgs", () => {
  it("reads email, password and optional name, lower-casing the email", () => {
    expect(parseArgs(["Admin@Example.com", "long-password", "Ann"])).toEqual({
      email: "admin@example.com",
      password: "long-password",
      name: "Ann",
    });
    expect(parseArgs(["a@example.com", "long-password"])).toEqual({
      email: "a@example.com",
      password: "long-password",
      name: undefined,
    });
  });

  it("skips the -- that pnpm passes through", () => {
    expect(parseArgs(["--", "a@example.com", "long-password"])).toMatchObject({ email: "a@example.com" });
  });

  it.each([[[]], [["a@example.com"]], [["not-an-email", "long-password"]], [["a@b", "long-password"]]])(
    "shows usage for %p",
    (argv) => {
      expect(parseArgs(argv)).toEqual({ error: expect.stringContaining("Usage") });
    },
  );

  it.each(["short", "change-me-please", "a-strong-password"])("refuses the password %p", (pw) => {
    expect(parseArgs(["a@example.com", pw])).toEqual({ error: expect.stringContaining("Password") });
  });
});

describe("createOrResetAdmin", () => {
  const client = () => {
    const mock = createPrismaMock();
    return { mock, prisma: asPrisma(mock) as unknown as PrismaClient };
  };

  it("creates a new admin with a hashed password", async () => {
    const { mock, prisma } = client();
    mock.users.findUnique.mockResolvedValue(null);
    expect(await createOrResetAdmin(prisma, { email: "ann@example.com", password: "long-password" })).toBe(
      "Admin ann@example.com created.",
    );
    const { data } = mock.users.create.mock.calls[0][0];
    expect(data).toMatchObject({ email: "ann@example.com", username: "ann", name: "Administrator" });
    expect(await argon2.verify(data.password, "long-password")).toBe(true);
  });

  it("uses the given name", async () => {
    const { mock, prisma } = client();
    mock.users.findUnique.mockResolvedValue(null);
    await createOrResetAdmin(prisma, { email: "ann@example.com", password: "long-password", name: "Ann" });
    expect(mock.users.create.mock.calls[0][0].data.name).toBe("Ann");
  });

  it("resets the password of an existing admin and ends their login", async () => {
    const { mock, prisma } = client();
    mock.users.findUnique.mockResolvedValue({ id: "x" });
    expect(await createOrResetAdmin(prisma, { email: "ann@example.com", password: "long-password" })).toBe(
      "Password reset for ann@example.com.",
    );
    const { where, data } = mock.users.update.mock.calls[0][0];
    expect(where).toEqual({ email: "ann@example.com" });
    expect(data.refreshToken).toBeNull();
    expect(data.sessionId).toBeNull();
    expect(await argon2.verify(data.password, "long-password")).toBe(true);
    expect(mock.users.create).not.toHaveBeenCalled();
  });
});
