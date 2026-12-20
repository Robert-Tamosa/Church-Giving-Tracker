import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { ymdSchema } from '../../lib/validators'
import { db } from '../db'
import { adminOnly } from '../guards'
import { dayTotals, yearTotals } from '../services-queries'

/** Treasurer only. Members have no way to reach these totals. */
export const serviceTotalsFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(z.object({ date: ymdSchema }))
  .handler(({ data }) => dayTotals(db, data.date))

export const yearSummaryFn = createServerFn({ method: 'GET' })
  .middleware([adminOnly])
  .validator(z.object({ year: z.number().int().min(2000).max(2100) }))
  .handler(({ data }) => yearTotals(db, data.year))
