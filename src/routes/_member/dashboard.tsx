import { createFileRoute, Link } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { CommitmentProgress } from '~/components/commitment-progress'
import { Badge, Card, Empty } from '~/components/ui'
import { FUND_LABELS } from '~/lib/money'
import { myCommitmentsQuery } from '~/lib/queries'
import { periodText } from '~/lib/schedule'

export const Route = createFileRoute('/_member/dashboard')({
  loader: ({ context }) => context.queryClient.ensureQueryData(myCommitmentsQuery),
  component: Dashboard,
})

function Dashboard() {
  const { user } = Route.useRouteContext()
  const { data: commitments } = useSuspenseQuery(myCommitmentsQuery)

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl">Hello, {user.name.split(' ')[0]}</h1>
        <p className="mt-2 text-mute">
          {commitments.length === 0
            ? 'Your commitments will appear here.'
            : `You have ${commitments.length} ${commitments.length === 1 ? 'commitment' : 'commitments'}.`}
        </p>
      </div>

      {commitments.length === 0 ? (
        <Empty title="No commitments yet">
          When the treasurer adds you to a commitment, such as the Building Fund or a missions drive, it will appear here.
        </Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {commitments.map((c) => {
            const done = c.schedule === 'PERIOD' && c.remaining !== null && c.remaining <= 0
            return (
              <li key={c.id}>
                <Link
                  to="/commitments/$id"
                  params={{ id: c.id }}
                  className="block h-full rounded-lg border border-line bg-surface p-5 transition-colors hover:border-pine"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-serif text-xl leading-tight">{c.name}</p>
                      <p className="mt-0.5 text-sm text-mute">{c.type === 'OTHERS' ? 'Others' : FUND_LABELS[c.type]}</p>
                    </div>
                    {done && <Badge tone="pine">Fulfilled</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-mute">{periodText(c)}</p>
                  <CommitmentProgress schedule={c.schedule} targetAmount={c.targetAmount} paid={c.paid} monthPaid={c.monthPaid} />
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <span>Every payment recorded toward your commitments is in your giving history.</span>
        <Link to="/history" className="font-semibold text-pine underline">
          View giving history
        </Link>
      </Card>
    </div>
  )
}
