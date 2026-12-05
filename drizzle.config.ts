import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./apps/api/src/db/schema.ts",
  out: "./apps/api/migrations",
  dialect: "sqlite",
  dbCredentials: {
    url: "file:./apps/api/.local.sqlite",
  },
});
