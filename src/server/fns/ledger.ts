import { createServerFn } from '@tanstack/react-start'
import { and, desc, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { fail } from '../../lib/errors'
import { todayYmd } from '../../lib/format'
import { COMMITMENT_TYPES, formatPHP, parseAmountToCentavos, SERVICE_LABELS, SERVICES } from '../../lib/money'
import { monthBounds } from '../../lib/schedule'
import {
  amountTextSchema,
  idempotencyKeySchema,
  optionalAmountTextSchema,
  signedAmountTextSchema,
  uuidSchema,
  ymdSchema,
} from '../../lib/validators'
import { writeAudit } from '../audit'
import { db, type Tx } from '../db'
import { user } from '../db/auth-schema'
import { commitmentMembers, commitments, ledgerEntries } from '../db/schema'
import { adminOnly, memberOnly } from '../guards'
import { publicEntryColumns } from './commitments'

const PAGE_SIZE = 25
const today = todayYmd // Manila calendar date, same as the forms and the monthly totals
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)

/** Locks one member's slice of a commitment so two simultaneous postings cannot both pass the balance check. */
async function lockAssignment(tx: Tx, commitmentId: string, memberId: string) {
  const [row] = await tx
    .select({
      targetAmount: commitmentMembers.targetAmount,
      type: commitments.type,
      name: commitments.name,
      schedule: commitments.schedule,
    })
    .from(commitmentMembers)
    .innerJoin(commitments, eq(commitments.id, commitmentMembers.commitmentId))
    .where(and(eq(commitmentMembers.commitmentId, commitmentId), eq(commitmentMembers.memberId, memberId)))
    .for('update', { of: commitmentMembers })
  return row
}

async function paidFor(tx: Tx, commitmentId: string, memberId: string) {
  const [row] = await tx
    .select({ paid: sql<number>`coalesce(sum(${ledgerEntries.amount}), 0)`.mapWith(Number) })
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.commitmentId, commitmentId), eq(ledgerEntries.memberId, memberId)))
  return row?.paid ?? 0
}

/** What was paid in the current calendar month (Manila), for monthly commitments. */
async function paidThisMonth(tx: Tx, commitmentId: string, memberId: string) {
  const m = monthBounds(todayYmd())
  const [row] = await tx
    .select({ paid: sql<number>`coalesce(sum(${ledgerEntries.amount}), 0)`.mapWith(Number) })
    .from(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.commitmentId, commitmentId),
        eq(ledgerEntries.memberId, memberId),
        sql`${ledgerEntries.receivedOn} >= ${m.start}::date and ${ledgerEntries.receivedOn} < ${m.next}::date`,
      ),
    )
  return row?.paid ?? 0
}

/** A retry or double-click re-sends the same key; return the original result instead of posting twice. */
async function findByKey(tx: Tx, key: string) {
  const [existing] = await tx.select({ id: ledgerEntries.id }).from(ledgerEntries).where(eq(ledgerEntries.idempotencyKey, key))
  return existing
}

/* ------------------- member gifts toward a commitment ------------------- */

const giftSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  memberId: z.string().min(1),
  commitmentId: uuidSchema,
  amount: amountTextSchema,
  method: z.enum(['CASH', 'CHECK', 'BANK_TRANSFER', 'OTHER']),
  reference: z.string().trim().max(60).optional(),
  givenTo: z.string().trim().max(100).optional(),
  receivedOn: ymdSchema,
  note: z.string().trim().max(300).optional(),
})

