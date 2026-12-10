import { betterAuth } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { admin, username } from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { db, schema } from './db'
import { env } from './env'
import { hiddenEmailFor, registerSchema } from '../lib/validators'

const isProd = env.NODE_ENV === 'production'

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.BETTER_AUTH_URL],
  database: drizzleAdapter(db, { provider: 'pg', schema }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true, // new members land on the "waiting for verification" screen
    revokeSessionsOnPasswordReset: true,
  },

  user: {
    additionalFields: {
      // Approval state. input:false = a client can NEVER set it, only server code can.
      status: {
        type: 'string',
        required: true,
        defaultValue: 'PENDING',
        input: false,
      },
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // slide the expiry once a day
    // cookieCache stays OFF on purpose: approval status must be read fresh from the DB.
  },

  // Brute-force protection. "database" storage works on serverless (no shared memory).
  rateLimit: {
    enabled: true,
    storage: 'database',
    window: 60,
    max: 60,
    customRules: {
      '/sign-in/username': { window: 60, max: 5 },
      '/sign-up/email': { window: 60 * 60, max: 10 },
      '/change-password': { window: 60, max: 5 },
    },
  },

  advanced: {
    useSecureCookies: isProd,
    // Behind Vercel/Netlify/Cloudflare the real client IP is in this header.
    ipAddress: { ipAddressHeaders: ['x-forwarded-for', 'cf-connecting-ip'] },
  },

  hooks: {
    // Runs on the SERVER for every sign-up, whatever the client sent.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/sign-up/email') return
      const parsed = registerSchema.safeParse({
        ...(ctx.body as object),
        confirmPassword: (ctx.body as { password?: string } | undefined)?.password,
      })
      if (!parsed.success) {
        throw new APIError('BAD_REQUEST', {
          message: parsed.error.issues[0]?.message ?? 'Invalid registration details',
        })
      }
      const { name, username: uname, password } = parsed.data
      return {
        context: {
          ...ctx,
          // Force the derived email so nobody can register with someone else's address.
          body: { name, username: uname, password, email: hiddenEmailFor(uname) },
        },
      }
    }),
  },

  plugins: [
    username({ minUsernameLength: 3, maxUsernameLength: 30 }),
    // Treasurer = role "admin". Everyone else defaults to "member".
    admin({ defaultRole: 'member', adminRoles: ['admin'] }),
    tanstackStartCookies(), // must be the last plugin
  ],
})

export type Auth = typeof auth
