import { Amount, Badge } from './ui'
import { formatDay } from '~/lib/format'
import { FUND_LABELS, METHOD_LABELS, type Fund } from '~/lib/money'

export type EntryRow = {
  id: string
  fund: Fund
  kind: 'PAYMENT' | 'ADJUSTMENT' | 'REVERSAL'
  amount: number
  method: keyof typeof METHOD_LABELS | null
  reference: string | null
  givenTo: string | null
  note: string | null
  receivedOn: string
  commitmentTitle?: string | null
}

export function kindLabel(e: Pick<EntryRow, 'kind' | 'method'>) {
  if (e.kind === 'ADJUSTMENT') return 'Adjustment'
  if (e.kind === 'REVERSAL') return 'Reversal'
  return e.method ? METHOD_LABELS[e.method] : 'Payment'
}

/** Read-only transaction list used on the member's commitment and history pages. */
export function EntriesTable({ rows, showFund }: { rows: EntryRow[]; showFund?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <thead className="border-b border-line bg-primary-wash text-primary-dark">
          <tr>
            <th className="px-4 py-2.5 font-medium">Date</th>
            <th className="px-4 py-2.5 font-medium">{showFund ? 'Given to' : 'Type'}</th>
            <th className="px-4 py-2.5 font-medium">Details</th>
            <th className="px-4 py-2.5 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((e) => (
            <tr key={e.id}>
              <td className="whitespace-nowrap px-4 py-3">{formatDay(e.receivedOn)}</td>
              <td className="px-4 py-3">
                {showFund ? (
                  <>
                    <span className="font-medium">{e.commitmentTitle ?? FUND_LABELS[e.fund]}</span>
                    {e.commitmentTitle && <span className="block text-xs text-mute">{FUND_LABELS[e.fund]}</span>}
                  </>
                ) : (
                  <Badge tone={e.kind === 'PAYMENT' ? 'primary' : 'accent'}>{kindLabel(e)}</Badge>
                )}
              </td>
              <td className="px-4 py-3 text-mute">
                {showFund && e.kind !== 'PAYMENT' && <Badge tone="accent">{kindLabel(e)}</Badge>}{' '}
                {[showFund && e.kind === 'PAYMENT' ? kindLabel(e) : null, e.givenTo ? `Given to ${e.givenTo}` : null, e.reference ? `Ref ${e.reference}` : null, e.note]
                  .filter(Boolean)
                  .join(' · ') || (showFund ? '' : '—')}
              </td>
              <td className="px-4 py-3 text-right font-medium">
                <Amount centavos={e.amount} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
