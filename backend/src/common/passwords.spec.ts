import { EXAMPLE_PASSWORD, isExamplePassword, NOT_EXAMPLE_PASSWORD } from "./passwords";

describe("example passwords", () => {
  const examples = [
    "change-me",
    "change-me-to-your-password",
    "CHANGE-ME-x",
    "a-strong-password",
    "A-New-Strong-Password",
    "new-password",
  ];
  const real = ["correct horse battery", "change-m", "my-new-password", "xchange-me", "a-strong-password!"];

  it.each(examples)("treats %p as an example", (pw) => {
    expect(isExamplePassword(pw)).toBe(true);
    expect(EXAMPLE_PASSWORD.test(pw)).toBe(true);
    expect(NOT_EXAMPLE_PASSWORD.test(pw)).toBe(false);
  });

  it.each(real)("accepts %p", (pw) => {
    expect(isExamplePassword(pw)).toBe(false);
    expect(NOT_EXAMPLE_PASSWORD.test(pw)).toBe(true);
  });
});
