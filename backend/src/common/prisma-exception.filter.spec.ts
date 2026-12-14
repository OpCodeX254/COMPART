import { ArgumentsHost, HttpStatus } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";
import { Prisma } from "@prisma/client";
import { PrismaExceptionFilter } from "./prisma-exception.filter";

function hostWithResponse() {
  const response = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
  const host = { switchToHttp: () => ({ getResponse: () => response }) } as unknown as ArgumentsHost;
  return { host, response };
}

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError("db error", { code, clientVersion: "5.19.1" });

describe("PrismaExceptionFilter", () => {
  const filter = new PrismaExceptionFilter();

  it.each([
    ["P2002", HttpStatus.CONFLICT, /already exists/],
    ["P2034", HttpStatus.CONFLICT, /same time/],
    ["P2025", HttpStatus.NOT_FOUND, /not found/],
  ])("maps %s to HTTP %i", (code, status, message) => {
    const { host, response } = hostWithResponse();
    filter.catch(prismaError(code), host);
    expect(response.status).toHaveBeenCalledWith(status);
    const body = response.json.mock.calls[0][0];
    expect(body.statusCode).toBe(status);
    expect(body.message).toMatch(message);
  });

  it("passes other errors to the default handler", () => {
    const { host, response } = hostWithResponse();
    const parent = jest.spyOn(BaseExceptionFilter.prototype, "catch").mockImplementation(() => undefined);
    const error = prismaError("P2003");
    filter.catch(error, host);
    expect(parent).toHaveBeenCalledWith(error, host);
    expect(response.status).not.toHaveBeenCalled();
    parent.mockRestore();
  });
});
