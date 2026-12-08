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

async function main() {
  // pnpm passes a literal "--" through to the script; ignore it.
  const args = process.argv.slice(2);
  const [emailArg, password, name] = args[0] === "--" ? args.slice(1) : args;
  if (!emailArg || !password || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailArg)) {
    console.error("Usage: create-admin <email> <password> [name]");
    process.exit(1);
  }
  if (password.length < 8 || isExamplePassword(password)) {
    console.error("Password must be at least 8 characters and not the example value.");
    process.exit(1);
  }

  const email = emailArg.toLowerCase();
  const prisma = new PrismaClient();
  try {
    const hash = await argon2.hash(password);
    const existing = await prisma.users.findUnique({ where: { email } });
    if (existing) {
      await prisma.users.update({
        where: { email },
        data: { password: hash, refreshToken: null, sessionId: null },
      });
      console.log(`Password reset for ${email}.`);
    } else {
      await prisma.users.create({
        data: {
          email,
          password: hash,
          username: email.split("@")[0],
          name: name || "Administrator",
        },
      });
      console.log(`Admin ${email} created.`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
