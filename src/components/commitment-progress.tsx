import { Amount, Progress } from './ui'

type Props = {
  schedule: 'MONTHLY' | 'PERIOD'
  targetAmount: number | null
  paid: number
  monthPaid: number
}

/** Same meaning everywhere: monthly = this month's progress, period = progress toward the total. */
export function CommitmentProgress({ schedule, targetAmount, paid, monthPaid }: Props) {
  if (targetAmount === null) {
    return <p className="mt-5 text-sm text-mute">The treasurer has not set your amount yet.</p>
  }
  if (schedule === 'MONTHLY') {
    const left = Math.max(targetAmount - monthPaid, 0)
    return (
      <>
        <p className="mt-5 text-sm text-mute">{left === 0 ? 'This month is paid' : 'Still due this month'}</p>
        <p className="font-serif text-3xl">
          <Amount centavos={left} />
        </p>
        <div className="mt-3">
          <Progress paid={monthPaid} target={targetAmount} />
        </div>
        <p className="mt-2 text-sm text-mute">
          <Amount centavos={monthPaid} /> of <Amount centavos={targetAmount} /> this month · <Amount centavos={paid} /> given in total
        </p>
      </>
    )
  }
  const left = Math.max(targetAmount - paid, 0)
  return (
    <>
      <p className="mt-5 text-sm text-mute">{left === 0 ? 'Fully paid' : 'Remaining'}</p>
      <p className="font-serif text-3xl">
        <Amount centavos={left} />
      </p>
      <div className="mt-3">
        <Progress paid={paid} target={targetAmount} />
      </div>
      <p className="mt-2 text-sm text-mute">
        <Amount centavos={paid} /> of <Amount centavos={targetAmount} />
      </p>
    </>
  )
}
