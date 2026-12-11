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
