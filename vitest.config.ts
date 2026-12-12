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
            APP_MODE: "academy",
            ACADEMY_CONNECTOR_TOKEN: "vitest+only/academy=connector-token-32-characters",
            CONNECTOR_ENCRYPTION_KEY: "vitest-only-connector-encryption-key-32-chars",
            TEST_MIGRATIONS: JSON.stringify(testMigrations),
          },
        },
      },
    },
  },
});
