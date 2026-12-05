import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export { Prisma, PrismaClient } from "./generated/prisma/client";

/**
 * Prisma 7 uses the Rust-free query compiler with a driver adapter; there is no query-engine binary
 * at runtime. Only this package (and through it, apps/api) may construct a client.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
