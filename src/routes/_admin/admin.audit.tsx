import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import { Empty, Pager } from '~/components/ui'
import { formatDateTime } from '~/lib/format'
import { formatPHP } from '~/lib/money'
import { auditQuery } from '~/lib/queries'
import { AuditSkeleton } from '~/components/skeletons'
import { TableSkeleton } from '~/components/skeletons'
import { UpdatingRegion } from '~/components/updating'
import { useListQuery } from '~/lib/use-list-query'

const searchSchema = z.object({ page: z.number().int().min(0).default(0).catch(0) })

export const Route = createFileRoute('/_admin/admin/audit')({
  validateSearch: searchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(auditQuery(0)),
  component: Audit,
  pendingComponent: AuditSkeleton,
})

const ACTIONS: Record<string, string> = {
  'member.verified': 'Verified a member',
  'member.rejected': 'Declined a signup',
  'member.pending': 'Reopened a signup',
  'member.password_reset': 'Reset a member password',
  'commitment.created': 'Created a commitment',
  'commitment.members_added': 'Added members to a commitment',
  'commitment.amount_set': 'Set a member amount',
  'commitment.amount_changed': 'Changed a member amount',
  'ledger.service_giving_recorded': 'Recorded service tithes/offerings',
  'ledger.tithes_offerings_recorded': 'Recorded tithes/offerings',
  'ledger.gift_recorded': 'Recorded a gift',
  'ledger.balance_adjusted': 'Adjusted a balance',
  'ledger.entry_reversed': 'Reversed an entry',
}
const MONEY_KEYS = new Set(['amount', 'from', 'to', 'tithes', 'offerings'])

function describe(meta: Record<string, string | number | boolean | null>) {
  return Object.entries(meta)
    .filter(([k, v]) => v !== null && v !== false && !['memberId', 'commitmentId', 'reverses'].includes(k))
    .map(([k, v]) => `${k}: ${MONEY_KEYS.has(k) && typeof v === 'number' ? formatPHP(v) : v}`)
    .join(' · ')
}

function Audit() {
  const { page } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { data, updating } = useListQuery(auditQuery(page))
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl">Audit log</h1>
        <p className="mt-1 text-sm text-mute">Every approval, assignment and money entry, with who did it. Entries cannot be changed or deleted.</p>
      </div>
      <UpdatingRegion updating={updating}>
      {!data ? (
        <TableSkeleton rows={10} cols={4} />
      ) : data.rows.length === 0 ? (
        <Empty title="Nothing logged yet" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="border-b border-line bg-primary-wash text-primary-dark">
                <tr>
                  <th className="px-4 py-2.5 font-medium">When</th>
                  <th className="px-4 py-2.5 font-medium">Who</th>
                  <th className="px-4 py-2.5 font-medium">What</th>
                  <th className="px-4 py-2.5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap px-4 py-3">{formatDateTime(r.createdAt)}</td>
                    <td className="px-4 py-3">{r.actorName}</td>
                    <td className="px-4 py-3 font-medium">{ACTIONS[r.action] ?? r.action}</td>
                    <td className="px-4 py-3 text-mute">{describe(r.metadata)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} hasMore={data.hasMore} onChange={(p) => navigate({ search: { page: p } })} />
        </>
      )}
      </UpdatingRegion>
    </div>
  )
}
