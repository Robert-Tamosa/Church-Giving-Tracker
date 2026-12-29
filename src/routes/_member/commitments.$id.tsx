import { createFileRoute, Link } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { CommitmentProgress } from '~/components/commitment-progress'
import { EntriesTable } from '~/components/entries-table'
import { FundChip } from '~/components/fund-icon'
import { Badge, Card, Empty } from '~/components/ui'
import { commitmentStatus, describeStatus, worthABadge } from '~/lib/commitment-status'
import { todayYmd } from '~/lib/format'
import { FUND_LABELS } from '~/lib/money'
import { commitmentQuery } from '~/lib/queries'
import { periodText } from '~/lib/schedule'
import { CommitmentDetailSkeleton } from '~/components/skeletons'

export const Route = createFileRoute('/_member/commitments/$id')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(commitmentQuery(params.id)),
  component: CommitmentDetail,
  pendingComponent: CommitmentDetailSkeleton,
})

function CommitmentDetail() {
  const { id } = Route.useParams()
  const { data: c } = useSuspenseQuery(commitmentQuery(id))
  const status = commitmentStatus(c, todayYmd())
  const done = status.kind === 'FULFILLED'
  const badge = describeStatus(status, 'member')
  return (
    <div className="space-y-6">
      <Link to="/dashboard" className="text-sm font-bold text-primary underline">
        All commitments
      </Link>
      <div className="flex items-center gap-4">
        <FundChip fund={c.type} tone={done ? 'accent' : 'primary'} />
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl">{c.name}</h1>
            <Badge tone="primary">{FUND_LABELS[c.type]}</Badge>
            {worthABadge(status) && <Badge tone={badge.tone}>{badge.label}</Badge>}
          </div>
          <p className="mt-1 text-sm text-mute">{periodText(c)}</p>
        </div>
      </div>

      <Card className="p-5 pt-1">
        <CommitmentProgress schedule={c.schedule} startDate={c.startDate} endDate={c.endDate} targetAmount={c.targetAmount} paid={c.paid} monthPaid={c.monthPaid} />
      </Card>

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
