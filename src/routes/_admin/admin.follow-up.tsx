import { createFileRoute, Link } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { BellRing, CircleCheck, Users, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { FundChip } from '~/components/fund-icon'
import { FollowUpSkeleton } from '~/components/skeletons'
import { Amount, Badge, Card, Empty, inputClass, type CardTone } from '~/components/ui'
import { describeStatus } from '~/lib/commitment-status'
import { formatDay, todayYmd } from '~/lib/format'
import { formatPHP, FUND_LABELS } from '~/lib/money'
import { followUpQuery } from '~/lib/queries'
import { daysBetween } from '~/lib/schedule'

export const Route = createFileRoute('/_admin/admin/follow-up')({
  loader: ({ context }) => context.queryClient.ensureQueryData(followUpQuery),
  component: FollowUp,
  pendingComponent: FollowUpSkeleton,
})

type Filter = 'ALL' | 'BEHIND' | 'ENDED_UNPAID'
const FILTERS: Record<Filter, string> = { ALL: 'Everything', BEHIND: 'Monthly, behind', ENDED_UNPAID: 'Ended with a balance' }

function Tile({ tone, icon: Icon, label, children }: { tone: CardTone; icon: LucideIcon; label: string; children: ReactNode }) {
  const dark = tone === 'primary'
  return (
    <Card tone={tone} className="p-5">
      <div className="flex items-center gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${dark ? 'bg-white/15 text-white' : 'bg-accent text-ink'}`}>
          <Icon aria-hidden className="size-5" />
        </span>
        <p className={`text-sm font-semibold ${dark ? 'text-white/85' : 'text-mute'}`}>{label}</p>
      </div>
      <p className={`mt-3 text-3xl font-extrabold tracking-tight ${dark ? 'text-white' : 'text-primary-dark'}`}>{children}</p>
    </Card>
  )
}

function FollowUp() {
  const { data } = useSuspenseQuery(followUpQuery)
  const [filter, setFilter] = useState<Filter>('ALL')
  const today = todayYmd()

  const rows = data.filter((r) => filter === 'ALL' || r.status.kind === filter)
  const owed = rows.reduce((sum, r) => sum + r.status.owed, 0)
  const people = new Set(rows.map((r) => r.memberId)).size

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl">Follow-up</h1>
        <p className="mt-1 text-sm text-mute">
          Members who are behind on a monthly commitment, or whose commitment period ended with a balance. A kind, personal word is usually all it takes. Late
          payments are always welcome and still count.
        </p>
      </div>

      {data.length === 0 ? (
        <Card tone="accent" className="flex items-center gap-4 p-6">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-accent text-ink">
            <CircleCheck aria-hidden className="size-6" />
          </span>
          <div>
            <p className="text-lg font-bold tracking-tight text-accent-ink">Everyone is up to date</p>
            <p className="text-sm text-accent-ink/90">No monthly commitment is behind and no period has ended with a balance.</p>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Tile tone="primary" icon={Users} label={people === 1 ? 'Member to follow up' : 'Members to follow up'}>
              {people}
            </Tile>
            <Tile tone="accent" icon={BellRing} label="Total still owed">
              <Amount centavos={owed} className="font-extrabold" />
            </Tile>
          </div>

          <div className="flex items-end justify-between gap-3">
            <h2 className="text-xl">
              {rows.length} {rows.length === 1 ? 'commitment' : 'commitments'}
            </h2>
            <label className="text-sm">
              <span className="mb-1 block font-semibold">Show</span>
              <select className={inputClass} value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
                {(Object.keys(FILTERS) as Filter[]).map((f) => (
                  <option key={f} value={f}>
                    {FILTERS[f]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {rows.length === 0 ? (
            <Empty title="Nothing in this group">Try another filter.</Empty>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line bg-surface">
              <table className="w-full min-w-[52rem] text-left text-sm">
                <thead className="border-b border-line bg-primary-wash text-primary-dark">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Member</th>
                    <th className="px-4 py-2.5 font-semibold">Commitment</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Still owed</th>
                    <th className="px-4 py-2.5 font-semibold">Last payment</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => {
                    const status = describeStatus(r.status, 'treasurer')
                    const days = r.lastPaymentOn ? daysBetween(r.lastPaymentOn, today) : null
                    return (
                      <tr key={`${r.commitmentId}:${r.memberId}`}>
                        <td className="px-4 py-3">
                          <p className="font-semibold">{r.memberName}</p>
                          <p className="text-xs text-mute">@{r.username}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <FundChip fund={r.type} />
                            <div>
                              <p className="font-semibold">{r.commitmentName}</p>
                              <p className="text-xs text-mute">
                                {FUND_LABELS[r.type]} · {formatPHP(r.targetAmount ?? 0)} {r.schedule === 'MONTHLY' ? 'a month' : 'in total'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={status.tone}>{status.label}</Badge>
                          {r.status.endedOn && <p className="mt-1 text-xs text-mute">Ended {formatDay(r.status.endedOn)}</p>}
                        </td>
                        <td className="px-4 py-3 text-right text-base">
                          <Amount centavos={r.status.owed} className="font-bold" />
                        </td>
                        <td className="px-4 py-3">
                          {r.lastPaymentOn ? (
                            <>
                              {formatDay(r.lastPaymentOn)}
                              <p className="text-xs text-mute">{days === 0 ? 'today' : `${days} ${days === 1 ? 'day' : 'days'} ago`}</p>
                            </>
                          ) : (
                            <span className="text-mute">No payment yet</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link to="/admin/commitments" search={{ open: r.commitmentId }} className="font-semibold text-primary underline">
                            Open
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
