import { commitmentStatus } from '~/lib/commitment-status'
import { formatDay, todayYmd } from '~/lib/format'
import { Amount, Progress } from './ui'

type Props = {
  schedule: 'MONTHLY' | 'PERIOD'
  startDate: string
  endDate: string | null
  targetAmount: number | null
  paid: number
  monthPaid: number
}

type Tone = 'primary' | 'gold' | 'attention'
const panel: Record<Tone, string> = {
  primary: 'bg-primary-wash',
  gold: 'bg-accent-wash',
  // A calm warm-gray panel with an indigo edge: noticeable, but not an alarm.
  attention: 'bg-white-100 border-l-4 border-primary',
}

/** The big number sits in a tinted panel: indigo while something is owed, gold once paid up, warm gray when behind. */
function Headline({ label, centavos, tone }: { label: string; centavos: number; tone: Tone }) {
  const gold = tone === 'gold'
  return (
    <div className={`mt-4 rounded-lg px-3.5 py-3 ${panel[tone]}`}>
      <p className={`text-sm font-semibold ${gold ? 'text-accent-ink' : 'text-mute'}`}>{label}</p>
      <p className={`text-3xl tracking-tight ${gold ? 'text-accent-ink' : 'text-primary-dark'}`}>
        <Amount centavos={centavos} className="font-extrabold" />
      </p>
    </div>
  )
}

/**
 * Period: progress toward the total. Monthly: progress toward everything that has fallen due so far, because a missed
 * month carries over and a catch-up payment clears the oldest month first.
 */
export function CommitmentProgress({ schedule, startDate, endDate, targetAmount, paid, monthPaid }: Props) {
  const status = commitmentStatus({ schedule, startDate, endDate, targetAmount, paid }, todayYmd())
  const monthly = schedule === 'MONTHLY'

  let headline: React.ReactNode = null
  switch (status.kind) {
    case 'NO_AMOUNT':
      return <p className="mt-5 text-sm font-medium text-mute">The treasurer has not set your amount yet.</p>
    case 'UPCOMING':
      headline = <Headline label={`Starts ${formatDay(status.startsOn!)}${monthly ? ' · per month' : ''}`} centavos={targetAmount ?? 0} tone="primary" />
      break
    case 'IN_PROGRESS':
      headline = <Headline label="Remaining" centavos={status.owed} tone="primary" />
      break
    case 'DUE_THIS_MONTH':
      headline = <Headline label="Still due this month" centavos={status.owed} tone="primary" />
      break
    case 'ON_TRACK':
      headline = status.paidAhead > 0 ? (
        <Headline label="Paid ahead" centavos={status.paidAhead} tone="gold" />
      ) : (
        <Headline label="Paid up to date · given in total" centavos={paid} tone="gold" />
      )
      break
    case 'FULFILLED':
      headline = <Headline label="Paid in full" centavos={paid} tone="gold" />
      break
    case 'BEHIND':
      headline = (
        <Headline
          label={`Catch up when you can · ${status.monthsBehind} ${status.monthsBehind === 1 ? 'month' : 'months'} behind`}
          centavos={status.owed}
          tone="attention"
        />
      )
      break
    case 'ENDED_UNPAID':
      headline = <Headline label={`Ended ${formatDay(status.endedOn!)} · still to give`} centavos={status.owed} tone="attention" />
      break
  }

  return (
    <>
      {headline}
      {status.progressOf > 0 && (
        <div className="mt-3">
          <Progress paid={Math.min(Math.max(paid, 0), status.progressOf)} target={status.progressOf} />
        </div>
      )}
      <p className="mt-2 text-sm text-mute">
        {monthly ? (
          <>
            <Amount centavos={paid} className="text-ink" /> given of <Amount centavos={status.progressOf} className="text-ink" /> due so far ·{' '}
            <Amount centavos={targetAmount ?? 0} className="text-ink" /> a month
          </>
        ) : (
          <>
            <Amount centavos={paid} className="text-ink" /> of <Amount centavos={targetAmount ?? 0} className="text-ink" />
          </>
        )}
      </p>
    </>
  )
}
