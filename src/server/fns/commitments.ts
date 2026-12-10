import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { fail } from '../../lib/errors'
import { COMMITMENT_FUNDS, parseAmountToCentavos } from '../../lib/money'
import { amountTextSchema, uuidSchema } from '../../lib/validators'
import { writeAudit } from '../audit'
import { db } from '../db'
import { user } from '../db/auth-schema'
import { commitments, ledgerEntries } from '../db/schema'
import { adminOnly, memberOnly } from '../guards'

/** Paid so far = sum of this commitment's ledger rows. Derived, so it can never drift. */
const paidSql = sql<number>`coalesce(sum(${ledgerEntries.amount}), 0)`.mapWith(Number)

/** The columns a member may see. No internal ids (recordedBy, idempotencyKey). */
export const publicEntryColumns = {
  id: ledgerEntries.id,
  fund: ledgerEntries.fund,
  kind: ledgerEntries.kind,
  amount: ledgerEntries.amount,
  method: ledgerEntries.method,
  reference: ledgerEntries.reference,
  note: ledgerEntries.note,
  receivedOn: ledgerEntries.receivedOn,
  createdAt: ledgerEntries.createdAt,
}

export const myCommitmentsFn = createServerFn({ method: 'GET' })
  .middleware([memberOnly])
  .handler(async ({ context }) => {
    const rows = await db
      .select({
        id: commitments.id,
        fund: commitments.fund,
        title: commitments.title,
        targetAmount: commitments.targetAmount,
        paid: paidSql,
      })
      .from(commitments)
      .leftJoin(ledgerEntries, eq(ledgerEntries.commitmentId, commitments.id))
      .where(eq(commitments.memberId, context.user.id))
      .groupBy(commitments.id)
      .orderBy(desc(commitments.createdAt))
    return rows.map((r) => ({ ...r, remaining: r.targetAmount - r.paid }))
  })

export const commitmentDetailFn = createServerFn({ method: 'GET' })
  .middleware([memberOnly])
  .validator(z.object({ id: uuidSchema }))
  .handler(async ({ data, context }) => {
    // Scoped by memberId: someone else's id looks exactly like a missing one (no IDOR).
    const [c] = await db
      .select()
      .from(commitments)
      .where(and(eq(commitments.id, data.id), eq(commitments.memberId, context.user.id)))
    if (!c) fail('We could not find that commitment.')
    const entries = await db
      .select(publicEntryColumns)
      .from(ledgerEntries)
      .where(eq(ledgerEntries.commitmentId, c.id))
      .orderBy(desc(ledgerEntries.receivedOn), desc(ledgerEntries.createdAt))
    const paid = entries.reduce((s, e) => s + e.amount, 0)
    return {
      id: c.id,
      fund: c.fund,
      title: c.title,
      targetAmount: c.targetAmount,
      paid,
      remaining: c.targetAmount - paid,
      entries: entries.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    }
  })

/* ------------------------------ treasurer ------------------------------ */

export const adminCommitmentsFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .handler(async () => {
    const rows = await db
      .select({
        id: commitments.id,
        fund: commitments.fund,
        title: commitments.title,
        targetAmount: commitments.targetAmount,
        memberId: commitments.memberId,
        memberName: user.name,
        username: user.username,
        paid: paidSql,
      })
      .from(commitments)
      .innerJoin(user, eq(user.id, commitments.memberId))
      .leftJoin(ledgerEntries, eq(ledgerEntries.commitmentId, commitments.id))
      .groupBy(commitments.id, user.id)
      .orderBy(desc(commitments.createdAt))
      .limit(500)
    return rows.map((r) => ({ ...r, remaining: r.targetAmount - r.paid }))
  })

/** Everything the gift/adjustment forms need: verified members and their open commitments. */
export const memberOptionsFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .handler(async () => {
    const members = await db
      .select({ id: user.id, name: user.name, username: user.username })
      .from(user)
      .where(and(eq(user.role, 'member'), eq(user.status, 'VERIFIED')))
      .orderBy(asc(user.name))
    const rows = await db
      .select({
        id: commitments.id,
        memberId: commitments.memberId,
        fund: commitments.fund,
        title: commitments.title,
        targetAmount: commitments.targetAmount,
        paid: paidSql,
      })
      .from(commitments)
      .leftJoin(ledgerEntries, eq(ledgerEntries.commitmentId, commitments.id))
      .groupBy(commitments.id)
    const byMember = new Map<string, Array<{ id: string; fund: string; title: string; remaining: number }>>()
    for (const r of rows) {
      const list = byMember.get(r.memberId) ?? []
      list.push({ id: r.id, fund: r.fund, title: r.title, remaining: r.targetAmount - r.paid })
      byMember.set(r.memberId, list)
    }
    return members.map((m) => ({ ...m, commitments: byMember.get(m.id) ?? [] }))
  })

const assignSchema = z
  .object({
    scope: z.enum(['ALL', 'SELECTED']),
    memberIds: z.array(z.string().min(1)).max(500),
    fund: z.enum(COMMITMENT_FUNDS),
    title: z.string().trim().min(2, 'Give the commitment a name').max(80),
    amount: amountTextSchema,
  })
  .refine((v) => v.scope === 'ALL' || v.memberIds.length > 0, {
    path: ['memberIds'],
    message: 'Choose at least one member',
  })

export const assignCommitmentFn = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(assignSchema)
  .handler(async ({ data, context }) => {
    const target = parseAmountToCentavos(data.amount)
    if (target === null || target <= 0) fail('Enter a valid target amount.')

    return db.transaction(async (tx) => {
      // Only verified members can be assigned a commitment, whatever ids the browser sent.
      const memberFilter = [eq(user.role, 'member'), eq(user.status, 'VERIFIED')]
      if (data.scope === 'SELECTED') memberFilter.push(inArray(user.id, data.memberIds))
      const members = await tx.select({ id: user.id }).from(user).where(and(...memberFilter))
      if (data.scope === 'SELECTED' && members.length !== new Set(data.memberIds).size) {
        fail('One or more selected members are not verified.')
      }
      if (members.length === 0) fail('There are no verified members to assign to yet.')

      const inserted = await tx
        .insert(commitments)
        .values(
          members.map((m) => ({
            memberId: m.id,
            fund: data.fund,
            title: data.title,
            targetAmount: target,
            createdBy: context.user.id,
          })),
        )
        .onConflictDoNothing({ target: [commitments.memberId, commitments.fund, commitments.title] })
        .returning({ id: commitments.id })

      const created = inserted.length
      const skipped = members.length - created
      await writeAudit(tx, {
        actorId: context.user.id,
        action: 'commitment.assigned',
        targetType: 'commitment',
        metadata: {
          scope: data.scope,
          fund: data.fund,
          title: data.title,
          targetAmount: target,
          created,
          skippedAlreadyAssigned: skipped,
        },
      })
      return { created, skipped }
    })
  })
