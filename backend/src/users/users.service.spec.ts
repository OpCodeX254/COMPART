import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import * as argon2 from "argon2";
import { asPrisma, createPrismaMock, oid, PrismaMock } from "../../test/helpers/prisma-mock";
import { PUBLIC_USER_FIELDS, UsersService } from "./users.service";

describe("UsersService", () => {
  let prisma: PrismaMock;
  let service: UsersService;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new UsersService(asPrisma(prisma));
  });

  describe("onApplicationBootstrap (first admin)", () => {
    const keys = ["ADMIN_EMAIL", "ADMIN_PASSWORD", "ADMIN_USERNAME", "ADMIN_NAME"];
    // Prisma loads backend/.env on import, so clear these before every test.
    beforeEach(() => keys.forEach((k) => delete process.env[k]));
    afterEach(() => keys.forEach((k) => delete process.env[k]));

    it("does nothing without ADMIN_EMAIL and ADMIN_PASSWORD", async () => {
      await service.onApplicationBootstrap();
      expect(prisma.users.count).not.toHaveBeenCalled();
      expect(prisma.users.create).not.toHaveBeenCalled();
    });

    it("does nothing when a user already exists", async () => {
      Object.assign(process.env, { ADMIN_EMAIL: "a@example.com", ADMIN_PASSWORD: "long-enough-pw" });
      prisma.users.count.mockResolvedValue(1);
      await service.onApplicationBootstrap();
      expect(prisma.users.create).not.toHaveBeenCalled();
    });

    it.each(["short", "change-me-admin-password"])("refuses the password %p", async (pw) => {
      Object.assign(process.env, { ADMIN_EMAIL: "a@example.com", ADMIN_PASSWORD: pw });
      prisma.users.count.mockResolvedValue(0);
      await service.onApplicationBootstrap();
      expect(prisma.users.create).not.toHaveBeenCalled();
    });

    it("creates the first admin with a hashed password and lower-case email", async () => {
      Object.assign(process.env, {
        ADMIN_EMAIL: "Admin@Example.com",
        ADMIN_PASSWORD: "long-enough-pw",
        ADMIN_USERNAME: "root",
        ADMIN_NAME: "Root",
      });
      prisma.users.count.mockResolvedValue(0);
      await service.onApplicationBootstrap();
      const { data } = prisma.users.create.mock.calls[0][0];
      expect(data).toMatchObject({ email: "admin@example.com", username: "root", name: "Root" });
      expect(await argon2.verify(data.password, "long-enough-pw")).toBe(true);
    });

    it("uses default username and name", async () => {
      Object.assign(process.env, { ADMIN_EMAIL: "a@example.com", ADMIN_PASSWORD: "long-enough-pw" });
      prisma.users.count.mockResolvedValue(0);
      await service.onApplicationBootstrap();
      expect(prisma.users.create.mock.calls[0][0].data).toMatchObject({ username: "admin", name: "Administrator" });
    });
  });

  describe("create", () => {
    const dto = { email: "New@Example.com", password: "secret-pw-1", username: "new", name: "New" };

    it("refuses an email that is already used", async () => {
      prisma.users.findUnique.mockResolvedValue({ id: oid(1) });
      await expect(service.create(dto)).rejects.toThrow(ConflictException);
      expect(prisma.users.findUnique).toHaveBeenCalledWith({ where: { email: "new@example.com" } });
    });

    it("stores a hashed password and returns only public fields", async () => {
      prisma.users.findUnique.mockResolvedValue(null);
      prisma.users.create.mockResolvedValue({ id: oid(1) });
      await service.create(dto);
      const args = prisma.users.create.mock.calls[0][0];
      expect(args.select).toBe(PUBLIC_USER_FIELDS);
      expect(args.data.email).toBe("new@example.com");
      expect(args.data.password).not.toBe("secret-pw-1");
      expect(await argon2.verify(args.data.password, "secret-pw-1")).toBe(true);
    });
  });

  it("findAll selects public fields only", async () => {
    prisma.users.findMany.mockResolvedValue([]);
    await service.findAll();
    expect(prisma.users.findMany).toHaveBeenCalledWith({ select: PUBLIC_USER_FIELDS });
  });

  it("PUBLIC_USER_FIELDS never includes secrets", () => {
    expect(Object.keys(PUBLIC_USER_FIELDS)).not.toEqual(
      expect.arrayContaining(["password"]),
    );
    expect(PUBLIC_USER_FIELDS).not.toHaveProperty("refreshToken");
    expect(PUBLIC_USER_FIELDS).not.toHaveProperty("sessionId");
  });

  describe("findOnePublic", () => {
    it("rejects an invalid id", async () => {
      await expect(service.findOnePublic("bad")).rejects.toThrow(BadRequestException);
    });

    it("returns 404 for an unknown user", async () => {
      prisma.users.findUnique.mockResolvedValue(null);
      await expect(service.findOnePublic(oid(1))).rejects.toThrow(NotFoundException);
    });

    it("returns the public profile", async () => {
      prisma.users.findUnique.mockResolvedValue({ id: oid(1), email: "a@example.com" });
      expect(await service.findOnePublic(oid(1))).toEqual({ id: oid(1), email: "a@example.com" });
      expect(prisma.users.findUnique).toHaveBeenCalledWith({ where: { id: oid(1) }, select: PUBLIC_USER_FIELDS });
    });
  });

  it("findOneById validates the id and returns the full record", async () => {
    expect(() => service.findOneById("bad")).toThrow(BadRequestException);
    prisma.users.findUnique.mockResolvedValue({ id: oid(2), password: "hash" });
    expect(await service.findOneById(oid(2))).toEqual({ id: oid(2), password: "hash" });
  });

  it("findByEmail lower-cases the email", async () => {
    await service.findByEmail("A@Example.COM");
    expect(prisma.users.findUnique).toHaveBeenCalledWith({ where: { email: "a@example.com" } });
  });

  it("updateSession stores or clears the login", async () => {
    await service.updateSession(oid(1), "sid", "hash");
    expect(prisma.users.update).toHaveBeenCalledWith({
      where: { id: oid(1) },
      data: { sessionId: "sid", refreshToken: "hash" },
    });
  });

  describe("rotateRefreshToken", () => {
    it("only rotates when the session and old token still match", async () => {
      prisma.users.updateMany.mockResolvedValue({ count: 1 });
      expect(await service.rotateRefreshToken(oid(1), "sid", "old", "new")).toBe(true);
      expect(prisma.users.updateMany).toHaveBeenCalledWith({
        where: { id: oid(1), sessionId: "sid", refreshToken: "old" },
        data: { refreshToken: "new" },
      });
    });

    it("returns false when a logout or new login happened meanwhile", async () => {
      prisma.users.updateMany.mockResolvedValue({ count: 0 });
      expect(await service.rotateRefreshToken(oid(1), "sid", "old", "new")).toBe(false);
    });
  });

  describe("update", () => {
    it("updates the name without touching the session", async () => {
      await service.update(oid(1), { name: "New name" });
      expect(prisma.users.update).toHaveBeenCalledWith({
        where: { id: oid(1) },
        data: { name: "New name" },
        select: PUBLIC_USER_FIELDS,
      });
    });

    it("hashes a new password and ends the current session", async () => {
      await service.update(oid(1), { password: "brand-new-pw" });
      const { data } = prisma.users.update.mock.calls[0][0];
      expect(data.sessionId).toBeNull();
      expect(data.refreshToken).toBeNull();
      expect(await argon2.verify(data.password, "brand-new-pw")).toBe(true);
    });
  });

  describe("remove", () => {
    it("returns 404 for an unknown user", async () => {
      prisma.users.findUnique.mockResolvedValue(null);
      await expect(service.remove(oid(1))).rejects.toThrow(NotFoundException);
      expect(prisma.users.delete).not.toHaveBeenCalled();
    });

    it("deletes an existing user", async () => {
      prisma.users.findUnique.mockResolvedValue({ id: oid(1) });
      prisma.users.delete.mockResolvedValue({ id: oid(1) });
      expect(await service.remove(oid(1))).toEqual({ id: oid(1) });
      expect(prisma.users.delete).toHaveBeenCalledWith({ where: { id: oid(1) }, select: PUBLIC_USER_FIELDS });
    });
  });
});
