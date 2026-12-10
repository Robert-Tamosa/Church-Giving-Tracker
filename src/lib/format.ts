// Fixed time zone so server-rendered and browser-rendered text always match.
const TZ = 'Asia/Manila'
const dateFmt = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'UTC' })
const dateTimeFmt = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ })

/** "2026-12-08" (a calendar date, no time) -> "Dec 8, 2026" */
export const formatDay = (ymd: string) => dateFmt.format(new Date(`${ymd}T00:00:00Z`))
/** ISO timestamp -> "Dec 8, 2026, 3:30 PM" in Manila time */
export const formatDateTime = (iso: string) => dateTimeFmt.format(new Date(iso))
export const todayYmd = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
