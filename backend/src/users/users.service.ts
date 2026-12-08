import { isExamplePassword } from "src/common/passwords";
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from "@nestjs/common";
import * as argon2 from "argon2";
import { PrismaService } from "src/prisma/prisma.service";
import { assertObjectId } from "src/common/utils";
import { CreateUserDto } from "./dto/create-user.dto";
import { UpdateUserDto } from "./dto/update-user.dto";

/** Fields that are safe to return to clients (never the password or token hashes). */
export const PUBLIC_USER_FIELDS = {
  id: true,
  email: true,
  username: true,
  name: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class UsersService implements OnApplicationBootstrap {
  private readonly logger = new Logger(UsersService.name);

  constructor(private prisma: PrismaService) {}

  /**
   * Creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD when the
   * database has no users yet. Does nothing once any user exists.
   */
  async onApplicationBootstrap() {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !password) return;
    if ((await this.prisma.users.count()) > 0) return;
    if (password.length < 8) {
      this.logger.warn("ADMIN_PASSWORD must be at least 8 characters; first admin not created.");
      return;
    }
    if (isExamplePassword(password)) {
      this.logger.warn("ADMIN_PASSWORD still uses the example value; first admin not created.");
      return;
    }
    await this.prisma.users.create({
      data: {
        email: email.toLowerCase(),
        password: await argon2.hash(password),
        username: process.env.ADMIN_USERNAME || "admin",
        name: process.env.ADMIN_NAME || "Administrator",
      },
    });
    this.logger.log(`Created first admin user ${email.toLowerCase()}`);
  }

  async create(dto: CreateUserDto) {
    const email = dto.email.toLowerCase();
    if (await this.findByEmail(email)) {
      throw new ConflictException("Email is already in use");
    }
    return this.prisma.users.create({
      data: { ...dto, email, password: await argon2.hash(dto.password) },
      select: PUBLIC_USER_FIELDS,
    });
  }

  findAll() {
    return this.prisma.users.findMany({ select: PUBLIC_USER_FIELDS });
  }

  async findOnePublic(id: string) {
    assertObjectId(id, "user id");
    const user = await this.prisma.users.findUnique({
      where: { id },
      select: PUBLIC_USER_FIELDS,
    });
    if (!user) throw new NotFoundException("User not found");
    return user;
  }

  /** Internal use only: includes password and refresh-token hashes. */
  findOneById(id: string) {
    assertObjectId(id, "user id");
    return this.prisma.users.findUnique({ where: { id } });
  }

  findByEmail(email: string) {
    return this.prisma.users.findUnique({ where: { email: email.toLowerCase() } });
  }

  /** Stores the current login (or clears it with nulls, which ends every session). */
  updateSession(id: string, sessionId: string | null, refreshToken: string | null) {
    return this.prisma.users.update({
      where: { id },
      data: { sessionId, refreshToken },
    });
  }

  /**
   * Rotates the refresh token only if the login is unchanged since it was
   * read; returns false if a logout or new login happened in the meantime.
   */
  async rotateRefreshToken(id: string, sessionId: string, oldHash: string, newHash: string) {
    const { count } = await this.prisma.users.updateMany({
      where: { id, sessionId, refreshToken: oldHash },
      data: { refreshToken: newHash },
    });
    return count === 1;
  }

  async update(id: string, dto: UpdateUserDto) {
    const data: UpdateUserDto & { sessionId?: null; refreshToken?: null } = { ...dto };
    if (dto.password) {
      data.password = await argon2.hash(dto.password);
      // A new password ends the current login, so a stolen token stops working.
      data.sessionId = null;
      data.refreshToken = null;
    }
    return this.prisma.users.update({
      where: { id },
      data,
      select: PUBLIC_USER_FIELDS,
    });
  }

  async remove(id: string) {
    await this.findOnePublic(id);
    return this.prisma.users.delete({ where: { id }, select: PUBLIC_USER_FIELDS });
  }
}
