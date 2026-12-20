import { and, eq, inArray, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Db } from './db'
import { ledgerEntries } from './db/schema'

/**
 * Tithes and offerings are added up straight from the ledger every time (nothing is stored), so a total can
 * never disagree with the entries behind it. A reversal is counted on the ORIGINAL entry's date, so reversing
 * a Sunday entry next week lowers that Sunday instead of showing a negative on the day it was reversed.
 */
const orig = alias(ledgerEntries, 'orig')
const effectiveDate = sql`coalesce(${orig.receivedOn}, ${ledgerEntries.receivedOn})`
const isGeneral = sql`${ledgerEntries.memberId} is null`
const total = sql<number>`coalesce(sum(${ledgerEntries.amount}), 0)`.mapWith(Number)

export type Split = { members: number; general: number }
export type Bucket = { tithes: Split; offerings: Split }
export const BUCKET_KEYS = ['SUNDAY_MORNING', 'SUNDAY_AFTERNOON', 'SUNDAY', 'WEDNESDAY', 'NONE'] as const
export type BucketKey = (typeof BUCKET_KEYS)[number]

const emptyBucket = (): Bucket => ({ tithes: { members: 0, general: 0 }, offerings: { members: 0, general: 0 } })

type Reader = Pick<Db, 'select'>

/** One calendar day, split by service, with member vs general giving kept apart. */
export async function dayTotals(db: Reader, date: string) {
  const rows = await db
    .select({ fund: ledgerEntries.fund, service: ledgerEntries.service, general: sql<boolean>`${isGeneral}`, total })
    .from(ledgerEntries)
    .leftJoin(orig, eq(orig.id, ledgerEntries.reversesEntryId))
    .where(and(inArray(ledgerEntries.fund, ['TITHE', 'OFFERING']), sql`${effectiveDate} = ${date}::date`))
    .groupBy(ledgerEntries.fund, ledgerEntries.service, isGeneral)

  const buckets = Object.fromEntries(BUCKET_KEYS.map((k) => [k, emptyBucket()])) as Record<BucketKey, Bucket>
  for (const r of rows) {
    const key: BucketKey = r.service ?? 'NONE'
    const split = r.fund === 'TITHE' ? buckets[key].tithes : buckets[key].offerings
    split[r.general ? 'general' : 'members'] += r.total
  }
  return buckets
}

/** A whole year, by month, plus the year's totals with the member/general split. */
export async function yearTotals(db: Reader, year: number) {
  const month = sql<number>`extract(month from ${effectiveDate})::int`
  const rows = await db
    .select({ month: month.mapWith(Number), fund: ledgerEntries.fund, general: sql<boolean>`${isGeneral}`, total })
    .from(ledgerEntries)
    .leftJoin(orig, eq(orig.id, ledgerEntries.reversesEntryId))
    .where(and(inArray(ledgerEntries.fund, ['TITHE', 'OFFERING']), sql`extract(year from ${effectiveDate}) = ${year}`))
    .groupBy(sql`extract(month from ${effectiveDate})::int`, ledgerEntries.fund, isGeneral)

  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, tithes: 0, offerings: 0 }))
  const totals: Bucket = emptyBucket()
  for (const r of rows) {
    const m = months[r.month - 1]
    if (!m) continue
    const isTithe = r.fund === 'TITHE'
    if (isTithe) m.tithes += r.total
    else m.offerings += r.total
    ;(isTithe ? totals.tithes : totals.offerings)[r.general ? 'general' : 'members'] += r.total
  }
  return { year, months, totals }
}
