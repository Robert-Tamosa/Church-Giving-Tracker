import { z } from 'zod'
import { COMMITMENT_TYPES, parseAmountToCentavos } from './money'
import { isRealYmd } from './schedule'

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

/** Tithes/offerings fields: blank means "none". */
export const optionalAmountTextSchema = z.string().refine((v) => {
  if (v.trim() === '') return true
  const c = parseAmountToCentavos(v)
  return c !== null && c > 0 && c <= MAX_CENTAVOS
}, 'Enter an amount like 1500 or 1500.50, or leave it blank')

export const ymdSchema = z.string().refine(isRealYmd, 'Choose a valid date')

/** Step 1 of the commitment flow: what it is, when it runs, who it is for. Amounts come later, per member. */
export const createCommitmentSchema = z
  .object({
    type: z.enum(COMMITMENT_TYPES),
    name: z.string().trim().max(80, 'Keep the name under 80 characters'),
    schedule: z.enum(['MONTHLY', 'PERIOD']),
    startDate: ymdSchema,
    endDate: ymdSchema.nullable(),
    scope: z.enum(['ALL', 'SELECTED']),
    memberIds: z.array(z.string().min(1)).max(500),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'OTHERS' && v.name.length < 2) {
      ctx.addIssue({ code: 'custom', path: ['name'], message: 'Name is required when the type is Others' })
    }
    if (v.schedule === 'PERIOD' && !v.endDate) {
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'Choose an end date' })
    }
    if (v.endDate && v.endDate < v.startDate) {
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'End date must be on or after the start date' })
    }
    if (v.scope === 'SELECTED' && v.memberIds.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['memberIds'], message: 'Choose at least one member' })
    }
  })
