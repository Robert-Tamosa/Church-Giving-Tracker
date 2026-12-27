import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Coins, Gift, Landmark, Sun, Sunrise, Sunset, TrendingUp, type LucideIcon } from 'lucide-react'
import { Amount, Button, Card, Empty, Field, StatCard, inputClass, type CardTone } from '~/components/ui'
import { formatDay, todayYmd } from '~/lib/format'
import { SERVICE_LABELS } from '~/lib/money'
import { serviceTotalsQuery, yearSummaryQuery } from '~/lib/queries'
import { addDays, sundayOnOrBefore, weekdayOf } from '~/lib/schedule'
import { ymdSchema } from '~/lib/validators'
import type { Bucket, BucketKey, Split } from '~/server/services-queries'
import { ServicesSkeleton, TotalsCardsSkeleton, YearSkeleton } from '~/components/skeletons'
import { UpdatingRegion } from '~/components/updating'
import { useListQuery } from '~/lib/use-list-query'

const searchSchema = z.object({
  date: ymdSchema.optional().catch(undefined),
  year: z.number().int().min(2000).max(2100).optional().catch(undefined),
})

const defaults = (s: { date?: string; year?: number }) => ({
  date: s.date ?? sundayOnOrBefore(todayYmd()), // opens on the most recent Sunday
  year: s.year ?? Number(todayYmd().slice(0, 4)),
})

export const Route = createFileRoute('/_admin/admin/services')({
  validateSearch: searchSchema,
  loader: ({ context }) => {
    const d = defaults({})
    return Promise.all([
      context.queryClient.ensureQueryData(serviceTotalsQuery(d.date)),
      context.queryClient.ensureQueryData(yearSummaryQuery(d.year)),
    ])
  },
  component: ServiceTotals,
  pendingComponent: ServicesSkeleton,
})

