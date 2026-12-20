import { sql } from 'drizzle-orm'
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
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

export const commitmentTypeEnum = pgEnum('commitment_type', [
  'BUILDING_FUND',
  'FOREIGN_MISSIONS',
  'LOCAL_MISSIONS',
  'MISSIONS_CONFERENCE',
  'OTHERS',
])
/** Ledger category: a commitment's type, or general Tithes/Offerings (never tied to a member). */
export const fundEnum = pgEnum('fund', [
  'TITHE',
  'OFFERING',
  'BUILDING_FUND',
  'FOREIGN_MISSIONS',
  'LOCAL_MISSIONS',
  'MISSIONS_CONFERENCE',
  'OTHERS',
])
export const scheduleEnum = pgEnum('commitment_schedule', ['MONTHLY', 'PERIOD'])
/** SUNDAY is the old single Sunday service; new entries use the morning/afternoon split. */
export const serviceEnum = pgEnum('service', ['SUNDAY', 'WEDNESDAY', 'SUNDAY_MORNING', 'SUNDAY_AFTERNOON'])
export const entryKindEnum = pgEnum('ledger_entry_kind', ['PAYMENT', 'ADJUSTMENT', 'REVERSAL'])
export const paymentMethodEnum = pgEnum('payment_method', ['CASH', 'CHECK', 'BANK_TRANSFER', 'OTHER'])

/**
 * Step 1: the treasurer creates the commitment (what, when, for whom).
 * It has no amount of its own: each member's amount lives in commitment_members.
 */
export const commitments = pgTable(
  'commitments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: commitmentTypeEnum('type').notNull(),
    /** Required for OTHERS; for the other types it defaults to the type's label. */
    name: text('name').notNull(),
    schedule: scheduleEnum('schedule').notNull(),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    /** PERIOD: required. MONTHLY: optional (blank = ongoing). */
    endDate: date('end_date', { mode: 'string' }),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    // Double-clicking "Create" cannot make two identical commitments.
    uniqueIndex('commitments_type_name_start_uq').on(t.type, t.name, t.startDate),
    check('commitments_name_present', sql`length(btrim(${t.name})) > 0`),
    check('commitments_period_has_end', sql`${t.schedule} <> 'PERIOD' OR ${t.endDate} IS NOT NULL`),
    check('commitments_end_after_start', sql`${t.endDate} IS NULL OR ${t.endDate} >= ${t.startDate}`),
  ],
)

/** Step 2: each member's own amount (per month for MONTHLY, total for PERIOD). Null until the treasurer sets it. */
export const commitmentMembers = pgTable(
  'commitment_members',
  {
    commitmentId: uuid('commitment_id')
      .notNull()
      .references(() => commitments.id, { onDelete: 'restrict' }),
    memberId: text('member_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    targetAmount: money('target_amount'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.commitmentId, t.memberId] }),
    index('commitment_members_member_idx').on(t.memberId),
    check('commitment_members_target_positive', sql`${t.targetAmount} IS NULL OR ${t.targetAmount} > 0`),
  ],
)

/**
 * Append-only. Corrections are new REVERSAL/ADJUSTMENT rows; UPDATE/DELETE are blocked by a DB trigger.
 * Two shapes of row:
 *  - commitment payment: member_id + commitment_id set, fund = the commitment's type
 *  - tithes/offerings: fund TITHE/OFFERING, no commitment; member_id is set for a named member and NULL for
 *    general (anonymous) giving; service is optional
 */
export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    memberId: text('member_id').references(() => user.id, { onDelete: 'restrict' }),
    commitmentId: uuid('commitment_id').references(() => commitments.id, { onDelete: 'restrict' }),
    fund: fundEnum('fund').notNull(),
    kind: entryKindEnum('kind').notNull(),
    /** Signed centavos: payments > 0, reversals = -(original), adjustments either sign. */
    amount: money('amount').notNull(),
    method: paymentMethodEnum('method'),
    reference: text('reference'), // e.g. check number
    givenTo: text('given_to'), // free text: who/what the gift was given to
    service: serviceEnum('service'),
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
    // A payment can only be posted for a member who is actually assigned to that commitment.
    foreignKey({
      name: 'ledger_assignment_fk',
      columns: [t.commitmentId, t.memberId],
      foreignColumns: [commitmentMembers.commitmentId, commitmentMembers.memberId],
    }),
    uniqueIndex('ledger_idempotency_uq').on(t.idempotencyKey),
    // An entry can be reversed at most once.
    uniqueIndex('ledger_reverses_uq').on(t.reversesEntryId),
    index('ledger_member_idx').on(t.memberId, t.createdAt),
    index('ledger_commitment_idx').on(t.commitmentId, t.memberId),
    index('ledger_service_idx').on(t.service, t.receivedOn),
    check('ledger_amount_nonzero', sql`${t.amount} <> 0`),
    check('ledger_payment_positive', sql`${t.kind} <> 'PAYMENT' OR ${t.amount} > 0`),
    check(
      'ledger_adjustment_needs_reason',
      sql`${t.kind} <> 'ADJUSTMENT' OR (${t.commitmentId} IS NOT NULL AND length(btrim(coalesce(${t.note}, ''))) > 0)`,
    ),
    check('ledger_reversal_links_entry', sql`(${t.kind} = 'REVERSAL') = (${t.reversesEntryId} IS NOT NULL)`),
    // Tithes/offerings may be anonymous (no member); commitment payments always belong to a member.
    check('ledger_member_required_for_commitments', sql`${t.fund} IN ('TITHE','OFFERING') OR ${t.memberId} IS NOT NULL`),
    // A service only makes sense on tithes/offerings, and even there it is optional.
    check('ledger_service_only_on_tithes_offerings', sql`${t.fund} IN ('TITHE','OFFERING') OR ${t.service} IS NULL`),
    check('ledger_commitment_rows_linked', sql`${t.fund} IN ('TITHE','OFFERING') OR ${t.commitmentId} IS NOT NULL`),
    check('ledger_general_has_no_commitment', sql`${t.fund} NOT IN ('TITHE','OFFERING') OR ${t.commitmentId} IS NULL`),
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
