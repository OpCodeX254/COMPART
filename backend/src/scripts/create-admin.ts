/**
 * Create (or reset the password of) an admin user from the command line.
 *
 *   npm run create-admin -- <email> <password> [name]
 *   docker compose exec backend npm run create-admin -- <email> <password> [name]
 *
 * If the email already exists, its password is replaced.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";
import { isExamplePassword } from "../common/passwords";

export interface AdminArgs {
  email: string;
  password: string;
  name?: string;
}

const USAGE = "Usage: create-admin <email> <password> [name]";

/** Reads `<email> <password> [name]`; returns an error message when invalid. */
export function parseArgs(argv: string[]): AdminArgs | { error: string } {
  // pnpm passes a literal "--" through to the script; ignore it.
  const [email, password, name] = argv[0] === "--" ? argv.slice(1) : argv;
  if (!email || !password || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: USAGE };
  if (password.length < 8 || isExamplePassword(password)) {
    return { error: "Password must be at least 8 characters and not the example value." };
  }
  return { email: email.toLowerCase(), password, name };
}

/** Creates the admin, or resets the password (and ends any login) of an existing one. */
export async function createOrResetAdmin(prisma: PrismaClient, { email, password, name }: AdminArgs) {
  const hash = await argon2.hash(password);
  const existing = await prisma.users.findUnique({ where: { email } });
  if (existing) {
    await prisma.users.update({
      where: { email },
      data: { password: hash, refreshToken: null, sessionId: null },
    });
    return `Password reset for ${email}.`;
  }
  await prisma.users.create({
    data: { email, password: hash, username: email.split("@")[0], name: name || "Administrator" },
  });
  return `Admin ${email} created.`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if ("error" in args) {
    console.error(args.error);
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    console.log(await createOrResetAdmin(prisma, args));
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
