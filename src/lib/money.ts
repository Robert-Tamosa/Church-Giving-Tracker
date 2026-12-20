const phpFormatter = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })

/** Centavos (integer) -> "₱1,250.50" */
export const formatPHP = (centavos: number) => phpFormatter.format(centavos / 100)

/**
 * "1250.5" -> 125050. Pure string/integer math so there is no float rounding.
 * Returns null if the text is not a valid amount with at most 2 decimals.
 */
export function parseAmountToCentavos(input: string, opts: { allowNegative?: boolean } = {}): number | null {
  const m = input.trim().replace(/,/g, '').match(/^(-)?(\d{1,10})(?:\.(\d{1,2}))?$/)
  if (!m) return null
  if (m[1] && !opts.allowNegative) return null
  const whole = Number(m[2])
  const frac = Number((m[3] ?? '').padEnd(2, '0') || '0')
  const total = whole * 100 + frac
  return m[1] ? -total : total
}

export const FUND_LABELS = {
  TITHE: 'Tithes',
  OFFERING: 'Offerings',
  BUILDING_FUND: 'Building Fund',
  FOREIGN_MISSIONS: 'Foreign Missions',
  LOCAL_MISSIONS: 'Local Missions',
  MISSIONS_CONFERENCE: 'Missions Conference',
  OTHERS: 'Others',
} as const
export type Fund = keyof typeof FUND_LABELS

/** What a commitment can be for. "Others" needs a custom name. */
export const COMMITMENT_TYPES = ['BUILDING_FUND', 'FOREIGN_MISSIONS', 'LOCAL_MISSIONS', 'MISSIONS_CONFERENCE', 'OTHERS'] as const
export type CommitmentType = (typeof COMMITMENT_TYPES)[number]

export const SERVICE_LABELS = {
  SUNDAY_MORNING: 'Sunday morning service',
  SUNDAY_AFTERNOON: 'Sunday afternoon service',
  WEDNESDAY: 'Wednesday service',
  SUNDAY: 'Sunday service', // entries recorded before the morning/afternoon split
} as const
export type Service = keyof typeof SERVICE_LABELS
/** The services new entries can use. */
export const SERVICES = ['SUNDAY_MORNING', 'SUNDAY_AFTERNOON', 'WEDNESDAY'] as const

export const METHOD_LABELS = {
  CASH: 'Cash',
  CHECK: 'Check',
  BANK_TRANSFER: 'Bank transfer',
  OTHER: 'Other',
} as const
