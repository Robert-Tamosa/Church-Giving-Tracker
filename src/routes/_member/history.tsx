import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import { EntriesTable } from '~/components/entries-table'
import { Empty, inputClass, Pager } from '~/components/ui'
import { COMMITMENT_TYPES, FUND_LABELS, type CommitmentType } from '~/lib/money'
import { historyQuery } from '~/lib/queries'
import { HistorySkeleton } from '~/components/skeletons'
import { TableSkeleton } from '~/components/skeletons'
import { UpdatingRegion } from '~/components/updating'
import { useListQuery } from '~/lib/use-list-query'

const searchSchema = z.object({
  page: z.number().int().min(0).default(0).catch(0),
  fund: z.enum(COMMITMENT_TYPES).optional().catch(undefined),
})

export const Route = createFileRoute('/_member/history')({
  validateSearch: searchSchema,
  // Only opening the page waits here. Changing the filter or page later is handled inside the page, so the old rows stay.
  loader: ({ context }) => context.queryClient.ensureQueryData(historyQuery(0)),
  component: History,
  pendingComponent: HistorySkeleton,
})

function History() {
  const { page, fund } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { data, updating } = useListQuery(historyQuery(page, fund))
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl">Giving history</h1>
          <p className="mt-1 text-sm text-mute">Payments toward your commitments, newest first.</p>
        </div>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Show</span>
          <select
            className={inputClass}
            value={fund ?? ''}
            onChange={(e) => navigate({ search: { page: 0, fund: (e.target.value || undefined) as CommitmentType | undefined } })}
          >
            <option value="">All commitments</option>
            {COMMITMENT_TYPES.map((f) => (
              <option key={f} value={f}>
                {FUND_LABELS[f]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <UpdatingRegion updating={updating}>
      {!data ? (
        <TableSkeleton rows={8} cols={4} />
      ) : data.rows.length === 0 ? (
        <Empty title="Nothing recorded yet">Gifts the treasurer records for you will show up here.</Empty>
      ) : (
        <>
          <EntriesTable rows={data.rows} showFund />
          <Pager page={page} hasMore={data.hasMore} onChange={(p) => navigate({ search: (s) => ({ ...s, page: p }) })} />
        </>
      )}
      </UpdatingRegion>
    </div>
  )
}
