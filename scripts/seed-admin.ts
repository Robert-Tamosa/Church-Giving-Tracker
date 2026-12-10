/**
 * Creates the first treasurer account. Public signups can only ever become
 * pending MEMBERS, so the admin has to be created out-of-band, once.
 *
 *   npm run seed:admin      (reads SEED_ADMIN_* and DATABASE_URL from .env)
 */
import { hashPassword } from 'better-auth/crypto'
import { eq } from 'drizzle-orm'
import { db } from '../src/server/db'
import { account, user } from '../src/server/db/auth-schema'
import { hiddenEmailFor, passwordSchema, usernameSchema, fullNameSchema } from '../src/lib/validators'

const name = fullNameSchema.parse(process.env.SEED_ADMIN_NAME ?? 'Church Treasurer')
const username = usernameSchema.parse(process.env.SEED_ADMIN_USERNAME ?? 'treasurer')
const password = passwordSchema.parse(process.env.SEED_ADMIN_PASSWORD)
if (password.length < 12) throw new Error('Use at least 12 characters for the treasurer password.')

const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.username, username))
if (existing) {
  console.error(`A user named "${username}" already exists. Nothing was changed.`)
  process.exit(1)
}

const id = crypto.randomUUID()
const passwordHash = await hashPassword(password)
await db.transaction(async (tx) => {
  await tx.insert(user).values({
    id,
    name,
    email: hiddenEmailFor(username),
    emailVerified: false,
    username,
    displayUsername: username,
    role: 'admin',
    status: 'VERIFIED',
  })
  await tx.insert(account).values({
    id: crypto.randomUUID(),
    accountId: id,
    providerId: 'credential',
    userId: id,
    password: passwordHash,
  })
})

console.log(`Treasurer "${username}" created. Sign in at /login, then remove SEED_ADMIN_PASSWORD from .env.`)
process.exit(0)
