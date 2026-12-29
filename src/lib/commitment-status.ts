import { formatDay } from './format'
import { addDays } from './schedule'

/**
 * How far along is one member's commitment? Worked out from the dates and the ledger total, never stored,
 * so it can't disagree with the payments behind it.
 *
 * Monthly commitments CARRY OVER: a missed month stays owed, and a catch-up payment clears the oldest month first.
 * A month only counts as missed once it is over (plus the grace days below), so the running month is never "behind".
 */
export const MONTHLY_GRACE_DAYS = 0

export type StatusInput = {
  schedule: 'MONTHLY' | 'PERIOD'
  startDate: string
  endDate: string | null
  targetAmount: number | null
  /** Net total from the ledger (payments, adjustments and reversals), in centavos. */
  paid: number
}

export type CommitmentStatus = {
  kind: 'NO_AMOUNT' | 'UPCOMING' | 'IN_PROGRESS' | 'DUE_THIS_MONTH' | 'ON_TRACK' | 'BEHIND' | 'ENDED_UNPAID' | 'FULFILLED'
  /** What is still owed right now: missed months (BEHIND), the running month, what a finished period left, or what remains. */
  owed: number
  /** Monthly: how many finished months are unpaid (rounded up). */
  monthsBehind: number
  /** Monthly: given beyond what has fallen due so far. */
  paidAhead: number
  /** Denominator for a progress bar: the target (period) or everything due so far (monthly). */
  progressOf: number
  startsOn?: string
  endedOn?: string
}

const monthIndex = (ymd: string) => Number(ymd.slice(0, 4)) * 12 + (Number(ymd.slice(5, 7)) - 1)

export function commitmentStatus(c: StatusInput, today: string, graceDays = MONTHLY_GRACE_DAYS): CommitmentStatus {
  const base = { owed: 0, monthsBehind: 0, paidAhead: 0, progressOf: 0 }
  if (c.targetAmount === null) return { kind: 'NO_AMOUNT', ...base }
  const target = c.targetAmount
  if (today < c.startDate) return { kind: 'UPCOMING', ...base, progressOf: target, startsOn: c.startDate }

  if (c.schedule === 'PERIOD') {
    const remaining = target - c.paid
    if (remaining <= 0) return { kind: 'FULFILLED', ...base, progressOf: target }
    if (c.endDate && today > c.endDate) return { kind: 'ENDED_UNPAID', ...base, owed: remaining, progressOf: target, endedOn: c.endDate }
    return { kind: 'IN_PROGRESS', ...base, owed: remaining, progressOf: target }
  }

  // Monthly: every calendar month from the start month (through the end month, if any) is due in full.
  const first = monthIndex(c.startDate)
  const lastPossible = c.endDate ? monthIndex(c.endDate) : Number.POSITIVE_INFINITY
  const started = Math.min(monthIndex(today), lastPossible) - first + 1
  const dueToDate = started * target
  const outstanding = Math.max(0, dueToDate - c.paid)

  if (c.endDate && today > c.endDate) {
    return outstanding === 0
      ? { kind: 'FULFILLED', ...base, progressOf: dueToDate }
      : { kind: 'ENDED_UNPAID', ...base, owed: outstanding, progressOf: dueToDate, endedOn: c.endDate }
  }

  // Months that are completely over (after the grace days) and not yet paid for.
  const reference = monthIndex(addDays(today, -graceDays))
  const completed = Math.max(0, Math.min(reference - 1, lastPossible) - first + 1)
  const arrears = Math.max(0, completed * target - c.paid)

  if (arrears > 0) return { kind: 'BEHIND', ...base, owed: arrears, monthsBehind: Math.ceil(arrears / target), progressOf: dueToDate }
  if (outstanding > 0) return { kind: 'DUE_THIS_MONTH', ...base, owed: outstanding, progressOf: dueToDate }
  return { kind: 'ON_TRACK', ...base, paidAhead: c.paid - dueToDate, progressOf: dueToDate }
}

export type StatusTone = 'primary' | 'accent' | 'neutral' | 'brick'

/**
 * Wording and color. Members get calm wording and no red; the treasurer, who has to act on it, gets red for the two
 * states that need a follow-up.
 */
export function describeStatus(s: CommitmentStatus, audience: 'member' | 'treasurer'): { label: string; tone: StatusTone } {
  const attention: StatusTone = audience === 'treasurer' ? 'brick' : 'neutral'
  switch (s.kind) {
    case 'NO_AMOUNT':
      return { label: 'Amount not set', tone: 'neutral' }
    case 'UPCOMING':
      return { label: `Starts ${formatDay(s.startsOn!)}`, tone: 'neutral' }
    case 'IN_PROGRESS':
      return { label: 'In progress', tone: 'primary' }
    case 'DUE_THIS_MONTH':
      return { label: 'Due this month', tone: 'primary' }
    case 'ON_TRACK':
      return { label: s.paidAhead > 0 ? 'Paid ahead' : 'On track', tone: 'accent' }
    case 'FULFILLED':
      return { label: 'Fulfilled', tone: 'accent' }
    case 'BEHIND':
      return { label: `${s.monthsBehind} ${s.monthsBehind === 1 ? 'month' : 'months'} behind`, tone: attention }
    case 'ENDED_UNPAID':
      return { label: 'Ended with a balance', tone: attention }
  }
}

/** The states a member should see as a badge on their card ("In progress" would just be noise). */
export const worthABadge = (s: CommitmentStatus) => ['FULFILLED', 'ON_TRACK', 'BEHIND', 'ENDED_UNPAID'].includes(s.kind)
