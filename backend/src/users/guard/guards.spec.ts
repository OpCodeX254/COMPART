import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { asPrisma, createPrismaMock, oid } from "../../../test/helpers/prisma-mock";
import { AccessTokenStrategy } from "../strategy/accessToken.strategy";
import { RefreshTokenStrategy } from "../strategy/refreshToken.strategy";
import { AccessTokenGuard } from "./accessToken.guard";
import { RefreshTokenGuard } from "./refreshToken.guard";

/**
 * Runs the real guards through passport with the real strategies, so a guard
 * wired to the wrong strategy or secret fails here.
 */
describe("auth guards", () => {
  const prisma = createPrismaMock();
  // Constructing a strategy registers it with passport under its name.
  new AccessTokenStrategy(asPrisma(prisma));
  new RefreshTokenStrategy();
  const jwt = new JwtService();
  const payload = { sub: oid(1), email: "a@example.com", sid: "session-1" };
  const accessToken = () => jwt.sign(payload, { secret: process.env.JWT_SECRET_KEY, expiresIn: 60 });
  const refreshToken = () => jwt.sign(payload, { secret: process.env.JWT_REFRESH_TOKEN, expiresIn: 60 });

  function contextWith(authorization?: string) {
    const headers: Record<string, string> = authorization ? { authorization } : {};
    const request = {
      headers,
      get: (name: string) => headers[name.toLowerCase()],
    } as Record<string, unknown>;
    const context = {
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({}), getNext: () => undefined }),
      getType: () => "http",
      getHandler: () => undefined,
      getClass: () => undefined,
    } as unknown as ExecutionContext;
    return { context, request };
  }

  beforeEach(() => {
    prisma.users.findUnique.mockResolvedValue({ id: oid(1), sessionId: "session-1" });
  });

  describe("AccessTokenGuard", () => {
    const guard = new AccessTokenGuard();

    it("lets a valid access token through and sets req.user", async () => {
      const { context, request } = contextWith(`Bearer ${accessToken()}`);
      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(request.user).toMatchObject({ sub: oid(1), sid: "session-1" });
    });

    it.each([
      ["no token", undefined],
      ["a garbage token", "Bearer not-a-jwt"],
      ["a refresh token", "refresh"],
    ])("rejects %s", async (_label, auth) => {
      const header = auth === "refresh" ? `Bearer ${refreshToken()}` : auth;
      await expect(guard.canActivate(contextWith(header).context)).rejects.toThrow(UnauthorizedException);
    });

    it("rejects a token whose session has ended", async () => {
      prisma.users.findUnique.mockResolvedValue({ id: oid(1), sessionId: "other" });
      await expect(guard.canActivate(contextWith(`Bearer ${accessToken()}`).context)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe("RefreshTokenGuard", () => {
    const guard = new RefreshTokenGuard();

    it("lets a valid refresh token through and passes the raw token on", async () => {
      const token = refreshToken();
      const { context, request } = contextWith(`Bearer ${token}`);
      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(request.user).toMatchObject({ sub: oid(1), refreshToken: token });
    });

    it("rejects an access token and a missing token", async () => {
      await expect(guard.canActivate(contextWith(`Bearer ${accessToken()}`).context)).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(guard.canActivate(contextWith().context)).rejects.toThrow(UnauthorizedException);
    });
  });
});
