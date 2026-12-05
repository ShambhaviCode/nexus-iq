import "./observability/instrument";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";
import { AppModule } from "./app.module";
import { ConfigValidationError, loadConfig } from "./config/env.schema";
import { PrismaPersistenceModule } from "./infrastructure/prisma/prisma-persistence.module";

/** Standalone ingestion worker (no HTTP). Run with WORKER_ENABLED=false on the API instances. */
async function bootstrap(): Promise<void> {
  let config;
  try {
    config = loadConfig({ ...process.env, WORKER_ENABLED: "true" });
  } catch (err) {
    if (err instanceof ConfigValidationError) {
      process.stderr.write(`${err.message}\n`);
      process.exit(1);
    }
    throw err;
  }
  const app = await NestFactory.createApplicationContext(AppModule.register(config, PrismaPersistenceModule), { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  app.get(Logger).log("Nexus ingestion worker running");
}

void bootstrap();
