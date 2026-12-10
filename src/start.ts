import { createCsrfMiddleware, createStart } from '@tanstack/react-start'
import { errorBoundaryMiddleware } from './server/error-middleware'
import { securityHeadersMiddleware } from './server/security-headers'

export const startInstance = createStart(() => ({
  requestMiddleware: [
    securityHeadersMiddleware,
    // Reject cross-site POSTs (server functions + auth endpoints). GET/HEAD page loads are untouched.
    createCsrfMiddleware({
      filter: ({ request }) => request.method !== 'GET' && request.method !== 'HEAD',
    }),
  ],
  functionMiddleware: [errorBoundaryMiddleware],
}))
