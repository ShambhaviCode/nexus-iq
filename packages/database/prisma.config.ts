import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Prisma 7 configuration. Prisma no longer reads the datasource URL from schema.prisma or loads .env itself.
 * DATABASE_URL is required for migrate/db commands; `prisma generate` does not connect, so an empty URL is
 * acceptable there (Prisma only requires the property to be a string).
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
