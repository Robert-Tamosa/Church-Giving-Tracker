import { createMiddleware } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { fail } from '../lib/errors'
import { auth } from './auth'

/**
 * Authorization lives HERE, on the server, for every private function.
 * Route guards (beforeLoad) only exist to make navigation feel right.
 */
const sessionMiddleware = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return next({ context: { session } })
})

/** Any signed-in account, whatever its approval status (used by the pending screen). */
export const signedIn = createMiddleware({ type: 'function' })
  .middleware([sessionMiddleware])
  .server(async ({ next, context }) => {
    const user = context.session?.user
    if (!user) fail('Please sign in to continue.')
    if (user.banned) fail('This account has been disabled. Contact the church office.')
    return next({ context: { user } })
  })

/** A verified member: can only ever see their own data. */
export const memberOnly = createMiddleware({ type: 'function' })
  .middleware([signedIn])
  .server(async ({ next, context }) => {
    const { user } = context
    if (user.role !== 'member') fail('This page is for members.')
    if (user.status !== 'VERIFIED') fail('Your account has not been verified yet.')
    return next({ context: { user } })
  })

/** The treasurer. Must also be VERIFIED so a half-set-up admin row can do nothing. */
export const adminOnly = createMiddleware({ type: 'function' })
  .middleware([signedIn])
  .server(async ({ next, context }) => {
    const { user } = context
    if (user.role !== 'admin' || user.status !== 'VERIFIED') fail('Treasurer access required.')
    return next({ context: { user } })
  })
