import { createServerFn } from '@tanstack/react-start'
import { and, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { fail } from '../../lib/errors'
import { COMMITMENT_FUNDS, formatPHP, parseAmountToCentavos } from '../../lib/money'
import {
  amountTextSchema,
  idempotencyKeySchema,
  signedAmountTextSchema,
  uuidSchema,
} from '../../lib/validators'
import { writeAudit } from '../audit'
import { db, type Tx } from '../db'
import { user } from '../db/auth-schema'
import { commitments, ledgerEntries } from '../db/schema'
import { adminOnly, memberOnly } from '../guards'
import { publicEntryColumns } from './commitments'

const PAGE_SIZE = 25
const FUNDS = ['TITHE', 'OFFERING', ...COMMITMENT_FUNDS] as const
const isCommitmentFund = (f: string): f is (typeof COMMITMENT_FUNDS)[number] =>
  (COMMITMENT_FUNDS as readonly string[]).includes(f)

const today = () => new Date().toISOString().slice(0, 10)

/** Locks the commitment row so two simultaneous postings cannot both pass the balance check. */
async function lockCommitment(tx: Tx, id: string) {
  const [c] = await tx.select().from(commitments).where(eq(commitments.id, id)).for('update')
  return c
}

async function paidFor(tx: Tx, commitmentId: string) {
  const [row] = await tx
    .select({ paid: sql<number>`coalesce(sum(${ledgerEntries.amount}), 0)`.mapWith(Number) })
    .from(ledgerEntries)
    .where(eq(ledgerEntries.commitmentId, commitmentId))
  return row?.paid ?? 0
}

/** A retry or double-click re-sends the same key; return the original result instead of posting twice. */
async function findByKey(tx: Tx, key: string) {
  const [existing] = await tx
    .select({ id: ledgerEntries.id })
    .from(ledgerEntries)
    .where(eq(ledgerEntries.idempotencyKey, key))
  return existing
}

/* ------------------------------- gifts ------------------------------- */

const giftSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  memberId: z.string().min(1),
  fund: z.enum(FUNDS),
  commitmentId: uuidSchema.nullable(),
  amount: amountTextSchema,
  method: z.enum(['CASH', 'CHECK', 'BANK_TRANSFER', 'OTHER']),
  reference: z.string().trim().max(60).optional(),
  receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date the gift was received'),
  note: z.string().trim().max(300).optional(),
})

export const recordGiftFn = createServerFn({ method: 'POST' })
  .middleware([adminOnly])
  .validator(giftSchema)
  .handler(async ({ data, context }) => {
    const amount = parseAmountToCentavos(data.amount)
    if (amount === null || amount <= 0) fail('Enter a valid amount.')
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
    if (data.receivedOn > tomorrow) fail('The received date cannot be in the future.')

    return db.transaction(async (tx) => {
      const dup = await findByKey(tx, data.idempotencyKey)
      if (dup) return { id: dup.id, duplicate: true as const }

      const [member] = await tx
        .select({ id: user.id, status: user.status, role: user.role })
        .from(user)
        .where(eq(user.id, data.memberId))
      if (!member || member.role !== 'member' || member.status !== 'VERIFIED') {
        fail('Gifts can only be recorded for verified members.')
      }

      if (isCommitmentFund(data.fund)) {
        if (!data.commitmentId) fail('Choose which commitment this payment is for.')
        const c = await lockCommitment(tx, data.commitmentId)
        // Same message for "not found" and "belongs to someone else".
        if (!c || c.memberId !== data.memberId || c.fund !== data.fund) {
          fail('That commitment does not belong to this member and fund.')
        }
        const remaining = c.targetAmount - (await paidFor(tx, c.id))
        if (amount > remaining) {
          fail(
            remaining <= 0
              ? 'This commitment is already fully paid. Record extra giving as an Offering.'
              : `That is more than the remaining ${formatPHP(remaining)}. Record the extra as an Offering.`,
          )
        }
      } else if (data.commitmentId) {
        fail('Tithes and offerings are not tied to a commitment.')
      }

      const [entry] = await tx
        .insert(ledgerEntries)
        .values({
          memberId: data.memberId,
          commitmentId: data.commitmentId,
          fund: data.fund,
          kind: 'PAYMENT',
          amount,
          method: data.method,
          reference: data.reference || null,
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
        metadata: { memberId: data.memberId, fund: data.fund, commitmentId: data.commitmentId, amount, method: data.method },
      })
      return { id: entry.id, duplicate: false as const }
    })
  })

/* ---------------------------- adjustments ---------------------------- */

const adjustSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  commitmentId: uuidSchema,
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

      const c = await lockCommitment(tx, data.commitmentId)
      if (!c) fail('We could not find that commitment.')
      const paid = await paidFor(tx, c.id)
      if (paid + amount < 0) fail(`That would make the amount paid negative (currently ${formatPHP(paid)}).`)

      const [entry] = await tx
        .insert(ledgerEntries)
        .values({
          memberId: c.memberId,
          commitmentId: c.id,
          fund: c.fund,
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
        metadata: { memberId: c.memberId, commitmentId: c.id, amount, reason: data.note },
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
      if (orig.kind === 'REVERSAL') fail('A reversal cannot be reversed. Record a new gift instead.')

      const [already] = await tx
        .select({ id: ledgerEntries.id })
        .from(ledgerEntries)
        .where(eq(ledgerEntries.reversesEntryId, orig.id))
      if (already) fail('This entry has already been reversed.')

      if (orig.commitmentId) {
        const c = await lockCommitment(tx, orig.commitmentId)
        if (!c) fail('We could not find that commitment.')
        const paid = await paidFor(tx, c.id)
        if (paid - orig.amount < 0) fail('Reversing this would make the amount paid negative.')
      }

      const [entry] = await tx
        .insert(ledgerEntries)
        .values({
          memberId: orig.memberId,
          commitmentId: orig.commitmentId,
          fund: orig.fund,
          kind: 'REVERSAL',
          amount: -orig.amount,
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

const pageSchema = z.object({
  page: z.number().int().min(0).max(10_000),
  fund: z.enum(FUNDS).optional(),
})

export const myHistoryFn = createServerFn({ method: 'GET' })
  .middleware([memberOnly])
  .validator(pageSchema)
  .handler(async ({ data, context }) => {
    const where = and(eq(ledgerEntries.memberId, context.user.id), data.fund ? eq(ledgerEntries.fund, data.fund) : undefined)
    const rows = await db
      .select({ ...publicEntryColumns, commitmentTitle: commitments.title })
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

export const adminLedgerFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(z.object({ page: z.number().int().min(0).max(10_000), memberId: z.string().min(1).optional() }))
  .handler(async ({ data }) => {
    const reversed = sql<boolean>`exists (select 1 from ledger_entries r where r.reverses_entry_id = ${ledgerEntries.id})`
    const rows = await db
      .select({
        ...publicEntryColumns,
        memberId: ledgerEntries.memberId,
        memberName: user.name,
        username: user.username,
        commitmentTitle: commitments.title,
        reversed,
      })
      .from(ledgerEntries)
      .innerJoin(user, eq(user.id, ledgerEntries.memberId))
      .leftJoin(commitments, eq(commitments.id, ledgerEntries.commitmentId))
      .where(data.memberId ? eq(ledgerEntries.memberId, data.memberId) : undefined)
      .orderBy(desc(ledgerEntries.createdAt))
      .limit(PAGE_SIZE + 1)
      .offset(data.page * PAGE_SIZE)
    return {
      rows: rows.slice(0, PAGE_SIZE).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      hasMore: rows.length > PAGE_SIZE,
    }
  })
