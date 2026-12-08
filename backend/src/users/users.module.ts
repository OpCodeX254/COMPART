import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthUserService } from "./auth-user.service";
import { AccessTokenStrategy } from "./strategy/accessToken.strategy";
import { RefreshTokenStrategy } from "./strategy/refreshToken.strategy";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";

@Module({
  imports: [JwtModule.register({})],
  controllers: [UsersController],
  providers: [UsersService, AuthUserService, AccessTokenStrategy, RefreshTokenStrategy],
  exports: [UsersService],
})
export class UsersModule {}
