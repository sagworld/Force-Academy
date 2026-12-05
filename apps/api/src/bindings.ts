export interface WorkerBindings {
  DB: D1Database;
  FILES: R2Bucket;
  ASSETS: Fetcher;
  APP_ENV: "staging" | "production";
  APP_ORIGIN: string;
  TIMEZONE: string;
  ENABLE_BENCH?: string;
  PEPPER?: string;
  TEST_ROUTES?: string;
}

export type AppEnvironment = {
  Bindings: WorkerBindings;
  Variables: {
    requestId: string;
  };
};
