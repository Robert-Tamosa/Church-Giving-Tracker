import { createFileRoute, redirect } from '@tanstack/react-router'
import { loadSession, redirectHome } from '~/lib/session'

/** The front door only routes people to the right place. */
export const Route = createFileRoute('/')({
  beforeLoad: async ({ context }) => {
    const user = await loadSession(context.queryClient)
    if (!user) throw redirect({ to: '/login' })
    redirectHome(user)
  },
})
