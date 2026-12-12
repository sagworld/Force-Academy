export interface WorkerBindings {
  DB: D1Database;
  FILES: R2Bucket;
  ASSETS: Fetcher;
  APP_ENV: "local" | "staging" | "production";
  APP_ORIGIN: string;
  TIMEZONE: string;
  PEPPER: string;
  APP_MODE?: "academy" | "prime";
  ACADEMY_CONNECTOR_TOKEN?: string;
  CONNECTOR_ENCRYPTION_KEY?: string;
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
  role: "admin" | "teacher" | "student" | "prime";
  loginId: string;
  name: string;
  mustChangePassword: boolean;
  status: "active" | "disabled";
  studentId: string | null;
  trainerId: string | null;
}
