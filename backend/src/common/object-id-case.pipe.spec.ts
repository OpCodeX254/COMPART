import { ObjectIdCasePipe } from "./object-id-case.pipe";

describe("ObjectIdCasePipe", () => {
  const pipe = new ObjectIdCasePipe();
  const upper = "507F1F77BCF86CD799439011";

  it.each(["param", "query"] as const)("lower-cases ObjectIds in %s values", (type) => {
    expect(pipe.transform(upper, { type })).toBe(upper.toLowerCase());
  });

  it("leaves request bodies alone", () => {
    expect(pipe.transform(upper, { type: "body" })).toBe(upper);
  });

  it("leaves values that are not ObjectIds alone", () => {
    expect(pipe.transform("Hello", { type: "param" })).toBe("Hello");
    expect(pipe.transform("507F1F77BCF86CD79943901", { type: "param" })).toBe("507F1F77BCF86CD79943901");
  });

  it("passes non-string values through", () => {
    const obj = { name: upper };
    expect(pipe.transform(obj, { type: "query" })).toBe(obj);
    expect(pipe.transform(undefined, { type: "query" })).toBeUndefined();
    expect(pipe.transform([upper], { type: "query" })).toEqual([upper]);
  });
});
