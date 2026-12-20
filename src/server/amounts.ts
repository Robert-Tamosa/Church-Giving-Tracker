import { and, eq, sql } from 'drizzle-orm'
import { fail } from '../lib/errors'
import { formatPHP, parseAmountToCentavos } from '../lib/money'
import { writeAudit } from './audit'
import type { Db } from './db'
import { user } from './db/auth-schema'
import { commitmentMembers, commitments, ledgerEntries } from './db/schema'

export type AmountInput = {
  memberId: string
  /** The new amount, as typed (e.g. "1500.50"). */
  amount: string
  /** What the editor was showing for this member when the treasurer started editing (centavos); null = no amount yet. */
  expected: number | null
}

/**
 * Saves per-member amounts, all or nothing.
 *
 * Two treasurer devices can have the same editor open. Each row carries the amount it started from; if the
 * stored amount is no longer that (and is not already what we are about to write), someone else changed it, so
 * NOTHING is written and the conflicting rows are returned for the editor to show.
 */
export async function saveAmounts(db: Db, actorId: string, input: { commitmentId: string; amounts: AmountInput[] }) {
  const seen = new Set<string>()
  for (const a of input.amounts) {
    if (seen.has(a.memberId)) fail('A member appears twice in this list.')
    seen.add(a.memberId)
  }

  return db.transaction(async (tx) => {
    const [c] = await tx
      .select({ id: commitments.id, name: commitments.name, schedule: commitments.schedule })
      .from(commitments)
      .where(eq(commitments.id, input.commitmentId))
    if (!c) fail('We could not find that commitment.')

    // Pass 1: lock every row and compare. Nothing is written if anything has changed underneath the editor.
    const current = new Map<string, number | null>()
    const conflicts: Array<{ memberId: string; name: string; current: number | null }> = []
    const parsed = new Map<string, number>()
    for (const a of input.amounts) {
      const amount = parseAmountToCentavos(a.amount)
      if (amount === null || amount <= 0) fail('Enter a valid amount for every member you are saving.')
      parsed.set(a.memberId, amount)
      const [row] = await tx
        .select({ targetAmount: commitmentMembers.targetAmount, name: user.name })
        .from(commitmentMembers)
        .innerJoin(user, eq(user.id, commitmentMembers.memberId))
        .where(and(eq(commitmentMembers.commitmentId, c.id), eq(commitmentMembers.memberId, a.memberId)))
        .for('update', { of: commitmentMembers })
      if (!row) fail('One of those members is not on this commitment.')
      current.set(a.memberId, row.targetAmount)
      // Already what we are about to write is not a conflict: nothing would change.
      if (row.targetAmount !== amount && row.targetAmount !== a.expected) {
        conflicts.push({ memberId: a.memberId, name: row.name, current: row.targetAmount })
      }
    }
    if (conflicts.length > 0) return { ok: false as const, conflicts }

    // Pass 2: write.
    let set = 0
    let changed = 0
    for (const a of input.amounts) {
      const amount = parsed.get(a.memberId)!
      const before = current.get(a.memberId) ?? null
      if (before === amount) continue

      if (c.schedule === 'PERIOD' && before !== null) {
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
      if (before === null) set++
      else changed++
      await writeAudit(tx, {
        actorId,
        action: before === null ? 'commitment.amount_set' : 'commitment.amount_changed',
        targetType: 'commitment',
        targetId: c.id,
        metadata: { name: c.name, memberId: a.memberId, from: before, to: amount },
      })
    }
    return { ok: true as const, set, changed }
  })
}
