import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Request } from "express";
import { AuthUserService } from "./auth-user.service";
import { CreateUserDto } from "./dto/create-user.dto";
import { LoginUserDto } from "./dto/login-user.dto";
import { UpdateUserDto } from "./dto/update-user.dto";
import { AccessTokenGuard } from "./guard/accessToken.guard";
import { RefreshTokenGuard } from "./guard/refreshToken.guard";
import { UsersService } from "./users.service";

type AuthedRequest = Request & { user: { sub: string; email: string; refreshToken?: string } };

@ApiTags("Users")
@Controller("users")
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly authService: AuthUserService,
  ) {}

  @Post("login")
  @ApiOperation({ summary: "Log in and receive access and refresh tokens" })
  login(@Body() { email, password }: LoginUserDto) {
    return this.authService.login(email, password);
  }

  @ApiBearerAuth()
  @UseGuards(RefreshTokenGuard)
  @Post("refresh")
  @ApiOperation({ summary: "Exchange a refresh token (as Bearer) for new tokens" })
  refresh(@Req() req: AuthedRequest) {
    return this.authService.refreshTokens(req.user.sub, req.user.refreshToken);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Post()
  @ApiOperation({ summary: "Create another admin user (admins only)" })
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Get()
  findAll() {
    return this.usersService.findAll();
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Get("me")
  @ApiOperation({ summary: "The logged-in user's profile" })
  me(@Req() req: AuthedRequest) {
    return this.usersService.findOnePublic(req.user.sub);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Put("logout")
  logout(@Req() req: AuthedRequest) {
    return this.authService.logout(req.user.sub);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Patch()
  @ApiOperation({ summary: "Update the logged-in user's name, username or password" })
  update(@Body() dto: UpdateUserDto, @Req() req: AuthedRequest) {
    return this.usersService.update(req.user.sub, dto);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.usersService.findOnePublic(id);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthedRequest) {
    if (id.toLowerCase() === req.user.sub.toLowerCase()) {
      throw new BadRequestException("You cannot delete your own account");
    }
    return this.usersService.remove(id);
  }
}
