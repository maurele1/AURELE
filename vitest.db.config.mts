import { defineConfig } from "vitest/config";

// Database tests. Need DATABASE_URL pointing at a disposable database with the
// migrations and supabase/seed.sql applied (see tests/db/README.md).
export default defineConfig({
  test: {
    include: ["tests/db/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
