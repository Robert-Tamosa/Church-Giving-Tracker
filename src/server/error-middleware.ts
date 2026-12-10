import { createMiddleware } from '@tanstack/react-start'
import { isRedirect } from '@tanstack/react-router'
import { AppError } from '../lib/errors'

/**
 * Global for every server function. Friendly validation messages and our own
 * AppErrors pass through; anything else (SQL errors, stack traces, table names)
 * is logged on the server and replaced with a generic message.
 */
export const errorBoundaryMiddleware = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  try {
    return await next()
  } catch (error) {
    if (error instanceof AppError || isRedirect(error)) throw error
    const issues = (error as { issues?: Array<{ message: string }> } | null)?.issues
    if (Array.isArray(issues) && issues[0]) throw new AppError(issues[0].message)
    console.error('[server fn error]', error)
    throw new AppError('Something went wrong. Please try again.')
  }
})
