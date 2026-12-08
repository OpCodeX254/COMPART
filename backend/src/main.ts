import "dotenv/config";
import { appConfig } from "./app-config/app-config";
import { ObjectIdCasePipe } from "./common/object-id-case.pipe";
import { PrismaExceptionFilter } from "./common/prisma-exception.filter";
import { Logger, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";

function assertRequiredEnv() {
  const missing = ["DATABASE_URL", "JWT_SECRET_KEY", "JWT_REFRESH_TOKEN"].filter(
    (key) => !process.env[key],
  );
  if (missing.length) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}. ` +
        "Copy backend/.env.example to backend/.env and fill them in.",
    );
  }
  const placeholders = ["JWT_SECRET_KEY", "JWT_REFRESH_TOKEN"].filter((key) =>
    process.env[key].toLowerCase().startsWith("change-me"),
  );
  const short = ["JWT_SECRET_KEY", "JWT_REFRESH_TOKEN"].filter(
    (key) => !process.env[key].toLowerCase().startsWith("change-me") && process.env[key].length < 32,
  );
  if (process.env.JWT_SECRET_KEY === process.env.JWT_REFRESH_TOKEN) {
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

async function bootstrap() {
  assertRequiredEnv();

  const app = await NestFactory.create(AppModule);

  const corsOrigin = process.env.CORS_ORIGIN;
  app.enableCors({
    origin: corsOrigin ? corsOrigin.split(",").map((o) => o.trim()) : true,
  });

  app.useGlobalPipes(
    new ObjectIdCasePipe(),
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new PrismaExceptionFilter(app.getHttpAdapter()));
  app.enableShutdownHooks();

  const config = new DocumentBuilder()
    .setTitle("COMPART API")
    .setDescription(
      "API for COMPART, a pairwise-comparison survey tool for ranking tasks by difficulty.",
    )
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("docs", app, document);

  // Read the settings once now so invalid values are reported at startup.
  void [appConfig.defaultPairsPerSurvey, appConfig.defaultClasses, appConfig.defaultRankingAlgorithm, appConfig.uploadMaxBytes, appConfig.csvMaxRows];

  const rawPort = process.env.PORT;
  const parsedPort = Number(rawPort);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 3000;
  if (rawPort && port !== parsedPort) {
    Logger.warn(`PORT=${rawPort} is not a valid port; using 3000`, "Bootstrap");
  }
  // HOST defaults to all interfaces so the API is reachable from other
  // machines and from Docker. Use HOST=127.0.0.1 to keep it local only.
  await app.listen(port, process.env.HOST || "0.0.0.0");
  Logger.log(`API listening on port ${port} (Swagger UI at /docs)`, "Bootstrap");
}
bootstrap();
