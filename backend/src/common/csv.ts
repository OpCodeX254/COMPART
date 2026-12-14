import { BadRequestException } from "@nestjs/common";
import { MulterOptions } from "@nestjs/platform-express/multer/interfaces/multer-options.interface";
import * as csv from "csv-parser";
import { memoryStorage } from "multer";
import { Readable } from "stream";
import { appConfig } from "src/app-config/app-config";

const CSV_MIME_TYPES = new Set([
  "text/csv",
  "application/csv",
  "text/plain",
  "application/vnd.ms-excel", // what Windows browsers send for .csv
  "application/octet-stream",
]);

/**
 * Multer options for CSV uploads. Files are kept in memory and never written
 * to disk, so uploaded personal data is not left on the server.
 */
export const csvUploadOptions: MulterOptions = {
  storage: memoryStorage(),
  limits: { fileSize: appConfig.uploadMaxBytes },
  fileFilter: (_req, file, cb) => {
    const isCsvName = /\.csv$/i.test(file.originalname);
    if (!isCsvName || !CSV_MIME_TYPES.has(file.mimetype)) {
      return cb(new BadRequestException("Only .csv files are allowed"), false);
    }
    cb(null, true);
  },
};

/** Parses an uploaded CSV file into an array of row objects (header → value). */
export function parseCsv(file: Express.Multer.File | undefined): Promise<Record<string, string>[]> {
  if (!file?.buffer?.length) {
    throw new BadRequestException("A non-empty CSV file is required (form field 'file')");
  }
  const maxRows = appConfig.csvMaxRows;
  return new Promise((resolve, reject) => {
    const rows: Record<string, string>[] = [];
    const source = Readable.from(file.buffer);
    const parser = csv({ mapHeaders: ({ header }) => header.trim().replace(/^\uFEFF/, "") });
    let done = false;
    const fail = (error: BadRequestException) => {
      if (done) return;
      done = true;
      source.destroy();
      parser.destroy();
      reject(error);
    };
    source
      .pipe(parser)
      .on("data", (row) => {
        if (done) return;
        rows.push(row);
        // Stop early instead of loading a huge file into memory.
        if (rows.length > maxRows) {
          fail(
            new BadRequestException(
              `The file has more than ${maxRows} rows. Split it into smaller files (limit: CSV_MAX_ROWS).`,
            ),
          );
        }
      })
      .on("end", () => {
        if (!done) {
          done = true;
          resolve(rows);
        }
      })
      .on("error", () => fail(new BadRequestException("Could not parse the CSV file")));
  });
}
