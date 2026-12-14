import { BadRequestException } from "@nestjs/common";
import { csvUploadOptions, parseCsv } from "./csv";

const file = (text: string, extra: Partial<Express.Multer.File> = {}) =>
  ({ buffer: Buffer.from(text), originalname: "data.csv", mimetype: "text/csv", ...extra }) as Express.Multer.File;

describe("csvUploadOptions.fileFilter", () => {
  const run = (originalname: string, mimetype: string) => {
    const cb = jest.fn();
    csvUploadOptions.fileFilter({} as any, { originalname, mimetype } as Express.Multer.File, cb);
    return cb.mock.calls[0];
  };

  it.each(["text/csv", "application/csv", "text/plain", "application/vnd.ms-excel", "application/octet-stream"])(
    "accepts .csv files sent as %s",
    (mime) => {
      expect(run("tasks.CSV", mime)).toEqual([null, true]);
    },
  );

  it("rejects other file names", () => {
    const [error, accept] = run("tasks.xlsx", "text/csv");
    expect(error).toBeInstanceOf(BadRequestException);
    expect(accept).toBe(false);
  });

  it("rejects other content types", () => {
    const [error, accept] = run("tasks.csv", "image/png");
    expect(error).toBeInstanceOf(BadRequestException);
    expect(accept).toBe(false);
  });

  it("keeps uploads in memory with a size limit", () => {
    expect(csvUploadOptions.storage).toBeDefined();
    expect(csvUploadOptions.limits?.fileSize).toBe(5 * 1024 * 1024);
  });
});

describe("parseCsv", () => {
  afterEach(() => {
    delete process.env.CSV_MAX_ROWS;
  });

  it("parses rows by header, trimming header names and a leading BOM", async () => {
    const rows = await parseCsv(file('﻿ email , name\na@example.com,"Ann, A"\n'));
    expect(rows).toEqual([{ email: "a@example.com", name: "Ann, A" }]);
  });

  it("keeps multi-line quoted values", async () => {
    const rows = await parseCsv(file('description,solution\nAdd,"a = 1\n    b = 2"\n'));
    expect(rows[0].solution).toBe("a = 1\n    b = 2");
  });

  it("returns no rows for a header-only file", async () => {
    expect(await parseCsv(file("email,name\n"))).toEqual([]);
  });

  it.each([undefined, { buffer: Buffer.alloc(0) } as Express.Multer.File])("requires a non-empty file", (f) => {
    expect(() => parseCsv(f)).toThrow(BadRequestException);
  });

  it("rejects files with more rows than CSV_MAX_ROWS", async () => {
    process.env.CSV_MAX_ROWS = "2";
    await expect(parseCsv(file("a\n1\n2\n3\n"))).rejects.toThrow(/more than 2 rows/);
  });

  it("accepts exactly CSV_MAX_ROWS rows", async () => {
    process.env.CSV_MAX_ROWS = "3";
    expect(await parseCsv(file("a\n1\n2\n3\n"))).toHaveLength(3);
  });
});
