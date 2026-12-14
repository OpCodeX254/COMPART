import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";

/**
 * Runs a DTO through class-transformer and class-validator the same way the
 * global ValidationPipe does, and returns the names of the invalid fields.
 */
export function invalidFields<T extends object>(cls: new () => T, plain: object): string[] {
  const instance = plainToInstance(cls, plain);
  return validateSync(instance, { whitelist: true }).map((e) => e.property).sort();
}

/** The transformed DTO instance (to check @LowerCase and similar). */
export const transformDto = <T extends object>(cls: new () => T, plain: object): T => plainToInstance(cls, plain);
