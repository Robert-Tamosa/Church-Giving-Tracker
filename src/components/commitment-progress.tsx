import { Amount, Progress } from './ui'

type Props = {
  schedule: 'MONTHLY' | 'PERIOD'
  targetAmount: number | null
  paid: number
  monthPaid: number
}

/** The big number sits in a tinted panel: indigo while something is still owed, gold once it is paid. */
function Headline({ label, centavos, done }: { label: string; centavos: number; done: boolean }) {
  return (
    <div className={`mt-4 rounded-lg px-3.5 py-3 ${done ? 'bg-accent-wash' : 'bg-primary-wash'}`}>
      <p className={`text-sm font-semibold ${done ? 'text-accent-ink' : 'text-mute'}`}>{label}</p>
      <p className={`text-3xl tracking-tight ${done ? 'text-accent-ink' : 'text-primary-dark'}`}>
        <Amount centavos={centavos} className="font-extrabold" />
      </p>
    </div>
  )
}

/** Same meaning everywhere: monthly = this month's progress, period = progress toward the total. */
export function CommitmentProgress({ schedule, targetAmount, paid, monthPaid }: Props) {
  if (targetAmount === null) {
    return <p className="mt-5 text-sm font-medium text-mute">The treasurer has not set your amount yet.</p>
  }
  if (schedule === 'MONTHLY') {
    const left = Math.max(targetAmount - monthPaid, 0)
    return (
      <>
        {left === 0 ? (
          <Headline label="Paid this month" centavos={monthPaid} done />
        ) : (
          <Headline label="Still due this month" centavos={left} done={false} />
        )}
        <div className="mt-3">
          <Progress paid={monthPaid} target={targetAmount} />
        </div>
        <p className="mt-2 text-sm text-mute">
          <Amount centavos={monthPaid} className="text-ink" /> of <Amount centavos={targetAmount} className="text-ink" /> this month ·{' '}
          <Amount centavos={paid} className="text-ink" /> given in total
        </p>
      </>
    )
  }
  const left = Math.max(targetAmount - paid, 0)
  return (
    <>
      {left === 0 ? <Headline label="Paid in full" centavos={paid} done /> : <Headline label="Remaining" centavos={left} done={false} />}
      <div className="mt-3">
        <Progress paid={paid} target={targetAmount} />
      </div>
      <p className="mt-2 text-sm text-mute">
        <Amount centavos={paid} className="text-ink" /> of <Amount centavos={targetAmount} className="text-ink" />
      </p>
    </>
  )
}
