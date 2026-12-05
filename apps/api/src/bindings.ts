export interface WorkerBindings {
  DB: D1Database;
  FILES: R2Bucket;
  ASSETS: Fetcher;
  APP_ENV: "staging" | "production";
  APP_ORIGIN: string;
  TIMEZONE: string;
  PEPPER?: string;
  TEST_ROUTES?: string;
}

export type AppEnvironment = {
  Bindings: WorkerBindings;
  Variables: {
    requestId: string;
    user?: AuthenticatedUser;
    sessionId?: string;
  };
};

export interface AuthenticatedUser {
  id: string;
  role: "admin" | "teacher" | "student";
  loginId: string;
  name: string;
  mustChangePassword: boolean;
  status: "active" | "disabled";
  studentId: string | null;
  trainerId: string | null;
}
