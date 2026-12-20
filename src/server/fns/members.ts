import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { fail } from '../../lib/errors'
import { MEMBER_STATUSES, passwordSchema } from '../../lib/validators'
import { writeAudit } from '../audit'
import { auth } from '../auth'
import { db } from '../db'
import { user } from '../db/auth-schema'
import { adminOnly } from '../guards'

export const listMembersFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(z.object({ status: z.enum(MEMBER_STATUSES) }))
  .handler(async ({ data }) => {
    const rows = await db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        status: user.status,
        createdAt: user.createdAt,
      })
      .from(user)
      .where(and(eq(user.role, 'member'), eq(user.status, data.status)))
      .orderBy(data.status === 'PENDING' ? asc(user.createdAt) : desc(user.createdAt))
      .limit(500)
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))
  })

/** Counts for the tab badges. */
export const memberCountsFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .handler(async () => {
    const rows = await db
      .select({ status: user.status, id: user.id })
      .from(user)
      .where(eq(user.role, 'member'))
    const counts: Record<string, number> = { PENDING: 0, VERIFIED: 0, REJECTED: 0 }
    for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1
    return counts as Record<'PENDING' | 'VERIFIED' | 'REJECTED', number>
  })

// Allowed moves: PENDING -> VERIFIED | REJECTED, and REJECTED -> PENDING (lets a declined person re-apply).
const ALLOWED_FROM = {
  VERIFIED: ['PENDING'],
  REJECTED: ['PENDING'],
  PENDING: ['REJECTED'],
} as const

export const reviewMemberFn = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(z.object({ userId: z.string().min(1), decision: z.enum(MEMBER_STATUSES) }))
  .handler(async ({ data, context }) => {
    await db.transaction(async (tx) => {
      const [target] = await tx
        .select({ id: user.id, status: user.status, role: user.role, username: user.username })
        .from(user)
        .where(eq(user.id, data.userId))
        .for('update')
      if (!target || target.role !== 'member') fail('That member no longer exists.')
      const allowedFrom: readonly string[] = ALLOWED_FROM[data.decision]
      if (!allowedFrom.includes(target.status)) {
        fail('This signup was already reviewed. Refresh the list to see its current status.')
      }
      await tx.update(user).set({ status: data.decision }).where(eq(user.id, data.userId))
      await writeAudit(tx, {
        actorId: context.user.id,
        action: `member.${data.decision.toLowerCase()}`,
        targetType: 'user',
        targetId: data.userId,
        metadata: { username: target.username, from: target.status, to: data.decision },
      })
    })
    return { ok: true as const }
  })

/**
 * Members registered with a hidden email, so "forgot password" by email cannot work.
 * Instead the treasurer sets a temporary password in person; all old sessions are revoked.
 */
export const resetMemberPasswordFn = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(z.object({ userId: z.string().min(1), newPassword: passwordSchema }))
  .handler(async ({ data, context }) => {
    const [target] = await db
      .select({ id: user.id, role: user.role, username: user.username })
      .from(user)
      .where(eq(user.id, data.userId))
    if (!target || target.role !== 'member') fail('That member no longer exists.')
    const headers = getRequestHeaders()
    await auth.api.setUserPassword({ body: { userId: data.userId, newPassword: data.newPassword }, headers })
    await auth.api.revokeUserSessions({ body: { userId: data.userId }, headers })
    await writeAudit(db, {
      actorId: context.user.id,
      action: 'member.password_reset',
      targetType: 'user',
      targetId: data.userId,
      metadata: { username: target.username },
    })
    return { ok: true as const }
  })

/**
 * Backs the member autocomplete. Returns at most 8 verified members whose name or username matches;
 * with nothing typed it returns the first 8 alphabetically so the dropdown is useful on focus.
 */
export const searchMembersFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(z.object({ q: z.string().trim().max(60), hasCommitment: z.boolean().optional() }))
  .handler(async ({ data }) => {
    // Typed % and _ must match literally, not act as wildcards.
    const esc = data.q.replace(/[\\%_]/g, '\\$&')
    const conditions = [eq(user.role, 'member'), eq(user.status, 'VERIFIED')]
    if (data.q) conditions.push(or(ilike(user.name, `%${esc}%`), ilike(user.username, `%${esc}%`))!)
    if (data.hasCommitment) {
      conditions.push(
        sql`exists (select 1 from commitment_members cm where cm.member_id = ${user.id} and cm.target_amount is not null)`,
      )
    }
    return db
      .select({ id: user.id, name: user.name, username: user.username })
      .from(user)
      .where(and(...conditions))
      // Names that START with the text come first.
      .orderBy(desc(sql`${user.name} ilike ${esc + '%'}`), asc(user.name))
      .limit(8)
  })
