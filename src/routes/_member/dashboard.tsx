import { createFileRoute, Link } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Amount, Badge, Card, Empty, Progress } from '~/components/ui'
import { FUND_LABELS } from '~/lib/money'
import { myCommitmentsQuery } from '~/lib/queries'

export const Route = createFileRoute('/_member/dashboard')({
  loader: ({ context }) => context.queryClient.ensureQueryData(myCommitmentsQuery),
  component: Dashboard,
})

function Dashboard() {
  const { user } = Route.useRouteContext()
  const { data: commitments } = useSuspenseQuery(myCommitmentsQuery)
  const target = commitments.reduce((s, c) => s + c.targetAmount, 0)
  const paid = commitments.reduce((s, c) => s + c.paid, 0)

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl">Hello, {user.name.split(' ')[0]}</h1>
        {commitments.length > 0 && (
          <p className="mt-2 text-mute">
            You have given <Amount centavos={paid} className="font-semibold text-ink" /> toward{' '}
            <Amount centavos={target} className="font-semibold text-ink" /> promised across {commitments.length}{' '}
            {commitments.length === 1 ? 'commitment' : 'commitments'}.
          </p>
        )}
      </div>

      {commitments.length === 0 ? (
        <Empty title="No commitments yet">
          When the treasurer assigns you a Faith Promise, Building Fund or special drive, it will appear here.
        </Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {commitments.map((c) => {
            const done = c.remaining <= 0
            return (
              <li key={c.id}>
                <Link
                  to="/commitments/$id"
                  params={{ id: c.id }}
                  className="block h-full rounded-lg border border-line bg-surface p-5 transition-colors hover:border-pine"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-serif text-xl leading-tight">{c.title}</p>
                      <p className="mt-0.5 text-sm text-mute">{FUND_LABELS[c.fund]}</p>
                    </div>
                    {done && <Badge tone="pine">Fulfilled</Badge>}
                  </div>
                  <p className="mt-5 text-sm text-mute">{done ? 'Fully paid' : 'Remaining'}</p>
                  <p className="font-serif text-3xl">
                    <Amount centavos={Math.max(c.remaining, 0)} />
                  </p>
                  <div className="mt-3">
                    <Progress paid={c.paid} target={c.targetAmount} />
                  </div>
                  <p className="mt-2 text-sm text-mute">
                    <Amount centavos={c.paid} /> of <Amount centavos={c.targetAmount} />
                  </p>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <span>Tithes, offerings and every payment you have made are in your giving history.</span>
        <Link to="/history" className="font-semibold text-pine underline">
          View giving history
        </Link>
      </Card>
    </div>
  )
}