export const recordGiftFn = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(giftSchema)
  .handler(async ({ data, context }) => {
    const amount = parseAmountToCentavos(data.amount)
    if (amount === null || amount <= 0) fail('Enter a valid amount.')
    if (data.receivedOn > tomorrow()) fail('The received date cannot be in the future.')

    return db.transaction(async (tx) => {
      const dup = await findByKey(tx, data.idempotencyKey)
      if (dup) return { id: dup.id, duplicate: true as const }

      const [member] = await tx
        .select({ status: user.status, role: user.role })
        .from(user)
        .where(eq(user.id, data.memberId))
      if (!member || member.role !== 'member' || member.status !== 'VERIFIED') {
        fail('Gifts can only be recorded for verified members.')
      }

      const a = await lockAssignment(tx, data.commitmentId, data.memberId)
      // Same message for "no such commitment" and "not assigned to this member".
      if (!a) fail('That commitment is not assigned to this member.')
      if (a.targetAmount === null) fail("Set this member's amount on the Commitments page before recording a payment.")

      // A one-time period commitment has a fixed total, so it can't be overpaid. Monthly ones recur, so advance payments are fine.
      if (a.schedule === 'PERIOD') {
        const remaining = a.targetAmount - (await paidFor(tx, data.commitmentId, data.memberId))
        if (amount > remaining) {
          fail(
            remaining <= 0
              ? 'This commitment is already fully paid.'
              : `That is more than the remaining ${formatPHP(remaining)} for this commitment.`,
          )
        }
      }

      const [entry] = await tx
        .insert(ledgerEntries)
        .values({
          memberId: data.memberId,
          commitmentId: data.commitmentId,
          fund: a.type,
          kind: 'PAYMENT',
          amount,
          method: data.method,
          reference: data.reference || null,
          givenTo: data.givenTo || null,
          note: data.note || null,
          receivedOn: data.receivedOn,
          idempotencyKey: data.idempotencyKey,
          recordedBy: context.user.id,
        })
        .returning({ id: ledgerEntries.id })
      if (!entry) fail('Could not save the gift.')

      await writeAudit(tx, {
        actorId: context.user.id,
        action: 'ledger.gift_recorded',
        targetType: 'ledger_entry',
        targetId: entry.id,
        metadata: { memberId: data.memberId, commitment: a.name, amount, method: data.method, givenTo: data.givenTo || null },
      })
      return { id: entry.id, duplicate: false as const }
    })
  })

/* ------------- tithes and offerings (member or anonymous) ------------- */

const centsOf = (v: string) => (v.trim() === '' ? 0 : (parseAmountToCentavos(v) ?? 0))

const tithesOfferingsSchema = z
  .object({
    idempotencyKey: idempotencyKeySchema,
    /** null = general giving, e.g. dropped in anonymously. */
    memberId: z.string().min(1).nullable(),
    receivedOn: ymdSchema,
    note: z.string().trim().max(300).optional(),
    /** One line per service: Sunday morning + afternoon, or Wednesday, or a single line with no service. */
    lines: z
      .array(
        z.object({
          service: z.enum(SERVICES).nullable(),
          tithes: optionalAmountTextSchema,
          offerings: optionalAmountTextSchema,
        }),
      )
      .min(1)
      .max(2),
  })
  .superRefine((v, ctx) => {
    const services = v.lines.map((l) => l.service)
    if (new Set(services).size !== services.length || (v.lines.length > 1 && services.includes(null))) {
      ctx.addIssue({ code: 'custom', path: ['lines'], message: 'Each service can only be entered once' })
    }
    if (v.lines.reduce((sum, l) => sum + centsOf(l.tithes) + centsOf(l.offerings), 0) <= 0) {
      ctx.addIssue({ code: 'custom', path: ['lines'], message: 'Enter an amount for tithes, offerings, or both' })
    }
  })

