import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { fail } from '../../lib/errors'
import { formatPHP, FUND_LABELS, parseAmountToCentavos } from '../../lib/money'
import { todayYmd } from '../../lib/format'
import { monthBounds } from '../../lib/schedule'
import { amountTextSchema, createCommitmentSchema, uuidSchema } from '../../lib/validators'
import { writeAudit } from '../audit'
import { db } from '../db'
import { user } from '../db/auth-schema'
import { commitmentMembers, commitments, ledgerEntries } from '../db/schema'
import { adminOnly, memberOnly } from '../guards'

/** The ledger rows that belong to one member's slice of a commitment. */
const slice = and(
  eq(ledgerEntries.commitmentId, commitmentMembers.commitmentId),
  eq(ledgerEntries.memberId, commitmentMembers.memberId),
)
/** Paid so far, derived from the ledger so it can never drift. */
const paidSql = sql<number>`coalesce(sum(${ledgerEntries.amount}), 0)`.mapWith(Number)
const monthPaidSql = (m: { start: string; next: string }) =>
  sql<number>`coalesce(sum(case when ${ledgerEntries.receivedOn} >= ${m.start}::date and ${ledgerEntries.receivedOn} < ${m.next}::date then ${ledgerEntries.amount} else 0 end), 0)`.mapWith(
    Number,
  )

/** The columns a member may see. No internal ids (recordedBy, idempotencyKey). */
export const publicEntryColumns = {
  id: ledgerEntries.id,
  fund: ledgerEntries.fund,
  kind: ledgerEntries.kind,
  amount: ledgerEntries.amount,
  method: ledgerEntries.method,
  reference: ledgerEntries.reference,
  givenTo: ledgerEntries.givenTo,
  note: ledgerEntries.note,
  receivedOn: ledgerEntries.receivedOn,
  createdAt: ledgerEntries.createdAt,
}

const commitmentColumns = {
  id: commitments.id,
  type: commitments.type,
  name: commitments.name,
  schedule: commitments.schedule,
  startDate: commitments.startDate,
  endDate: commitments.endDate,
}

/* -------------------------------- member -------------------------------- */

export const myCommitmentsFn = createServerFn({ method: 'GET' })
  .middleware([memberOnly])
  .handler(async ({ context }) => {
    const month = monthBounds(todayYmd())
    const rows = await db
      .select({
        ...commitmentColumns,
        targetAmount: commitmentMembers.targetAmount,
        paid: paidSql,
        monthPaid: monthPaidSql(month),
      })
      .from(commitmentMembers)
      .innerJoin(commitments, eq(commitments.id, commitmentMembers.commitmentId))
      .leftJoin(ledgerEntries, slice)
      .where(eq(commitmentMembers.memberId, context.user.id))
      .groupBy(commitments.id, commitmentMembers.commitmentId, commitmentMembers.memberId)
      .orderBy(desc(commitments.createdAt))
    return rows.map((r) => ({
      ...r,
      remaining: r.schedule === 'PERIOD' && r.targetAmount !== null ? r.targetAmount - r.paid : null,
    }))
  })

export const commitmentDetailFn = createServerFn({ method: 'GET' })
  .middleware([memberOnly])
  .validator(z.object({ id: uuidSchema }))
  .handler(async ({ data, context }) => {
    // Scoped to this member's own assignment: someone else's id looks exactly like a missing one (no IDOR).
    const [c] = await db
      .select({ ...commitmentColumns, targetAmount: commitmentMembers.targetAmount })
      .from(commitmentMembers)
      .innerJoin(commitments, eq(commitments.id, commitmentMembers.commitmentId))
      .where(and(eq(commitmentMembers.commitmentId, data.id), eq(commitmentMembers.memberId, context.user.id)))
    if (!c) fail('We could not find that commitment.')
    const entries = await db
      .select(publicEntryColumns)
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.commitmentId, c.id), eq(ledgerEntries.memberId, context.user.id)))
      .orderBy(desc(ledgerEntries.receivedOn), desc(ledgerEntries.createdAt))
    const paid = entries.reduce((s, e) => s + e.amount, 0)
    const month = monthBounds(todayYmd())
    const monthPaid = entries
      .filter((e) => e.receivedOn >= month.start && e.receivedOn < month.next)
      .reduce((s, e) => s + e.amount, 0)
    return {
      ...c,
      paid,
      monthPaid,
      remaining: c.schedule === 'PERIOD' && c.targetAmount !== null ? c.targetAmount - paid : null,
      entries: entries.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    }
  })

/* ------------------------------- treasurer ------------------------------- */

