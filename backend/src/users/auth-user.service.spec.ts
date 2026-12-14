import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as argon2 from "argon2";
import { oid } from "../../test/helpers/prisma-mock";
import { AuthUserService } from "./auth-user.service";
import { UsersService } from "./users.service";

type UsersMock = {
  findByEmail: jest.Mock;
  findOneById: jest.Mock;
  updateSession: jest.Mock;
  rotateRefreshToken: jest.Mock;
};

describe("AuthUserService", () => {
  const jwt = new JwtService({});
  let users: UsersMock;
  let service: AuthUserService;
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await argon2.hash("right-password");
  });

  beforeEach(() => {
    users = {
      findByEmail: jest.fn(),
      findOneById: jest.fn(),
      updateSession: jest.fn(),
      rotateRefreshToken: jest.fn(),
    };
    service = new AuthUserService(users as unknown as UsersService, jwt);
  });

  afterEach(() => {
    delete process.env.JWT_EXPIRES_IN;
    delete process.env.JWT_REFRESH_EXPIRES_IN;
  });

  const user = () => ({ id: oid(1), email: "admin@example.com", password: passwordHash });

  describe("login", () => {
    it("returns signed tokens and starts a new session", async () => {
      users.findByEmail.mockResolvedValue(user());
      const { tokens } = await service.login("admin@example.com", "right-password");

      const access = await jwt.verifyAsync(tokens.accessToken, { secret: process.env.JWT_SECRET_KEY });
      const refresh = await jwt.verifyAsync(tokens.refreshToken, { secret: process.env.JWT_REFRESH_TOKEN });
      expect(access).toMatchObject({ sub: oid(1), email: "admin@example.com" });
      expect(access.sid).toBe(refresh.sid);

      const [id, sessionId, refreshHash] = users.updateSession.mock.calls[0];
      expect(id).toBe(oid(1));
      expect(sessionId).toBe(access.sid);
      expect(await argon2.verify(refreshHash, tokens.refreshToken)).toBe(true);
    });

    it("gives each login a different session id", async () => {
      users.findByEmail.mockResolvedValue(user());
      await service.login("admin@example.com", "right-password");
      await service.login("admin@example.com", "right-password");
      expect(users.updateSession.mock.calls[0][1]).not.toBe(users.updateSession.mock.calls[1][1]);
    });

    it("rejects a wrong password", async () => {
      users.findByEmail.mockResolvedValue(user());
      await expect(service.login("admin@example.com", "wrong")).rejects.toThrow(
        new UnauthorizedException("Invalid email or password"),
      );
      expect(users.updateSession).not.toHaveBeenCalled();
    });

    it("rejects an unknown email with the same message, after checking a dummy hash", async () => {
      users.findByEmail.mockResolvedValue(null);
      const verify = jest.spyOn(argon2, "verify");
      await expect(service.login("nobody@example.com", "whatever")).rejects.toThrow("Invalid email or password");
      expect(verify).toHaveBeenCalledTimes(1);
      verify.mockRestore();
    });
  });

  it("logout clears the session", async () => {
    expect(await service.logout(oid(1))).toEqual({ success: true });
    expect(users.updateSession).toHaveBeenCalledWith(oid(1), null, null);
  });

  describe("getTokens lifetimes", () => {
    const lifetime = async (env: Record<string, string>) => {
      Object.assign(process.env, env);
      const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
      const { accessToken, refreshToken } = await service.getTokens(oid(1), "a@example.com", "sid");
      warn.mockRestore();
      const a = jwt.decode(accessToken) as { iat: number; exp: number };
      const r = jwt.decode(refreshToken) as { iat: number; exp: number };
      return { access: a.exp - a.iat, refresh: r.exp - r.iat };
    };

    it("defaults to 1 day and 30 days", async () => {
      expect(await lifetime({})).toEqual({ access: 86400, refresh: 30 * 86400 });
    });

    it("accepts seconds and durations", async () => {
      expect(await lifetime({ JWT_EXPIRES_IN: "3600", JWT_REFRESH_EXPIRES_IN: "7d" })).toEqual({
        access: 3600,
        refresh: 7 * 86400,
      });
    });

    it.each(["0", "-5", "soon", "12 parsecs"])("falls back to the default for %p", async (value) => {
      expect((await lifetime({ JWT_EXPIRES_IN: value })).access).toBe(86400);
    });
  });

  describe("refreshTokens", () => {
    const session = async () => {
      users.findByEmail.mockResolvedValue(user());
      const { tokens } = await service.login("admin@example.com", "right-password");
      const [, sessionId, refreshHash] = users.updateSession.mock.calls[0];
      const stored = { ...user(), sessionId, refreshToken: refreshHash };
      return { tokens, stored };
    };

    it("issues new tokens for the same session and rotates the refresh token", async () => {
      const { tokens, stored } = await session();
      users.findOneById.mockResolvedValue(stored);
      users.rotateRefreshToken.mockResolvedValue(true);

      const next = await service.refreshTokens(oid(1), tokens.refreshToken);
      const payload = jwt.decode(next.accessToken) as { sid: string };
      expect(payload.sid).toBe(stored.sessionId);
      const [id, sid, oldHash, newHash] = users.rotateRefreshToken.mock.calls[0];
      expect([id, sid, oldHash]).toEqual([oid(1), stored.sessionId, stored.refreshToken]);
      expect(await argon2.verify(newHash, next.refreshToken)).toBe(true);
    });

    it("never issues the same refresh token twice, even within one second", async () => {
      const { tokens, stored } = await session();
      users.findOneById.mockResolvedValue(stored);
      users.rotateRefreshToken.mockResolvedValue(true);
      const next = await service.refreshTokens(oid(1), tokens.refreshToken);
      expect(next.refreshToken).not.toBe(tokens.refreshToken);
      expect(next.accessToken).not.toBe(tokens.accessToken);
      const newHash = users.rotateRefreshToken.mock.calls[0][3];
      expect(await argon2.verify(newHash, tokens.refreshToken)).toBe(false);
    });

    it("rejects when the user is gone or logged out", async () => {
      users.findOneById.mockResolvedValue(null);
      await expect(service.refreshTokens(oid(1), "x")).rejects.toThrow(ForbiddenException);
      users.findOneById.mockResolvedValue({ ...user(), refreshToken: null, sessionId: null });
      await expect(service.refreshTokens(oid(1), "x")).rejects.toThrow(ForbiddenException);
    });

    it("rejects a refresh token that does not match the stored one", async () => {
      const { stored } = await session();
      users.findOneById.mockResolvedValue(stored);
      await expect(service.refreshTokens(oid(1), "some-other-token")).rejects.toThrow(ForbiddenException);
      expect(users.rotateRefreshToken).not.toHaveBeenCalled();
    });

    it("rejects when the session changed while refreshing", async () => {
      const { tokens, stored } = await session();
      users.findOneById.mockResolvedValue(stored);
      users.rotateRefreshToken.mockResolvedValue(false);
      await expect(service.refreshTokens(oid(1), tokens.refreshToken)).rejects.toThrow(ForbiddenException);
    });
  });
});
