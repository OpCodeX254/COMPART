import { INestApplication, ValidationPipe } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { appConfig } from "./app-config/app-config";
import { ObjectIdCasePipe } from "./common/object-id-case.pipe";
import { PrismaExceptionFilter } from "./common/prisma-exception.filter";

const SECRETS = ["JWT_SECRET_KEY", "JWT_REFRESH_TOKEN"] as const;

/**
 * Refuses to start without the required settings, or with JWT secrets that
 * are equal, still the example value, or shorter than 32 characters.
 */
export function assertRequiredEnv(env: NodeJS.ProcessEnv = process.env) {
  const missing = ["DATABASE_URL", ...SECRETS].filter((key) => !env[key]);
  if (missing.length) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}. ` +
        "Copy backend/.env.example to backend/.env and fill them in.",
    );
  }
  const isPlaceholder = (key: string) => env[key].toLowerCase().startsWith("change-me");
  const placeholders = SECRETS.filter(isPlaceholder);
  const short = SECRETS.filter((key) => !isPlaceholder(key) && env[key].length < 32);
  if (env.JWT_SECRET_KEY === env.JWT_REFRESH_TOKEN) {
    throw new Error("JWT_SECRET_KEY and JWT_REFRESH_TOKEN must be different values.");
  }
  if (placeholders.length) {
    throw new Error(
      `${placeholders.join(" and ")} still ${placeholders.length > 1 ? "have" : "has"} the example value. ` +
        "Set them to long random strings, e.g. the output of `openssl rand -hex 32`.",
    );
  }
  if (short.length) {
    throw new Error(
      `${short.join(" and ")} must be at least 32 characters. ` +
        "Use a long random string, e.g. the output of `openssl rand -hex 32`.",
    );
  }
}

/** The port to listen on: PORT when it is a valid port, else 3000 (with a warning). */
export function resolvePort(raw: string | undefined): { port: number; warning?: string } {
  const parsed = Number(raw);
  if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) return { port: parsed };
  return { port: 3000, warning: raw ? `PORT=${raw} is not a valid port; using 3000` : undefined };
}

/** CORS origins from CORS_ORIGIN (comma-separated); any origin when unset. */
export function corsOrigins(raw: string | undefined): string[] | true {
  return raw ? raw.split(",").map((o) => o.trim()).filter(Boolean) : true;
}

/** Applies the global pipes, filters, CORS and API docs (shared by main.ts and the e2e tests). */
export function configureApp(app: INestApplication) {
  app.enableCors({ origin: corsOrigins(process.env.CORS_ORIGIN) });
  app.useGlobalPipes(new ObjectIdCasePipe(), new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new PrismaExceptionFilter(app.getHttpAdapter()));
  app.enableShutdownHooks();

  const config = new DocumentBuilder()
    .setTitle("COMPART API")
    .setDescription("API for COMPART, a pairwise-comparison survey tool for ranking tasks by difficulty.")
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  SwaggerModule.setup("docs", app, SwaggerModule.createDocument(app, config));

  // Read the settings once now so invalid values are reported at startup.
  void [
    appConfig.defaultPairsPerSurvey,
    appConfig.defaultClasses,
    appConfig.defaultRankingAlgorithm,
    appConfig.uploadMaxBytes,
    appConfig.csvMaxRows,
  ];
  return app;
}
