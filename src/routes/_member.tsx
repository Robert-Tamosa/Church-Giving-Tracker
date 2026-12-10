import { createFileRoute, Outlet, redirect } from '@tanstack/react-router'
import { Shell } from '~/components/shell'
import { loadSession } from '~/lib/session'

/** Verified members only. The server functions re-check this on every call. */
export const Route = createFileRoute('/_member')({
  beforeLoad: async ({ context }) => {
    const user = await loadSession(context.queryClient)
    if (!user) throw redirect({ to: '/login' })
    if (user.role === 'admin') throw redirect({ to: '/admin/members' })
    if (user.status !== 'VERIFIED') throw redirect({ to: '/pending' })
    return { user }
  },
  component: MemberLayout,
})

function MemberLayout() {
  const { user } = Route.useRouteContext()
  return (
    <Shell
      user={user}
      nav={[
        { to: '/dashboard', label: 'My commitments' },
        { to: '/history', label: 'Giving history' },
        { to: '/account', label: 'Account' },
      ]}
    >
      <Outlet />
    </Shell>
  )
}
