import { UnauthorizedException } from "@nestjs/common";
import { asPrisma, createPrismaMock, oid } from "../../../test/helpers/prisma-mock";
import { AccessTokenStrategy } from "./accessToken.strategy";
import { RefreshTokenStrategy } from "./refreshToken.strategy";

describe("AccessTokenStrategy.validate", () => {
  const prisma = createPrismaMock();
  const strategy = new AccessTokenStrategy(asPrisma(prisma));
  const payload = { sub: oid(1), email: "a@example.com", sid: "session-1" };

  it("accepts the token of the current session", async () => {
    prisma.users.findUnique.mockResolvedValue({ id: oid(1), sessionId: "session-1" });
    expect(await strategy.validate(payload)).toBe(payload);
    expect(prisma.users.findUnique).toHaveBeenCalledWith({
      where: { id: oid(1) },
      select: { id: true, sessionId: true },
    });
  });

  it("rejects a token from an older session", async () => {
    prisma.users.findUnique.mockResolvedValue({ id: oid(1), sessionId: "session-2" });
    await expect(strategy.validate(payload)).rejects.toThrow(UnauthorizedException);
  });

  it("rejects after logout (no session)", async () => {
    prisma.users.findUnique.mockResolvedValue({ id: oid(1), sessionId: null });
    await expect(strategy.validate(payload)).rejects.toThrow(UnauthorizedException);
  });

  it("rejects a deleted user", async () => {
    prisma.users.findUnique.mockResolvedValue(null);
    await expect(strategy.validate(payload)).rejects.toThrow(UnauthorizedException);
  });

  it("rejects a token without a subject or session", async () => {
    prisma.users.findUnique.mockClear();
    await expect(strategy.validate({ ...payload, sub: "" })).rejects.toThrow(UnauthorizedException);
    expect(prisma.users.findUnique).not.toHaveBeenCalled();
    prisma.users.findUnique.mockResolvedValue({ id: oid(1), sessionId: "session-1" });
    await expect(strategy.validate({ sub: oid(1), email: "a@example.com" })).rejects.toThrow(UnauthorizedException);
  });
});

describe("RefreshTokenStrategy.validate", () => {
  const strategy = new RefreshTokenStrategy();

  it("adds the bearer token to the payload", () => {
    const req = { get: (h: string) => (h === "Authorization" ? "Bearer  the-token " : undefined) } as any;
    expect(strategy.validate(req, { sub: oid(1) })).toEqual({ sub: oid(1), refreshToken: "the-token" });
  });

  it("handles a missing header", () => {
    const req = { get: () => undefined } as any;
    expect(strategy.validate(req, { sub: oid(1) })).toEqual({ sub: oid(1), refreshToken: "" });
  });
});
