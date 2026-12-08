import { ArgumentsHost, Catch, HttpStatus } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";
import { Prisma } from "@prisma/client";

/**
 * Turns common database errors into readable 4xx responses: a unique-value
 * conflict (for example two requests creating the same email at once) becomes
 * 409, as does a write conflict between parallel requests; a record that
 * disappeared mid-request becomes 404.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  catch(error: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse();
    if (error.code === "P2002") {
      return response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        message: "This record already exists (it may have just been created by another request).",
      });
    }
    if (error.code === "P2034") {
      return response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        message: "Another request changed the same data at the same time. Please try again.",
      });
    }
    if (error.code === "P2025") {
      return response.status(HttpStatus.NOT_FOUND).json({
        statusCode: HttpStatus.NOT_FOUND,
        message: "Record not found",
      });
    }
    return super.catch(error, host);
  }
}
