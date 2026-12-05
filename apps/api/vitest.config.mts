import { defineConfig } from "vitest/config";

// Fast suite (default): auth/tenancy e2e on in-memory or Prisma persistence.
// Integration suite (TEST_PERSISTENCE=prisma): additionally runs test/domain/** which needs PostgreSQL,
// Redis and the analytics service (TEST_ANALYTICS_URL).
const integration = process.env["TEST_PERSISTENCE"] === "prisma";

export default defineConfig({
  test: {
    globals: true,
    include: ["test/**/*.test.ts"],
    exclude: integration ? [] : ["test/domain/**"],
    // e2e suites share one Redis DB and (in prisma mode) one database: run files serially.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
