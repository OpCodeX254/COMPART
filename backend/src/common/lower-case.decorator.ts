import { Transform } from "class-transformer";

/** Lower-cases a string (or each string in an array); ids are stored in lower case. */
export const LowerCase = () =>
  Transform(({ value }) =>
    Array.isArray(value)
      ? value.map((v) => (typeof v === "string" ? v.toLowerCase() : v))
      : typeof value === "string"
        ? value.toLowerCase()
        : value,
  );
