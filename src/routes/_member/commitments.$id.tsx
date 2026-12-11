import { createFileRoute, Link } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { CommitmentProgress } from '~/components/commitment-progress'
import { EntriesTable } from '~/components/entries-table'
import { Badge, Empty } from '~/components/ui'
import { FUND_LABELS } from '~/lib/money'
import { commitmentQuery } from '~/lib/queries'
import { periodText } from '~/lib/schedule'

export const Route = createFileRoute('/_member/commitments/$id')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(commitmentQuery(params.id)),
  component: CommitmentDetail,
})

function CommitmentDetail() {
  const { id } = Route.useParams()
  const { data: c } = useSuspenseQuery(commitmentQuery(id))
  const done = c.schedule === 'PERIOD' && c.remaining !== null && c.remaining <= 0
  return (
    <div className="space-y-6">
      <Link to="/dashboard" className="text-sm font-semibold text-pine underline">
        All commitments
      </Link>
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl">{c.name}</h1>
          <Badge tone={done ? 'pine' : 'neutral'}>{done ? 'Fulfilled' : FUND_LABELS[c.type]}</Badge>
        </div>
        <p className="mt-1 text-sm text-mute">{periodText(c)}</p>
      </div>

      <div className="rounded-lg border border-line bg-surface p-5 pt-0">
        <CommitmentProgress schedule={c.schedule} targetAmount={c.targetAmount} paid={c.paid} monthPaid={c.monthPaid} />
      </div>

      <section className="space-y-3">
        <h2 className="text-xl">Payments to this commitment</h2>
        {c.entries.length === 0 ? (
          <Empty title="No payments yet">Payments the treasurer records for this commitment will be listed here.</Empty>
        ) : (
          <EntriesTable rows={c.entries} />
        )}
      </section>
    </div>
  )
}
