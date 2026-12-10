import { createMiddleware } from '@tanstack/react-start'
import { setResponseHeaders } from '@tanstack/react-start/server'

const isProd = process.env.NODE_ENV === 'production'

/** Browser-side hardening for every response. Pages hold private financial data, so they are never cached. */
export const securityHeadersMiddleware = createMiddleware({ type: 'request' }).server(async ({ next }) => {
  setResponseHeaders(
    new Headers({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      // Not a full script policy (SSR inlines hydration data), but blocks framing, plugins and base-tag tricks.
      'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
      'Cache-Control': 'private, no-store',
      ...(isProd ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
    }),
  )
  return next()
})
