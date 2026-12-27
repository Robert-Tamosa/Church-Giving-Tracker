import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import { Coins, Gift } from 'lucide-react'
import { Amount, Badge, Empty, inputClass, Pager, StatCard } from '~/components/ui'
import { formatDay } from '~/lib/format'
import { FUND_LABELS, SERVICE_LABELS } from '~/lib/money'
import { myTithesQuery } from '~/lib/queries'
import { TithesSkeleton } from '~/components/skeletons'
import { UpdatingRegion } from '~/components/updating'
import { useListQuery } from '~/lib/use-list-query'

const searchSchema = z.object({
  page: z.number().int().min(0).default(0).catch(0),
  fund: z.enum(['TITHE', 'OFFERING']).optional().catch(undefined),
})

export const Route = createFileRoute('/_member/tithes-and-offerings')({
  validateSearch: searchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(myTithesQuery(0)),
  component: TithesAndOfferings,
  pendingComponent: TithesSkeleton,
})

function TithesAndOfferings() {
  const { page, fund } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { data, updating } = useListQuery(myTithesQuery(page, fund))
  if (!data) return <TithesSkeleton /> // only the very first time, e.g. a bookmarked filtered link

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl">Tithes and offerings</h1>
        <p className="mt-1 text-sm text-mute">What the treasurer has recorded for you, newest first.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard tone="primary" icon={Coins} label={`Tithes in ${data.year}`} amount={data.totals.TITHE} />
        <StatCard tone="accent" icon={Gift} label={`Offerings in ${data.year}`} amount={data.totals.OFFERING} />
      </div>

      <div className="flex items-end justify-between gap-3">
        <h2 className="text-xl">Records</h2>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Show</span>
          <select
            className={inputClass}
            value={fund ?? ''}
            onChange={(e) => navigate({ search: { page: 0, fund: (e.target.value || undefined) as 'TITHE' | 'OFFERING' | undefined } })}
          >
            <option value="">Tithes and offerings</option>
            <option value="TITHE">Tithes only</option>
            <option value="OFFERING">Offerings only</option>
          </select>
        </label>
      </div>

      <UpdatingRegion updating={updating}>
      {data.rows.length === 0 ? (
        <Empty title="Nothing recorded yet">Tithes and offerings the treasurer records for you will show up here.</Empty>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="border-b border-line bg-primary-wash text-primary-dark">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Service</th>
                  <th className="px-4 py-2.5 font-medium">Note</th>
                  <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap px-4 py-3">{formatDay(r.receivedOn)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={r.kind === 'REVERSAL' ? 'accent' : 'primary'}>
                        {r.kind === 'REVERSAL' ? `Reversal (${FUND_LABELS[r.fund]})` : FUND_LABELS[r.fund]}
                      </Badge>
                    </td> 
                    <td className="px-4 py-3 text-mute">{r.service ? SERVICE_LABELS[r.service] : '—'}</td>
                    <td className="px-4 py-3 text-mute">{r.note ?? '—'}</td>
                    <td className="px-4 py-3 text-right font-medium">
                      <Amount centavos={r.amount} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} hasMore={data.hasMore} onChange={(p) => navigate({ search: (s) => ({ ...s, page: p }) })} />
        </>
      )}
      </UpdatingRegion>
    </div>
  )
}