const SERVICE_ICONS: Partial<Record<BucketKey, LucideIcon>> = {
  SUNDAY_MORNING: Sunrise,
  SUNDAY_AFTERNOON: Sunset,
  SUNDAY: Sun,
  WEDNESDAY: CalendarDays,
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const sumSplit = (s: Split) => s.members + s.general
const bucketTotal = (b: Bucket) => sumSplit(b.tithes) + sumSplit(b.offerings)
const addBuckets = (list: Bucket[]): Bucket => ({
  tithes: { members: list.reduce((n, b) => n + b.tithes.members, 0), general: list.reduce((n, b) => n + b.tithes.general, 0) },
  offerings: { members: list.reduce((n, b) => n + b.offerings.members, 0), general: list.reduce((n, b) => n + b.offerings.general, 0) },
})

function SplitNote({ s, onDark }: { s: Split; onDark?: boolean }) {
  return (
    <span className={`block text-xs ${onDark ? 'text-white/80' : 'text-mute'}`}>
      Members <Amount centavos={s.members} /> · General <Amount centavos={s.general} />
    </span>
  )
}

/** Tithes + offerings for one service (or the whole Sunday), members and general giving combined. */
function TotalsCard({ title, bucket, tone = 'plain', icon: Icon }: { title: string; bucket: Bucket; tone?: CardTone; icon?: LucideIcon }) {
  const onDark = tone === 'primary'
  const chip = onDark ? 'bg-white/15 text-white' : tone === 'accent' ? 'bg-accent text-ink' : 'bg-primary-wash text-primary'
  const label = onDark ? 'text-white/85' : 'text-mute'
  return (
    <Card tone={tone} className="p-5">
      <div className="flex items-center gap-3">
        {Icon && (
          <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${chip}`}>
            <Icon aria-hidden className="size-5" />
          </span>
        )}
        <h3 className="text-lg font-bold leading-tight tracking-tight">{title}</h3>
      </div>
      <dl className="mt-4 space-y-3 text-sm">
        <div>
          <dt className={label}>Tithes</dt>
          <dd className="text-2xl tracking-tight">
            <Amount centavos={sumSplit(bucket.tithes)} className="font-bold" />
          </dd>
          <SplitNote s={bucket.tithes} onDark={onDark} />
        </div>
        <div>
          <dt className={label}>Offerings</dt>
          <dd className="text-2xl tracking-tight">
            <Amount centavos={sumSplit(bucket.offerings)} className="font-bold" />
          </dd>
          <SplitNote s={bucket.offerings} onDark={onDark} />
        </div>
        <div className={`border-t pt-3 ${onDark ? 'border-white/25' : 'border-line'}`}>
          <dt className={label}>Total tithes and offerings</dt>
          <dd className={`text-3xl tracking-tight ${onDark ? 'text-white' : 'text-primary-dark'}`}>
            <Amount centavos={bucketTotal(bucket)} className="font-extrabold" />
          </dd>
        </div>
      </dl>
    </Card>
  )
}

function ServiceTotals() {
  const search = Route.useSearch()
  const { date, year } = defaults(search)
  const navigate = useNavigate({ from: Route.fullPath })

  const today = todayYmd()
  const weekday = weekdayOf(date)
  const prevSunday = addDays(sundayOnOrBefore(date), sundayOnOrBefore(date) === date ? -7 : 0)
  const nextSunday = addDays(sundayOnOrBefore(date), 7)
  const goto = (d: string) => navigate({ search: (s) => ({ ...s, date: d }) })

  const thisYear = Number(today.slice(0, 4))
  const years = Array.from({ length: 6 }, (_, i) => thisYear - i)
  if (!years.includes(year)) years.push(year)

  return (
    <div className="space-y-12">
      <div>
        <h1 className="text-3xl">Service totals</h1>
        <p className="mt-1 text-sm text-mute">
          Tithes and offerings added up from the ledger, with member and general giving combined. Reversed entries are subtracted on their original date.
        </p>
      </div>

      {/* ---------------------------- one day ---------------------------- */}
      <section className="space-y-5" aria-labelledby="day-heading">
        <div className="space-y-3">
          <h2 id="day-heading" className="text-xl">
            {WEEKDAYS[weekday]}, {formatDay(date)}
          </h2>
          {/* Phone: the two buttons share one row, the date picker gets its own full-width row. Wider screens: all on one line. */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Button variant="secondary" aria-label="Previous Sunday" onClick={() => goto(prevSunday)}>
                <ChevronLeft aria-hidden className="size-4" />
                <span className="sm:hidden">Previous</span>
                <span className="hidden sm:inline">Previous Sunday</span>
              </Button>
              <Button variant="secondary" aria-label="Next Sunday" disabled={nextSunday > today} onClick={() => goto(nextSunday)}>
                <span className="sm:hidden">Next</span>
                <span className="hidden sm:inline">Next Sunday</span>
                <ChevronRight aria-hidden className="size-4" />
              </Button>
            </div>
            <div className="sm:w-44">
              <Field label="Pick a date">
                {(p) => (
                  <input
                    {...p}
                    type="date"
                    className={inputClass}
                    max={today}
                    value={date}
                    onChange={(e) => e.target.value && goto(e.target.value)}
                  />
                )}
              </Field>
            </div>
          </div>
        </div>
        <DayCards date={date} />
      </section>

      {/* ---------------------------- the year ---------------------------- */}
      <section className="space-y-5" aria-labelledby="year-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="year-heading" className="text-xl">
            Total for {year}
          </h2>
          <div className="w-32">
            <Field label="Year">
              {(p) => (
                <select {...p} className={inputClass} value={year} onChange={(e) => navigate({ search: (s) => ({ ...s, year: Number(e.target.value) }) })}>
                  {years.sort((a, b) => b - a).map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
        </div>
        <YearSummary year={year} />
      </section>
    </div>
  )
}

/** The cards for one date. The date controls above stay put while these load. */
function DayCards({ date }: { date: string }) {
  const { data: day, updating } = useListQuery(serviceTotalsQuery(date))
  if (!day) return <TotalsCardsSkeleton />

  const weekday = weekdayOf(date)
  const isSunday = weekday === 0
  const isWednesday = weekday === 3

  // Cards to show for this date. The expected services always show; anything else only if it has money in it,
  // so nothing recorded on this date is ever hidden.
  const expected: BucketKey[] = isSunday ? ['SUNDAY_MORNING', 'SUNDAY_AFTERNOON'] : isWednesday ? ['WEDNESDAY'] : []
  const extra = (['SUNDAY_MORNING', 'SUNDAY_AFTERNOON', 'SUNDAY', 'WEDNESDAY'] as BucketKey[]).filter(
    (k) => !expected.includes(k) && bucketTotal(day[k]) !== 0,
  )
  const serviceCards = [...expected, ...extra]
  const sundayTotal = addBuckets([day.SUNDAY_MORNING, day.SUNDAY_AFTERNOON, day.SUNDAY])
  const hasNone = bucketTotal(day.NONE) !== 0
  const showWholeDay = hasNone && serviceCards.length > 0 // on an ordinary weekday it would just repeat the card above
  const allZero = Object.values(day).every((b) => bucketTotal(b) === 0)
  const wholeDay = addBuckets(Object.values(day))

  return (
    <UpdatingRegion updating={updating}>
      <div className="space-y-5">
        {allZero ? (
          <Empty title="Nothing recorded for this date">
            {isSunday || isWednesday
              ? 'Entries recorded for this service will be added up here.'
              : 'This date is not a Sunday or Wednesday service, and no tithes or offerings were recorded on it.'}
          </Empty>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {serviceCards.map((k) => (
              <TotalsCard
                key={k}
                icon={SERVICE_ICONS[k]}
                title={k === 'SUNDAY' ? 'Sunday (not split by service)' : SERVICE_LABELS[k as keyof typeof SERVICE_LABELS]}
                bucket={day[k]}
              />
            ))}
            {isSunday && <TotalsCard tone="primary" icon={Sun} title="Sunday total (morning + afternoon)" bucket={sundayTotal} />}
            {hasNone && <TotalsCard tone="soft" icon={Clock} title="Not tied to a service" bucket={day.NONE} />}
            {showWholeDay && <TotalsCard tone="accent" icon={Landmark} title="Whole day, everything recorded" bucket={wholeDay} />}
          </div>
        )}
        {isSunday && sumSplit(day.SUNDAY.tithes) + sumSplit(day.SUNDAY.offerings) !== 0 && (
          <p className="text-sm text-mute">
            "Not split by service" entries were recorded before Sunday was divided into morning and afternoon. They count toward the Sunday total only.
          </p>
        )}
        {hasNone && (
          <p className="text-sm text-mute">
            Entries with no service chosen are shown on their own and are not part of the Sunday total.
          </p>
        )}
      </div>
    </UpdatingRegion>
  )
}

/** The year's totals and the month-by-month table. */
function YearSummary({ year }: { year: number }) {
  const { data: yr, updating } = useListQuery(yearSummaryQuery(year))
  if (!yr) return <YearSkeleton />
  const yearTotal = yr.totals

  return (
    <UpdatingRegion updating={updating}>
      <div className="space-y-5">
        <div className="grid gap-4 md:grid-cols-3">
          <StatCard tone="soft" icon={Coins} label="Tithes" amount={sumSplit(yearTotal.tithes)} note={<SplitNote s={yearTotal.tithes} />} />
          <StatCard tone="accent" icon={Gift} label="Offerings" amount={sumSplit(yearTotal.offerings)} note={<SplitNote s={yearTotal.offerings} />} />
          <StatCard tone="primary" icon={TrendingUp} label="Tithes and offerings" amount={bucketTotal(yearTotal)} />
        </div>

        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[30rem] text-left text-sm">
            <thead className="border-b border-line bg-primary-wash text-primary-dark">
              <tr>
                <th className="px-4 py-2.5 font-medium">Month</th>
                <th className="px-4 py-2.5 text-right font-medium">Tithes</th>
                <th className="px-4 py-2.5 text-right font-medium">Offerings</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {yr.months.map((m) => (
                <tr key={m.month} className={m.tithes + m.offerings === 0 ? 'text-mute' : ''}>
                  <td className="px-4 py-2.5">{MONTHS[m.month - 1]}</td>
                  <td className="px-4 py-2.5 text-right"><Amount centavos={m.tithes} /></td>
                  <td className="px-4 py-2.5 text-right"><Amount centavos={m.offerings} /></td>
                  <td className="px-4 py-2.5 text-right font-medium"><Amount centavos={m.tithes + m.offerings} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-primary/30 bg-primary-wash font-bold text-primary-dark">
              <tr>
                <td className="px-4 py-3">Total {year}</td>
                <td className="px-4 py-3 text-right"><Amount centavos={sumSplit(yearTotal.tithes)} /></td>
                <td className="px-4 py-3 text-right"><Amount centavos={sumSplit(yearTotal.offerings)} /></td>
                <td className="px-4 py-3 text-right"><Amount centavos={bucketTotal(yearTotal)} /></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </UpdatingRegion>
  )
}