/** One row per commitment, with how far along the amount-setting and the giving is. */
export const adminCommitmentsFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .handler(async () => {
    const list = await db.select(commitmentColumns).from(commitments).orderBy(desc(commitments.createdAt)).limit(200)
    // Two separate aggregates: joining them in one query would multiply the sums.
    const assignments = await db
      .select({
        commitmentId: commitmentMembers.commitmentId,
        assigned: sql<number>`count(*)`.mapWith(Number),
        withAmount: sql<number>`count(${commitmentMembers.targetAmount})`.mapWith(Number),
      })
      .from(commitmentMembers)
      .groupBy(commitmentMembers.commitmentId)
    const paid = await db
      .select({ commitmentId: ledgerEntries.commitmentId, totalPaid: paidSql })
      .from(ledgerEntries)
      .where(sql`${ledgerEntries.commitmentId} is not null`)
      .groupBy(ledgerEntries.commitmentId)
    const a = new Map(assignments.map((r) => [r.commitmentId, r]))
    const p = new Map(paid.map((r) => [r.commitmentId, r.totalPaid]))
    return list.map((c) => ({
      ...c,
      assigned: a.get(c.id)?.assigned ?? 0,
      withAmount: a.get(c.id)?.withAmount ?? 0,
      totalPaid: p.get(c.id) ?? 0,
    }))
  })

/** The members on one commitment, each with their own amount and what they have paid. */
export const commitmentAssignmentsFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(z.object({ commitmentId: uuidSchema }))
  .handler(async ({ data }) => {
    const month = monthBounds(todayYmd())
    return db
      .select({
        memberId: commitmentMembers.memberId,
        name: user.name,
        username: user.username,
        targetAmount: commitmentMembers.targetAmount,
        paid: paidSql,
        monthPaid: monthPaidSql(month),
      })
      .from(commitmentMembers)
      .innerJoin(user, eq(user.id, commitmentMembers.memberId))
      .leftJoin(ledgerEntries, slice)
      .where(eq(commitmentMembers.commitmentId, data.commitmentId))
      .groupBy(commitmentMembers.commitmentId, commitmentMembers.memberId, user.id)
      .orderBy(asc(user.name))
  })

/** Verified members, each with the commitments that already have an amount (so a payment can be recorded). */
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
        memberId: commitmentMembers.memberId,
        commitmentId: commitments.id,
        name: commitments.name,
        type: commitments.type,
        schedule: commitments.schedule,
        targetAmount: commitmentMembers.targetAmount,
        paid: paidSql,
        monthPaid: monthPaidSql(monthBounds(todayYmd())),
      })
      .from(commitmentMembers)
      .innerJoin(commitments, eq(commitments.id, commitmentMembers.commitmentId))
      .leftJoin(ledgerEntries, slice)
      .where(sql`${commitmentMembers.targetAmount} is not null`)
      .groupBy(commitments.id, commitmentMembers.commitmentId, commitmentMembers.memberId)
      .orderBy(desc(commitments.createdAt))
    type Opt = {
      id: string
      name: string
      type: string
      schedule: 'MONTHLY' | 'PERIOD'
      targetAmount: number
      paid: number
      monthPaid: number
      remaining: number | null
    }
    const byMember = new Map<string, Opt[]>()
    for (const r of rows) {
      const list = byMember.get(r.memberId) ?? []
      list.push({
        id: r.commitmentId,
        name: r.name,
        type: r.type,
        schedule: r.schedule,
        targetAmount: r.targetAmount ?? 0,
        paid: r.paid,
        monthPaid: r.monthPaid,
        remaining: r.schedule === 'PERIOD' && r.targetAmount !== null ? r.targetAmount - r.paid : null,
      })
      byMember.set(r.memberId, list)
    }
    return members.map((m) => ({ ...m, commitments: byMember.get(m.id) ?? [] }))
  })

/** Step 1: create the commitment and choose who it is for. No amounts yet. */
export const createCommitmentFn = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(createCommitmentSchema)
  .handler(async ({ data, context }) => {
    const name = data.name || FUND_LABELS[data.type]
    return db.transaction(async (tx) => {
      const memberFilter = [eq(user.role, 'member'), eq(user.status, 'VERIFIED')]
      if (data.scope === 'SELECTED') memberFilter.push(inArray(user.id, data.memberIds))
      const members = await tx.select({ id: user.id }).from(user).where(and(...memberFilter))
      if (data.scope === 'SELECTED' && members.length !== new Set(data.memberIds).size) {
        fail('One or more selected members are not verified.')
      }
      if (members.length === 0) fail('There are no verified members to assign this to yet.')

      const [dup] = await tx
        .select({ id: commitments.id })
        .from(commitments)
        .where(and(eq(commitments.type, data.type), eq(commitments.name, name), eq(commitments.startDate, data.startDate)))
      if (dup) fail(`"${name}" already exists with that start date. Open it below to manage amounts.`)

      const [c] = await tx
        .insert(commitments)
        .values({
          type: data.type,
          name,
          schedule: data.schedule,
          startDate: data.startDate,
          endDate: data.endDate,
          createdBy: context.user.id,
        })
        .returning({ id: commitments.id })
      if (!c) fail('Could not create the commitment.')
      await tx.insert(commitmentMembers).values(members.map((m) => ({ commitmentId: c.id, memberId: m.id })))

      await writeAudit(tx, {
        actorId: context.user.id,
        action: 'commitment.created',
        targetType: 'commitment',
        targetId: c.id,
        metadata: {
          type: data.type,
          name,
          schedule: data.schedule,
          startDate: data.startDate,
          endDate: data.endDate,
          members: members.length,
        },
      })
      return { id: c.id, name, members: members.length }
    })
  })