export const recordTithesOfferingsFn = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(tithesOfferingsSchema)
  .handler(async ({ data, context }) => {
    if (data.receivedOn > tomorrow()) fail('The date cannot be in the future.')
    const parts = data.lines.flatMap((l) =>
      [
        { fund: 'TITHE' as const, amount: centsOf(l.tithes) },
        { fund: 'OFFERING' as const, amount: centsOf(l.offerings) },
      ]
        .filter((p) => p.amount > 0)
        .map((p) => ({ ...p, service: l.service })),
    )
    const keyOf = (p: (typeof parts)[number]) => `${data.idempotencyKey}:${p.service ?? 'NONE'}:${p.fund}`

    return db.transaction(async (tx) => {
      if (await findByKey(tx, keyOf(parts[0]!))) return { duplicate: true as const }

      let memberName: string | null = null
      if (data.memberId) {
        const [m] = await tx.select({ name: user.name, status: user.status, role: user.role }).from(user).where(eq(user.id, data.memberId))
        if (!m || m.role !== 'member' || m.status !== 'VERIFIED') fail('Tithes and offerings can only be recorded for verified members.')
        memberName = m.name
      }

      for (const p of parts) {
        if (!p.service) continue // with no service there is nothing to compare, so only the double-click guard applies
        // Stops entering the same service twice (for the same member, or for general giving).
        const [already] = await tx
          .select({ id: ledgerEntries.id })
          .from(ledgerEntries)
          .where(
            and(
              eq(ledgerEntries.fund, p.fund),
              eq(ledgerEntries.service, p.service),
              eq(ledgerEntries.receivedOn, data.receivedOn),
              eq(ledgerEntries.kind, 'PAYMENT'),
              data.memberId ? eq(ledgerEntries.memberId, data.memberId) : isNull(ledgerEntries.memberId),
              sql`not exists (select 1 from ledger_entries r where r.reverses_entry_id = ${ledgerEntries.id})`,
            ),
          )
          .limit(1)
        if (already) {
          fail(
            `${memberName ?? 'General giving'} already has ${p.fund === 'TITHE' ? 'tithes' : 'offerings'} recorded for the ${SERVICE_LABELS[p.service].toLowerCase()} on ${data.receivedOn}. ` +
              'If that entry was wrong, reverse it first; if there was more, enter one combined amount.',
          )
        }
      }

      const ids: string[] = []
      for (const p of parts) {
        const [entry] = await tx
          .insert(ledgerEntries)
          .values({
            memberId: data.memberId,
            commitmentId: null,
            fund: p.fund,
            kind: 'PAYMENT',
            amount: p.amount,
            service: p.service,
            note: data.note || null,
            receivedOn: data.receivedOn,
            idempotencyKey: keyOf(p),
            recordedBy: context.user.id,
          })
          .returning({ id: ledgerEntries.id })
        if (!entry) fail('Could not save the entry.')
        ids.push(entry.id)
      }

      await writeAudit(tx, {
        actorId: context.user.id,
        action: 'ledger.tithes_offerings_recorded',
        targetType: 'ledger_entry',
        targetId: ids[0],
        metadata: {
          member: memberName,
          memberId: data.memberId,
          anonymous: data.memberId === null,
          services: [...new Set(parts.map((p) => p.service ?? 'none'))].join(', '),
          receivedOn: data.receivedOn,
          tithes: parts.filter((p) => p.fund === 'TITHE').reduce((n, p) => n + p.amount, 0),
          offerings: parts.filter((p) => p.fund === 'OFFERING').reduce((n, p) => n + p.amount, 0),
        },
      })
      return { duplicate: false as const }
    })
  })

/* ---------------------------- adjustments ---------------------------- */

const adjustSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  commitmentId: uuidSchema,
  memberId: z.string().min(1),
  amount: signedAmountTextSchema,
  note: z.string().trim().min(5, 'Explain the reason (at least 5 characters)').max(300),
})

