import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { PrismaService } from "src/prisma/prisma.service";

type JwtPayload = {
  sub: string;
  email: string;
  sid?: string;
};

@Injectable()
export class AccessTokenStrategy extends PassportStrategy(Strategy, "jwt") {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: process.env.JWT_SECRET_KEY,
    });
  }

  /**
   * A token is only accepted while its user still exists and its login
   * (session id) is the current one. Deleting an admin, logging out or logging
   * in again therefore ends older tokens right away instead of at expiry.
   */
  async validate(payload: JwtPayload) {
    const user = payload?.sub
      ? await this.prisma.users.findUnique({
          where: { id: payload.sub },
          select: { id: true, sessionId: true },
        })
      : null;
    if (!user?.sessionId || user.sessionId !== payload.sid) throw new UnauthorizedException();
    return payload;
  }
}
