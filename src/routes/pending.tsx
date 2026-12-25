import { createFileRoute, redirect, useNavigate, useRouter } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { AuthCard } from '~/components/auth-card'
import { useSignOut } from '~/components/shell'
import { Badge, Button } from '~/components/ui'
import { sessionQuery } from '~/lib/queries'
import { homeFor, loadSession } from '~/lib/session'

export const Route = createFileRoute('/pending')({
  beforeLoad: async ({ context }) => {
    const user = await loadSession(context.queryClient)
    if (!user) throw redirect({ to: '/login' })
    if (user.role === 'admin' || user.status === 'VERIFIED') throw redirect({ to: homeFor(user) })
  },
  component: PendingPage,
})

function PendingPage() {
  const qc = useQueryClient()
  const router = useRouter()
  const navigate = useNavigate()
  const signOut = useSignOut()
  const { data: user, refetch, isFetching } = useQuery({
    ...sessionQuery,
    // Re-check quietly while waiting, so approval shows up without a manual refresh.
    refetchInterval: (q) => (q.state.data?.status === 'PENDING' ? 15_000 : false),
  })

  useEffect(() => {
    if (user?.status === 'VERIFIED') {
      qc.invalidateQueries()
      router.invalidate().then(() => navigate({ to: '/' }))
    }
  }, [user?.status, qc, router, navigate])

  const rejected = user?.status === 'REJECTED'

  return (
    <AuthCard
      title={rejected ? 'Verification declined' : 'Waiting for verification'}
      subtitle={user ? `Signed in as ${user.name}` : undefined}
    >
      <div className="space-y-4 text-sm">
        <Badge tone={rejected ? 'brick' : 'accent'}>{rejected ? 'Declined' : 'Pending'}</Badge>
        {rejected ? (
          <p>
            The treasurer could not verify this account. Please contact the church office. They can reopen your request
            after checking your details.
          </p>
        ) : (
          <p>
            Your account was created. The church treasurer needs to confirm who you are before your commitments and giving
            history appear. This page checks automatically, so you can leave it open.
          </p>
        )}
        <div className="flex gap-2">
          <Button variant="secondary" busy={isFetching} onClick={() => refetch()}>
            Check again
          </Button>
          <Button variant="ghost" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </div>
    </AuthCard>
  )
}