export const adjustBalanceFn = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(adjustSchema)
  .handler(async ({ data, context }) => {
    const amount = parseAmountToCentavos(data.amount, { allowNegative: true })
    if (amount === null || amount === 0) fail('Enter a valid, non-zero amount.')

    return db.transaction(async (tx) => {
      const dup = await findByKey(tx, data.idempotencyKey)
      if (dup) return { id: dup.id, duplicate: true as const }

      const a = await lockAssignment(tx, data.commitmentId, data.memberId)
      if (!a) fail('That commitment is not assigned to this member.')
      if (a.targetAmount === null) fail("Set this member's amount on the Commitments page first.")
      const paid = await paidFor(tx, data.commitmentId, data.memberId)

      // Once a commitment is paid in full it is closed to adjustments, and an adjustment can never push it past
      // what is owed. (Monthly commitments recur, so "owed" means what is still due this month.)
      const monthly = a.schedule === 'MONTHLY'
      const room = monthly
        ? a.targetAmount - (await paidThisMonth(tx, data.commitmentId, data.memberId))
        : a.targetAmount - paid
      if (room <= 0) {
        fail(
          `${monthly ? 'This month is already paid in full' : 'This commitment is already paid in full'}, so it can no longer be adjusted. ` +
            'If a payment was recorded by mistake, reverse that entry instead.',
        )
      }
      if (amount > room) fail(`That is more than the ${formatPHP(room)} ${monthly ? 'still due this month' : 'remaining balance'}.`)
      if (paid + amount < 0) fail(`That would make the amount paid negative (currently ${formatPHP(paid)}).`)

      const [entry] = await tx
        .insert(ledgerEntries)
        .values({
          memberId: data.memberId,
          commitmentId: data.commitmentId,
          fund: a.type,
          kind: 'ADJUSTMENT',
          amount,
          note: data.note,
          receivedOn: today(),
          idempotencyKey: data.idempotencyKey,
          recordedBy: context.user.id,
        })
        .returning({ id: ledgerEntries.id })
      if (!entry) fail('Could not save the adjustment.')

      await writeAudit(tx, {
        actorId: context.user.id,
        action: 'ledger.balance_adjusted',
        targetType: 'ledger_entry',
        targetId: entry.id,
        metadata: { memberId: data.memberId, commitment: a.name, amount, reason: data.note },
      })
      return { id: entry.id, duplicate: false as const }
    })
  })

/* ------------------------------ reversals ------------------------------ */

const reverseSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  entryId: uuidSchema,
  note: z.string().trim().min(5, 'Explain why this entry is being reversed').max(300),
})

/** Entries are never edited or deleted. A mistake is corrected by posting its exact opposite. */
export const reverseEntryFn = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(reverseSchema)
  .handler(async ({ data, context }) => {
    return db.transaction(async (tx) => {
      const dup = await findByKey(tx, data.idempotencyKey)
      if (dup) return { id: dup.id, duplicate: true as const }

      const [orig] = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.id, data.entryId))
      if (!orig) fail('We could not find that ledger entry.')
      if (orig.kind === 'REVERSAL') fail('A reversal cannot be reversed. Record a new entry instead.')

      const [already] = await tx
        .select({ id: ledgerEntries.id })
        .from(ledgerEntries)
        .where(eq(ledgerEntries.reversesEntryId, orig.id))
      if (already) fail('This entry has already been reversed.')

      if (orig.commitmentId && orig.memberId) {
        const a = await lockAssignment(tx, orig.commitmentId, orig.memberId)
        const paid = await paidFor(tx, orig.commitmentId, orig.memberId)
        if (paid - orig.amount < 0) fail('Reversing this would make the amount paid negative.')
        if (a?.schedule === 'PERIOD' && a.targetAmount !== null && paid - orig.amount > a.targetAmount) {
          fail('Reversing this would put the amount paid above what this commitment asks for.')
        }
      }

      const [entry] = await tx
        .insert(ledgerEntries)
        .values({
          memberId: orig.memberId,
          commitmentId: orig.commitmentId,
          fund: orig.fund,
          kind: 'REVERSAL',
          amount: -orig.amount,
          service: orig.service,
          note: data.note,
          receivedOn: today(),
          reversesEntryId: orig.id,
          idempotencyKey: data.idempotencyKey,
          recordedBy: context.user.id,
        })
        .returning({ id: ledgerEntries.id })
      if (!entry) fail('Could not save the reversal.')

      await writeAudit(tx, {
        actorId: context.user.id,
        action: 'ledger.entry_reversed',
        targetType: 'ledger_entry',
        targetId: entry.id,
        metadata: { reverses: orig.id, amount: -orig.amount, reason: data.note },
      })
      return { id: entry.id, duplicate: false as const }
    })
  })

