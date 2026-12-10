import { sql } from 'drizzle-orm'
import {
  bigint,
  check,
  date,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { user } from './auth-schema'

// All money is stored as whole centavos (₱1.00 = 100). Never floats.
const money = (name: string) => bigint(name, { mode: 'number' })

/** Flat on purpose: it round-trips through server functions without serialization surprises. */
export type AuditMetadata = Record<string, string | number | boolean | null>

export const fundEnum = pgEnum('fund', [
  'TITHE',
  'OFFERING',
  'FAITH_PROMISE',
  'BUILDING_FUND',
  'SPECIAL_DRIVE',
])
export const commitmentFundEnum = pgEnum('commitment_fund', [
  'FAITH_PROMISE',
  'BUILDING_FUND',
  'SPECIAL_DRIVE',
])
export const entryKindEnum = pgEnum('ledger_entry_kind', ['PAYMENT', 'ADJUSTMENT', 'REVERSAL'])
export const paymentMethodEnum = pgEnum('payment_method', ['CASH', 'CHECK', 'BANK_TRANSFER', 'OTHER'])

/** A promise a member made (target). Paid/remaining are derived from the ledger, never stored. */
export const commitments = pgTable(
  'commitments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    memberId: text('member_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    fund: commitmentFundEnum('fund').notNull(),
    title: text('title').notNull(),
    targetAmount: money('target_amount').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    // Bulk-assign twice and nobody gets a duplicate card.
    uniqueIndex('commitments_member_fund_title_uq').on(t.memberId, t.fund, t.title),
    index('commitments_member_idx').on(t.memberId),
    check('commitments_target_positive', sql`${t.targetAmount} > 0`),
  ],
)

/** Append-only. Corrections are new REVERSAL/ADJUSTMENT rows. UPDATE/DELETE are blocked by a DB trigger. */
export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    memberId: text('member_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    commitmentId: uuid('commitment_id').references(() => commitments.id, { onDelete: 'restrict' }),
    fund: fundEnum('fund').notNull(),
    kind: entryKindEnum('kind').notNull(),
    /** Signed centavos: payments > 0, reversals = -(original), adjustments either sign. */
    amount: money('amount').notNull(),
    method: paymentMethodEnum('method'),
    reference: text('reference'), // e.g. check number
    note: text('note'),
    receivedOn: date('received_on', { mode: 'string' }).notNull(),
    reversesEntryId: uuid('reverses_entry_id'),
    /** Client-generated per submit; a double-click or retry cannot post twice. */
    idempotencyKey: text('idempotency_key').notNull(),
    recordedBy: text('recorded_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('ledger_idempotency_uq').on(t.idempotencyKey),
    // An entry can be reversed at most once.
    uniqueIndex('ledger_reverses_uq').on(t.reversesEntryId),
    index('ledger_member_idx').on(t.memberId, t.createdAt),
    index('ledger_commitment_idx').on(t.commitmentId),
    check('ledger_amount_nonzero', sql`${t.amount} <> 0`),
    check('ledger_payment_positive', sql`${t.kind} <> 'PAYMENT' OR ${t.amount} > 0`),
    check(
      'ledger_adjustment_needs_reason',
      sql`${t.kind} <> 'ADJUSTMENT' OR (${t.commitmentId} IS NOT NULL AND length(btrim(coalesce(${t.note}, ''))) > 0)`,
    ),
    check('ledger_reversal_links_entry', sql`(${t.kind} = 'REVERSAL') = (${t.reversesEntryId} IS NOT NULL)`),
    check(
      'ledger_commitment_fund_only',
      sql`${t.commitmentId} IS NULL OR ${t.fund} IN ('FAITH_PROMISE','BUILDING_FUND','SPECIAL_DRIVE')`,
    ),
  ],
)

/** Who did what, when. Append-only like the ledger. */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: text('actor_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    metadata: jsonb('metadata').$type<AuditMetadata>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('audit_created_idx').on(t.createdAt)],
)

export type Commitment = typeof commitments.$inferSelect
export type LedgerEntry = typeof ledgerEntries.$inferSelect
