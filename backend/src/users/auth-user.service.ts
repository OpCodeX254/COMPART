import { warnOnce } from "src/app-config/app-config";
import { ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { randomUUID } from "crypto";
import * as argon2 from "argon2";
import { UsersService } from "./users.service";

const DURATION = /^\d+(\.\d+)?\s*(ms|s|sec|secs|m|min|mins|h|hr|hrs|d|day|days|w|week|weeks|y|year|years)$/i;

/**
 * Token lifetime from the environment: a number of seconds ("3600") or a
 * duration ("12h", "1d"). Anything else falls back to the default with a warning.
 */
function tokenLifetime(name: string, fallback: string): string | number {
  const value = process.env[name]?.trim();
  if (!value) return fallback;
  if (/^\d+$/.test(value) && Number(value) > 0) return Number(value);
  if (DURATION.test(value) && parseFloat(value) > 0) return value;
  warnOnce(name, `${name}=${value} is not a positive number of seconds or a duration like 12h or 1d; using ${fallback}`);
  return fallback;
}

@Injectable()
export class AuthUserService {
  constructor(
    private userService: UsersService,
    private jwtService: JwtService,
  ) {}

  async login(email: string, password: string) {
    const user = await this.userService.findByEmail(email);
    // Same error for unknown email and wrong password, so emails can't be probed.
    // Verify against a dummy hash for unknown emails too, so the response time
    // doesn't reveal which emails exist.
    const hash = user?.password ?? (await this.dummyHash());
    const valid = await argon2.verify(hash, password);
    if (!user || !valid) {
      throw new UnauthorizedException("Invalid email or password");
    }
    // A new login replaces the previous one: its tokens stop working.
    const sessionId = randomUUID();
    const tokens = await this.getTokens(user.id, user.email, sessionId);
    await this.saveSession(user.id, sessionId, tokens.refreshToken);
    return { tokens };
  }

  private dummy?: Promise<string>;
  private dummyHash() {
    this.dummy ??= argon2.hash(randomUUID());
    return this.dummy;
  }

  async logout(userId: string) {
    await this.userService.updateSession(userId, null, null);
    return { success: true };
  }

  async getTokens(userId: string, email: string, sessionId: string) {
    const payload = { sub: userId, email, sid: sessionId };
    // Each token gets its own id (jti), so a rotated refresh token always
    // differs from the old one, even when both are issued in the same second.
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: process.env.JWT_SECRET_KEY,
        expiresIn: tokenLifetime("JWT_EXPIRES_IN", "1d"),
        jwtid: randomUUID(),
      }),
      this.jwtService.signAsync(payload, {
        secret: process.env.JWT_REFRESH_TOKEN,
        expiresIn: tokenLifetime("JWT_REFRESH_EXPIRES_IN", "30d"),
        jwtid: randomUUID(),
      }),
    ]);
    return { accessToken, refreshToken };
  }

  private async saveSession(userId: string, sessionId: string, refreshToken: string) {
    await this.userService.updateSession(userId, sessionId, await argon2.hash(refreshToken));
  }

  async refreshTokens(userId: string, refreshToken: string) {
    const user = await this.userService.findOneById(userId);
    if (
      !user?.refreshToken ||
      !user.sessionId ||
      !(await argon2.verify(user.refreshToken, refreshToken))
    ) {
      throw new ForbiddenException("Access denied");
    }
    // Same login, new token pair (the refresh token is rotated). The write only
    // succeeds if no logout or new login happened while the token was checked.
    const tokens = await this.getTokens(user.id, user.email, user.sessionId);
    const rotated = await this.userService.rotateRefreshToken(
      user.id,
      user.sessionId,
      user.refreshToken,
      await argon2.hash(tokens.refreshToken),
    );
    if (!rotated) throw new ForbiddenException("Access denied");
    return tokens;
  }
}
