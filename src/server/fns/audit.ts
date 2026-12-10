import { createServerFn } from '@tanstack/react-start'
import { desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../db'
import { user } from '../db/auth-schema'
import { auditLogs } from '../db/schema'
import { adminOnly } from '../guards'

const PAGE_SIZE = 40

export const auditLogFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(z.object({ page: z.number().int().min(0).max(10_000) }))
  .handler(async ({ data }) => {
    const rows = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        targetType: auditLogs.targetType,
        metadata: auditLogs.metadata,
        createdAt: auditLogs.createdAt,
        actorName: user.name,
      })
      .from(auditLogs)
      .innerJoin(user, eq(user.id, auditLogs.actorId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(PAGE_SIZE + 1)
      .offset(data.page * PAGE_SIZE)
    return {
      rows: rows.slice(0, PAGE_SIZE).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      hasMore: rows.length > PAGE_SIZE,
    }
  })
