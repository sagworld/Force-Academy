import { defineWorkersConfig } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig({
  test: {
    include: ["apps/api/test/**/*.test.ts", "shared/**/*.test.ts"],
    poolOptions: {
      workers: {
        wrangler: {
          configPath: "./apps/api/wrangler.jsonc",
          environment: "production",
        },
        miniflare: {
          bindings: {
            TEST_ROUTES: "true",
          },
        },
      },
    },
  },
});
