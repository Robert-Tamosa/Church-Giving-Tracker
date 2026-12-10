import { redirect } from '@tanstack/react-router'
import type { QueryClient } from '@tanstack/react-query'
import { sessionQuery } from './queries'
import type { SessionUser } from '../server/fns/session'

export const loadSession = (qc: QueryClient) => qc.fetchQuery(sessionQuery)

/** Where each kind of account belongs. */
export function homeFor(user: SessionUser) {
  if (user.role === 'admin') return '/admin/members' as const
  if (user.status === 'VERIFIED') return '/dashboard' as const
  return '/pending' as const
}

export function redirectHome(user: SessionUser): never {
  throw redirect({ to: homeFor(user) })
}
