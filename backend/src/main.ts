import "dotenv/config";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { assertRequiredEnv, configureApp, resolvePort } from "./app.setup";

async function bootstrap() {
  assertRequiredEnv();

  const app = configureApp(await NestFactory.create(AppModule));

  const { port, warning } = resolvePort(process.env.PORT);
  if (warning) Logger.warn(warning, "Bootstrap");
  // HOST defaults to all interfaces so the API is reachable from other
  // machines and from Docker. Use HOST=127.0.0.1 to keep it local only.
  await app.listen(port, process.env.HOST || "0.0.0.0");
  Logger.log(`API listening on port ${port} (Swagger UI at /docs)`, "Bootstrap");
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
