import type { Db } from './db'
import { auditLogs, type AuditMetadata } from './db/schema'

type Writer = Pick<Db, 'insert'>

/** Call inside the same transaction as the change, so a change can never exist without its audit row. */
export async function writeAudit(
  tx: Writer,
  e: { actorId: string; action: string; targetType: string; targetId?: string; metadata?: AuditMetadata },
) {
  await tx.insert(auditLogs).values({
    actorId: e.actorId,
    action: e.action,
    targetType: e.targetType,
    targetId: e.targetId,
    metadata: e.metadata ?? {},
  })
}
