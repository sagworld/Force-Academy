import { expect } from "vitest";

export type MatrixRole = "unauthenticated" | "admin" | "teacher" | "student";

export interface MatrixActor {
  role: MatrixRole;
  userId?: string;
  loginId?: string;
  cookie?: string;
}

export type RoleMatrixStatuses = Record<MatrixRole, number>;

export async function expectRoleMatrix(
  actors: MatrixActor[],
  expected: RoleMatrixStatuses,
  request: (actor: MatrixActor) => Promise<Response>,
): Promise<void> {
  for (const actor of actors) {
    const response = await request(actor);
    expect(response.status, `${actor.role} response`).toBe(expected[actor.role]);
  }
}
