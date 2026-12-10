import { createFileRoute, Link } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { EntriesTable } from '~/components/entries-table'
import { Amount, Badge, Empty, Progress } from '~/components/ui'
import { FUND_LABELS } from '~/lib/money'
import { commitmentQuery } from '~/lib/queries'

export const Route = createFileRoute('/_member/commitments/$id')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(commitmentQuery(params.id)),
  component: CommitmentDetail,
})

function CommitmentDetail() {
  const { id } = Route.useParams()
  const { data: c } = useSuspenseQuery(commitmentQuery(id))
  const done = c.remaining <= 0
  return (
    <div className="space-y-6">
      <Link to="/dashboard" className="text-sm font-semibold text-pine underline">
        All commitments
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl">{c.title}</h1>
        <Badge tone={done ? 'pine' : 'neutral'}>{done ? 'Fulfilled' : FUND_LABELS[c.fund]}</Badge>
      </div>

      <div className="space-y-3 rounded-lg border border-line bg-surface p-5">
        <Progress paid={c.paid} target={c.targetAmount} />
        <dl className="grid grid-cols-3 gap-4 text-sm">
          <div>
            <dt className="text-mute">Target</dt>
            <dd className="font-serif text-xl">
              <Amount centavos={c.targetAmount} />
            </dd>
          </div>
          <div>
            <dt className="text-mute">Paid</dt>
            <dd className="font-serif text-xl">
              <Amount centavos={c.paid} />
            </dd>
          </div>
          <div>
            <dt className="text-mute">Remaining</dt>
            <dd className="font-serif text-xl">
              <Amount centavos={Math.max(c.remaining, 0)} />
            </dd>
          </div>
        </dl>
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
