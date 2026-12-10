import { defineConfig } from 'drizzle-kit'

try {
  process.loadEnvFile('.env')
} catch {
  // .env is optional (CI can provide real env vars)
}

export default defineConfig({
  dialect: 'postgresql',
  schema: ['./src/server/db/auth-schema.ts', './src/server/db/schema.ts'],
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
  strict: true,
  verbose: true,
})
