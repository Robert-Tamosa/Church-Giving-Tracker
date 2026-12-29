import { createServerFn } from '@tanstack/react-start'
import { todayYmd } from '../../lib/format'
import { db } from '../db'
import { adminOnly } from '../guards'
import { followUpRows } from '../followup-queries'

/** Treasurer only. Members never see anyone else's standing. */
export const followUpFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .handler(() => followUpRows(db, todayYmd()))