/** Later signups who get verified after a commitment was created can be added to it. */
export const addMembersToCommitmentFn = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(z.object({ commitmentId: uuidSchema, memberIds: z.array(z.string().min(1)).min(1).max(500) }))
  .handler(async ({ data, context }) => {
    return db.transaction(async (tx) => {
      const [c] = await tx.select({ id: commitments.id, name: commitments.name }).from(commitments).where(eq(commitments.id, data.commitmentId))
      if (!c) fail('We could not find that commitment.')
      const ids = [...new Set(data.memberIds)]
      const members = await tx
        .select({ id: user.id })
        .from(user)
        .where(and(eq(user.role, 'member'), eq(user.status, 'VERIFIED'), inArray(user.id, ids)))
      if (members.length !== ids.length) fail('One or more selected members are not verified.')
      const inserted = await tx
        .insert(commitmentMembers)
        .values(members.map((m) => ({ commitmentId: c.id, memberId: m.id })))
        .onConflictDoNothing()
        .returning({ memberId: commitmentMembers.memberId })
      await writeAudit(tx, {
        actorId: context.user.id,
        action: 'commitment.members_added',
        targetType: 'commitment',
        targetId: c.id,
        metadata: { name: c.name, added: inserted.length },
      })
      return { added: inserted.length }
    })
  })

/** Step 2: each member gets their own amount. Only changed rows are sent. */
export const setAmountsFn = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(
    z.object({
      commitmentId: uuidSchema,
      amounts: z.array(z.object({ memberId: z.string().min(1), amount: amountTextSchema })).min(1).max(500),
    }),
  )
  .handler(async ({ data, context }) => {
    const seen = new Set<string>()
    for (const a of data.amounts) {
      if (seen.has(a.memberId)) fail('A member appears twice in this list.')
      seen.add(a.memberId)
    }
    return db.transaction(async (tx) => {
      const [c] = await tx
        .select({ id: commitments.id, name: commitments.name, schedule: commitments.schedule })
        .from(commitments)
        .where(eq(commitments.id, data.commitmentId))
      if (!c) fail('We could not find that commitment.')

      let set = 0
      let changed = 0
      for (const a of data.amounts) {
        const amount = parseAmountToCentavos(a.amount)
        if (amount === null || amount <= 0) fail('Enter a valid amount for every member you are saving.')
        const [row] = await tx
          .select({ targetAmount: commitmentMembers.targetAmount })
          .from(commitmentMembers)
          .where(and(eq(commitmentMembers.commitmentId, c.id), eq(commitmentMembers.memberId, a.memberId)))
          .for('update')
        if (!row) fail('One of those members is not on this commitment.')
        if (row.targetAmount === amount) continue

        if (c.schedule === 'PERIOD' && row.targetAmount !== null) {
          // Never set a total below what has already been paid.
          const [p] = await tx
            .select({ paid: sql<number>`coalesce(sum(${ledgerEntries.amount}), 0)`.mapWith(Number) })
            .from(ledgerEntries)
            .where(and(eq(ledgerEntries.commitmentId, c.id), eq(ledgerEntries.memberId, a.memberId)))
          if (amount < (p?.paid ?? 0)) fail(`An amount cannot be lower than what is already paid (${formatPHP(p?.paid ?? 0)}).`)
        }
        await tx
          .update(commitmentMembers)
          .set({ targetAmount: amount, updatedAt: new Date() })
          .where(and(eq(commitmentMembers.commitmentId, c.id), eq(commitmentMembers.memberId, a.memberId)))
        if (row.targetAmount === null) set++
        else changed++
        await writeAudit(tx, {
          actorId: context.user.id,
          action: row.targetAmount === null ? 'commitment.amount_set' : 'commitment.amount_changed',
          targetType: 'commitment',
          targetId: c.id,
          metadata: { name: c.name, memberId: a.memberId, from: row.targetAmount, to: amount },
        })
      }
      return { set, changed }
    })
  })