/* ------------------------------- reading ------------------------------- */

export const myHistoryFn = createServerFn({ method: 'GET' })
  .middleware([memberOnly])
  .validator(z.object({ page: z.number().int().min(0).max(10_000), fund: z.enum(COMMITMENT_TYPES).optional() }))
  .handler(async ({ data, context }) => {
    // Only this member's own rows. General tithes/offerings have no member, so they can never appear here.
    const where = and(
      eq(ledgerEntries.memberId, context.user.id),
      notInArray(ledgerEntries.fund, ['TITHE', 'OFFERING']), // tithes and offerings have their own page
      data.fund ? eq(ledgerEntries.fund, data.fund) : undefined,
    )
    const rows = await db
      .select({ ...publicEntryColumns, commitmentTitle: commitments.name })
      .from(ledgerEntries)
      .leftJoin(commitments, eq(commitments.id, ledgerEntries.commitmentId))
      .where(where)
      .orderBy(desc(ledgerEntries.receivedOn), desc(ledgerEntries.createdAt))
      .limit(PAGE_SIZE + 1)
      .offset(data.page * PAGE_SIZE)
    return {
      rows: rows.slice(0, PAGE_SIZE).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      hasMore: rows.length > PAGE_SIZE,
    }
  })

/** The member's own tithes and offerings, plus this year's totals. Includes the treasurer's note. */
export const myTithesOfferingsFn = createServerFn({ method: 'GET' })
  .middleware([memberOnly])
  .validator(z.object({ page: z.number().int().min(0).max(10_000), fund: z.enum(['TITHE', 'OFFERING']).optional() }))
  .handler(async ({ data, context }) => {
    const mine = and(eq(ledgerEntries.memberId, context.user.id), inArray(ledgerEntries.fund, ['TITHE', 'OFFERING']))
    const rows = await db
      .select({ ...publicEntryColumns, service: ledgerEntries.service })
      .from(ledgerEntries)
      .where(and(mine, data.fund ? eq(ledgerEntries.fund, data.fund) : undefined))
      .orderBy(desc(ledgerEntries.receivedOn), desc(ledgerEntries.createdAt))
      .limit(PAGE_SIZE + 1)
      .offset(data.page * PAGE_SIZE)

    const year = todayYmd().slice(0, 4)
    const sums = await db
      .select({ fund: ledgerEntries.fund, total: sql<number>`coalesce(sum(${ledgerEntries.amount}), 0)`.mapWith(Number) })
      .from(ledgerEntries)
      .where(and(mine, sql`${ledgerEntries.receivedOn} >= ${`${year}-01-01`}::date`))
      .groupBy(ledgerEntries.fund)
    return {
      year,
      totals: { TITHE: sums.find((r) => r.fund === 'TITHE')?.total ?? 0, OFFERING: sums.find((r) => r.fund === 'OFFERING')?.total ?? 0 },
      rows: rows.slice(0, PAGE_SIZE).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      hasMore: rows.length > PAGE_SIZE,
    }
  })

export const adminLedgerFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(z.object({ page: z.number().int().min(0).max(10_000) }))
  .handler(async ({ data }) => {
    const reversed = sql<boolean>`exists (select 1 from ledger_entries r where r.reverses_entry_id = ${ledgerEntries.id})`
    const rows = await db
      .select({
        ...publicEntryColumns,
        service: ledgerEntries.service,
        memberName: user.name,
        commitmentTitle: commitments.name,
        reversed,
      })
      .from(ledgerEntries)
      .leftJoin(user, eq(user.id, ledgerEntries.memberId))
      .leftJoin(commitments, eq(commitments.id, ledgerEntries.commitmentId))
      .orderBy(desc(ledgerEntries.createdAt))
      .limit(PAGE_SIZE + 1)
      .offset(data.page * PAGE_SIZE)
    return {
      rows: rows.slice(0, PAGE_SIZE).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      hasMore: rows.length > PAGE_SIZE,
    }
  })
