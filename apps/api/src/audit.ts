import { prefixedUlid } from "../../../shared/ids.js";

export interface AuditEntry {
  actorUserId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  details?: Record<string, unknown>;
  ip: string | null;
  at?: string;
}

export function auditInsertStatement(database: D1Database, entry: AuditEntry) {
  const at = entry.at ?? new Date().toISOString();
  return database
    .prepare(
      `INSERT INTO audit_log
        (id, actor_user_id, action, entity, entity_id, details, ip, at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      prefixedUlid("aud"),
      entry.actorUserId,
      entry.action,
      entry.entity,
      entry.entityId,
      JSON.stringify(entry.details ?? {}),
      entry.ip,
      at,
      at,
      at,
    );
}

export async function writeAudit(database: D1Database, entry: AuditEntry): Promise<void> {
  await auditInsertStatement(database, entry).run();
}
