import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    globals: true,
    include: ["test/**/*.test.ts"],
    // e2e suites share one Redis DB and (in prisma mode) one database: run files serially.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
