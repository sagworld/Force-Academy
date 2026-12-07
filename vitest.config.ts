import {
  defineWorkersConfig,
  readD1Migrations,
} from "@cloudflare/vitest-pool-workers/config";

const testMigrations = await readD1Migrations("./apps/api/migrations");

export default defineWorkersConfig({
  test: {
    include: ["apps/api/test/**/*.test.ts", "shared/**/*.test.{js,ts}"],
    maxWorkers: 2,
    testTimeout: 30_000,
    poolOptions: {
      workers: {
        wrangler: {
          configPath: "./apps/api/wrangler.jsonc",
          environment: "production",
        },
        miniflare: {
          bindings: {
            TEST_ROUTES: "true",
            PEPPER: "vitest-only-pepper",
            TEST_MIGRATIONS: JSON.stringify(testMigrations),
          },
        },
      },
    },
  },
});
