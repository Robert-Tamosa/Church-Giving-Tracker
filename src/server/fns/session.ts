import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { auth } from '../auth'
import type { MemberStatus } from '../../lib/validators'

export type SessionUser = {
  id: string
  name: string
  username: string | null
  role: 'admin' | 'member'
  status: MemberStatus
}

/** Used by route guards and the pending screen. Always read fresh from the database. */
export const getSessionFn = createServerFn({ method: 'GET' }).handler(async (): Promise<SessionUser | null> => {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  const u = session?.user
  if (!u || u.banned) return null
  return {
    id: u.id,
    name: u.name,
    username: u.username ?? null,
    role: u.role === 'admin' ? 'admin' : 'member',
    status: u.status as MemberStatus,
  }
})
