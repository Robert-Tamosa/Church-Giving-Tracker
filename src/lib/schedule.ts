import { formatDay } from './format'

export const SCHEDULE_LABELS = { MONTHLY: 'Monthly', PERIOD: 'Specific period' } as const
export type Schedule = keyof typeof SCHEDULE_LABELS

/** First day of the month containing `ymd`, and of the next month. For "paid this month" sums. */
export function monthBounds(ymd: string) {
  const [y, m] = ymd.split('-').map(Number) as [number, number]
  const pad = (n: number) => String(n).padStart(2, '0')
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`
  return { start: `${y}-${pad(m)}-01`, next }
}

export function periodText(c: { schedule: Schedule; startDate: string; endDate: string | null }) {
  if (c.schedule === 'MONTHLY') {
    return c.endDate
      ? `Every month, ${formatDay(c.startDate)} to ${formatDay(c.endDate)}`
      : `Every month, starting ${formatDay(c.startDate)}`
  }
  return `${formatDay(c.startDate)} to ${formatDay(c.endDate ?? c.startDate)}`
}

export function isRealYmd(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

/** Calendar-date arithmetic on "YYYY-MM-DD" strings (no time zones involved). */
export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
/** 0 = Sunday ... 6 = Saturday */
export const weekdayOf = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay()
export const sundayOnOrBefore = (ymd: string) => addDays(ymd, -weekdayOf(ymd))

/** Whole days from one calendar date to another (positive when `to` is later). */
export function daysBetween(from: string, to: string) {
  return Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000)
}
