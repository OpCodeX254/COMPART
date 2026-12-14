import { plainToInstance } from "class-transformer";
import { LowerCase } from "./lower-case.decorator";

class Sample {
  @LowerCase()
  id: unknown;

  @LowerCase()
  ids: unknown;
}

describe("LowerCase", () => {
  it("lower-cases a string", () => {
    expect(plainToInstance(Sample, { id: "ABCdef" }).id).toBe("abcdef");
  });

  it("lower-cases every string in an array and keeps other items", () => {
    expect(plainToInstance(Sample, { ids: ["AB", 3, "Cd"] }).ids).toEqual(["ab", 3, "cd"]);
  });

  it("leaves other types unchanged", () => {
    expect(plainToInstance(Sample, { id: 42 }).id).toBe(42);
    expect(plainToInstance(Sample, { id: null }).id).toBeNull();
    expect(plainToInstance(Sample, {}).id).toBeUndefined();
  });
});
