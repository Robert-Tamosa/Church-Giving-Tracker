import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { EntriesTable } from '~/components/entries-table'
import { Empty, inputClass, Pager } from '~/components/ui'
import { FUND_LABELS, type Fund } from '~/lib/money'
import { historyQuery } from '~/lib/queries'

const FUNDS = Object.keys(FUND_LABELS) as [Fund, ...Fund[]]
const searchSchema = z.object({
  page: z.number().int().min(0).default(0).catch(0),
  fund: z.enum(FUNDS).optional().catch(undefined),
})

export const Route = createFileRoute('/_member/history')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ page: search.page, fund: search.fund }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(historyQuery(deps.page, deps.fund)),
  component: History,
})

function History() {
  const { page, fund } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { data } = useSuspenseQuery(historyQuery(page, fund))
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl">Giving history</h1>
          <p className="mt-1 text-sm text-mute">Tithes, offerings and commitment payments, newest first.</p>
        </div>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Show</span>
          <select
            className={inputClass}
            value={fund ?? ''}
            onChange={(e) => navigate({ search: { page: 0, fund: (e.target.value || undefined) as Fund | undefined } })}
          >
            <option value="">Everything</option>
            {FUNDS.map((f) => (
              <option key={f} value={f}>
                {FUND_LABELS[f]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {data.rows.length === 0 ? (
        <Empty title="Nothing recorded yet">Gifts the treasurer records for you will show up here.</Empty>
      ) : (
        <>
          <EntriesTable rows={data.rows} showFund />
          <Pager page={page} hasMore={data.hasMore} onChange={(p) => navigate({ search: (s) => ({ ...s, page: p }) })} />
        </>
      )}
    </div>
  )
}
