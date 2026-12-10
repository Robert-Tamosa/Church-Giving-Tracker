import { z } from 'zod'
import { parseAmountToCentavos } from './money'

/** Shared by the browser form and the server (never trust only one side). */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(30, 'Username must be 30 characters or fewer')
  .regex(/^[a-z0-9_.]+$/, 'Use only letters, numbers, dots and underscores')

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be 128 characters or fewer')

export const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter your full name')
  .max(100, 'Name must be 100 characters or fewer')

export const registerSchema = z
  .object({
    name: fullNameSchema,
    username: usernameSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  })

export const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1, 'Enter your password'),
})

/** Members never have a real mailbox, so the email is derived, never typed. */
export const MEMBER_EMAIL_DOMAIN = 'members.church.local'
export const hiddenEmailFor = (username: string) => `${username}@${MEMBER_EMAIL_DOMAIN}`

export const MEMBER_STATUSES = ['PENDING', 'VERIFIED', 'REJECTED'] as const
export type MemberStatus = (typeof MEMBER_STATUSES)[number]


const MAX_CENTAVOS = 100_000_000_00 // ₱100,000,000: catches typos like an extra zero or two

/** Positive PHP amount typed as text, e.g. "1500" or "1,500.50". */
export const amountTextSchema = z.string().refine((v) => {
  const c = parseAmountToCentavos(v)
  return c !== null && c > 0 && c <= MAX_CENTAVOS
}, 'Enter an amount like 1500 or 1500.50')

/** Signed, non-zero PHP amount for balance adjustments, e.g. "-200" or "350.25". */
export const signedAmountTextSchema = z.string().refine((v) => {
  const c = parseAmountToCentavos(v, { allowNegative: true })
  return c !== null && c !== 0 && Math.abs(c) <= MAX_CENTAVOS
}, 'Enter a non-zero amount like 200 or -200')

export const idempotencyKeySchema = z.string().uuid()
export const uuidSchema = z.string().uuid()
