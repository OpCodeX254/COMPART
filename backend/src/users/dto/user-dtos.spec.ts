import { invalidFields } from "../../../test/helpers/validate-dto";
import { CreateUserDto } from "./create-user.dto";
import { LoginUserDto } from "./login-user.dto";
import { UpdateUserDto } from "./update-user.dto";

describe("CreateUserDto", () => {
  const valid = { email: "a@example.com", password: "long-enough", username: "a", name: "A" };

  it("accepts a valid user", () => {
    expect(invalidFields(CreateUserDto, valid)).toEqual([]);
  });

  it.each([
    [{ email: "not-an-email" }, ["email"]],
    [{ password: "short" }, ["password"]],
    [{ password: "change-me-to-your-password" }, ["password"]],
    [{ username: "   " }, ["username"]],
    [{ name: "" }, ["name"]],
  ])("rejects %p", (change, fields) => {
    expect(invalidFields(CreateUserDto, { ...valid, ...change })).toEqual(fields);
  });
});

describe("LoginUserDto", () => {
  it("requires an email and a password", () => {
    expect(invalidFields(LoginUserDto, { email: "a@example.com", password: "x" })).toEqual([]);
    expect(invalidFields(LoginUserDto, {})).toEqual(["email", "password"]);
  });
});

describe("UpdateUserDto", () => {
  it("allows any subset of fields", () => {
    expect(invalidFields(UpdateUserDto, {})).toEqual([]);
    expect(invalidFields(UpdateUserDto, { name: "New" })).toEqual([]);
  });

  it.each([
    [{ password: "short" }, ["password"]],
    [{ password: "a-new-strong-password" }, ["password"]],
    [{ username: " " }, ["username"]],
    [{ name: "" }, ["name"]],
  ])("rejects %p", (change, fields) => {
    expect(invalidFields(UpdateUserDto, change)).toEqual(fields);
  });
});
