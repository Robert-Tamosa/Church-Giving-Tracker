import { createFileRoute, Link } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { CommitmentProgress } from '~/components/commitment-progress'
import { FundChip } from '~/components/fund-icon'
import { Badge, Card, Empty } from '~/components/ui'
import { commitmentStatus, describeStatus, worthABadge } from '~/lib/commitment-status'
import { todayYmd } from '~/lib/format'
import { FUND_LABELS } from '~/lib/money'
import { myCommitmentsQuery } from '~/lib/queries'
import { periodText } from '~/lib/schedule'
import { DashboardSkeleton } from '~/components/skeletons'

export const Route = createFileRoute('/_member/dashboard')({
  loader: ({ context }) => context.queryClient.ensureQueryData(myCommitmentsQuery),
  component: Dashboard,
  pendingComponent: DashboardSkeleton,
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
            const status = commitmentStatus(c, todayYmd())
            const done = status.kind === 'FULFILLED'
            const badge = describeStatus(status, 'member')
            return (
              <li key={c.id}>
                <Link
                  to="/commitments/$id"
                  params={{ id: c.id }}
                  className="block h-full rounded-xl border border-line bg-surface p-5 transition-shadow hover:border-primary hover:shadow-md hover:shadow-primary/15"
                >
                  <div className="flex items-start gap-3">
                    <FundChip fund={c.type} tone={done ? 'accent' : 'primary'} />
                    <div className="min-w-0 flex-1">
                      <p className="text-lg font-bold leading-tight tracking-tight">{c.name}</p>
                      <p className="mt-0.5 text-sm text-mute">{FUND_LABELS[c.type]}</p>
                    </div>
                    {worthABadge(status) && <Badge tone={badge.tone}>{badge.label}</Badge>}
                  </div>
                  <p className="mt-2 text-xs text-mute">{periodText(c)}</p>
                  <CommitmentProgress schedule={c.schedule} startDate={c.startDate} endDate={c.endDate} targetAmount={c.targetAmount} paid={c.paid} monthPaid={c.monthPaid} />
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <Card tone="soft" className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <span>Every payment recorded toward your commitments is in your giving history.</span>
        <Link to="/history" className="font-bold text-primary underline">
          View giving history
        </Link>
      </Card>
    </div>
  )
}
