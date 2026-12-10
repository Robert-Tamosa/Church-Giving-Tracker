import { Pool, neonConfig } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import ws from 'ws'
import { env } from '../env'
import * as authSchema from './auth-schema'
import * as appSchema from './schema'

// Interactive transactions (used for every money write) need the WebSocket
// driver; the plain neon-http driver cannot run BEGIN ... COMMIT blocks.
neonConfig.webSocketConstructor = ws

export const schema = { ...authSchema, ...appSchema }

const globalForDb = globalThis as unknown as { __pool?: Pool }
const pool = globalForDb.__pool ?? new Pool({ connectionString: env.DATABASE_URL })
if (env.NODE_ENV !== 'production') globalForDb.__pool = pool

export const db = drizzle({ client: pool, schema })
export type Db = typeof db
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
