import { and, eq, sql } from 'drizzle-orm'
import { commitmentStatus } from '../lib/commitment-status'
import type { Db } from './db'
import { user } from './db/auth-schema'
import { commitmentMembers, commitments, ledgerEntries } from './db/schema'

/**
 * Members who need a gentle follow-up: behind on a monthly commitment, or a period that ended with a balance.
 * Every status is worked out from the ledger on the spot, so the list can never disagree with the payments.
 */
export async function followUpRows(db: Pick<Db, 'select'>, today: string) {
  const slice = and(
    eq(ledgerEntries.commitmentId, commitmentMembers.commitmentId),
    eq(ledgerEntries.memberId, commitmentMembers.memberId),
  )
  const rows = await db
    .select({
      commitmentId: commitments.id,
      commitmentName: commitments.name,
      type: commitments.type,
      schedule: commitments.schedule,
      startDate: commitments.startDate,
      endDate: commitments.endDate,
      memberId: user.id,
      memberName: user.name,
      username: user.username,
      targetAmount: commitmentMembers.targetAmount,
      paid: sql<number>`coalesce(sum(${ledgerEntries.amount}), 0)`.mapWith(Number),
      // Most recent payment that has not been reversed ("::text" so it arrives as 2026-12-06, not a Date object).
      lastPaymentOn: sql<
        string | null
      >`(max(${ledgerEntries.receivedOn}) filter (where ${ledgerEntries.kind} = 'PAYMENT' and not exists (select 1 from ledger_entries r where r.reverses_entry_id = ${ledgerEntries.id})))::text`,
    })
    .from(commitmentMembers)
    .innerJoin(commitments, eq(commitments.id, commitmentMembers.commitmentId))
    .innerJoin(user, eq(user.id, commitmentMembers.memberId))
    .leftJoin(ledgerEntries, slice)
    .where(and(eq(user.role, 'member'), eq(user.status, 'VERIFIED'), sql`${commitmentMembers.targetAmount} is not null`))
    .groupBy(commitments.id, user.id, commitmentMembers.commitmentId, commitmentMembers.memberId)

  return rows
    .map((r) => ({ ...r, status: commitmentStatus(r, today) }))
    .filter((r) => r.status.kind === 'BEHIND' || r.status.kind === 'ENDED_UNPAID')
    .sort((a, b) => b.status.owed - a.status.owed)
}
