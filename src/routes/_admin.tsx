import { createFileRoute, Outlet, redirect } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { BellRing, ChartColumn, ClipboardList, Receipt, ScrollText, Users } from 'lucide-react'
import { Shell } from '~/components/shell'
import { followUpQuery, memberCountsQuery } from '~/lib/queries'
import { homeFor, loadSession } from '~/lib/session'

/** Treasurer only. Every server function behind these pages re-checks the role. */
export const Route = createFileRoute('/_admin')({
  beforeLoad: async ({ context }) => {
    const user = await loadSession(context.queryClient)
    if (!user) throw redirect({ to: '/login' })
    if (user.role !== 'admin' || user.status !== 'VERIFIED') throw redirect({ to: homeFor(user) })
    return { user }
  },
  component: AdminLayout,
})

function AdminLayout() {
  const { user } = Route.useRouteContext()
  const { data: counts } = useQuery({ ...memberCountsQuery, refetchInterval: 60_000 })
  const { data: followUp } = useQuery({ ...followUpQuery, staleTime: 120_000 })
  return (
    <Shell
      user={user}
      nav={[
        { to: '/admin/members', label: 'Members', icon: Users, badge: counts?.PENDING },
        { to: '/admin/commitments', label: 'Commitments', icon: ClipboardList },
        { to: '/admin/follow-up', label: 'Follow-up', icon: BellRing, badge: followUp?.length },
        { to: '/admin/ledger', label: 'Gifts & ledger', icon: Receipt },
        { to: '/admin/services', label: 'Service totals', icon: ChartColumn },
        { to: '/admin/audit', label: 'Audit log', icon: ScrollText },
      ]}
    >
      <Outlet />
    </Shell>
  )
}
