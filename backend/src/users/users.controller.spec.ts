import { BadRequestException } from "@nestjs/common";
import { oid } from "../../test/helpers/prisma-mock";
import { AuthUserService } from "./auth-user.service";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";

describe("UsersController", () => {
  const users = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOnePublic: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };
  const auth = { login: jest.fn(), refreshTokens: jest.fn(), logout: jest.fn() };
  const controller = new UsersController(users as unknown as UsersService, auth as unknown as AuthUserService);
  const req = (sub: string, refreshToken?: string) => ({ user: { sub, email: "a@example.com", refreshToken } }) as any;

  beforeEach(() => jest.clearAllMocks());

  it("login passes the credentials on", async () => {
    await controller.login({ email: "a@example.com", password: "pw" });
    expect(auth.login).toHaveBeenCalledWith("a@example.com", "pw");
  });

  it("refresh uses the token's user and refresh token", async () => {
    await controller.refresh(req(oid(1), "rt"));
    expect(auth.refreshTokens).toHaveBeenCalledWith(oid(1), "rt");
  });

  it("logout ends the caller's session", async () => {
    await controller.logout(req(oid(1)));
    expect(auth.logout).toHaveBeenCalledWith(oid(1));
  });

  it("create, findAll and findOne delegate to the service", async () => {
    const dto = { email: "b@example.com", password: "pw-123456", username: "b", name: "B" };
    await controller.create(dto);
    await controller.findAll();
    await controller.findOne(oid(2));
    expect(users.create).toHaveBeenCalledWith(dto);
    expect(users.findAll).toHaveBeenCalled();
    expect(users.findOnePublic).toHaveBeenCalledWith(oid(2));
  });

  it("me returns the caller's own profile", async () => {
    await controller.me(req(oid(3)));
    expect(users.findOnePublic).toHaveBeenCalledWith(oid(3));
  });

  it("update changes the caller's own account", async () => {
    await controller.update({ name: "X" }, req(oid(3)));
    expect(users.update).toHaveBeenCalledWith(oid(3), { name: "X" });
  });

  it("remove deletes another admin", async () => {
    await controller.remove(oid(2), req(oid(1)));
    expect(users.remove).toHaveBeenCalledWith(oid(2));
  });

  it("remove refuses to delete yourself, whatever the case of the id", () => {
    const id = "abcdefabcdefabcdefabcdef";
    expect(() => controller.remove(id.toUpperCase(), req(id))).toThrow(BadRequestException);
    expect(users.remove).not.toHaveBeenCalled();
  });
});
