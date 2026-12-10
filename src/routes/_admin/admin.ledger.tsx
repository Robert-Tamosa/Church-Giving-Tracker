import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { z } from 'zod'
import { kindLabel } from '~/components/entries-table'
import {
  Amount, Badge, Button, Card, ConfirmDialog, Empty, errorMessage, Field, inputClass, Notice, Pager, Summary,
} from '~/components/ui'
import { fieldErrors } from '~/lib/forms'
import { formatDateTime, formatDay, todayYmd } from '~/lib/format'
import { COMMITMENT_FUNDS, formatPHP, FUND_LABELS, METHOD_LABELS, parseAmountToCentavos, type Fund } from '~/lib/money'
import { adminLedgerQuery, memberOptionsQuery } from '~/lib/queries'
import { adjustBalanceFn, recordGiftFn, reverseEntryFn } from '~/server/fns/ledger'

const searchSchema = z.object({ page: z.number().int().min(0).default(0).catch(0) })

export const Route = createFileRoute('/_admin/admin/ledger')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ page: search.page }),
  loader: ({ context, deps }) =>
    Promise.all([
      context.queryClient.ensureQueryData(adminLedgerQuery(deps.page)),
      context.queryClient.ensureQueryData(memberOptionsQuery),
    ]),
  component: Ledger,
})

const ALL_FUNDS = Object.keys(FUND_LABELS) as Fund[]
const isCommitmentFund = (f: string) => (COMMITMENT_FUNDS as readonly string[]).includes(f)
const newKey = () => crypto.randomUUID()

function Ledger() {
  const { page } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const qc = useQueryClient()
  const { data: ledger } = useSuspenseQuery(adminLedgerQuery(page))
  const [mode, setMode] = useState<'gift' | 'adjust'>('gift')
  const [notice, setNotice] = useState<string | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] })

  // ---- reversal dialog ----
  const [reversing, setReversing] = useState<(typeof ledger.rows)[number] | null>(null)
  const [reason, setReason] = useState('')
  const [reverseKey, setReverseKey] = useState(newKey)
  const reverseMut = useMutation({
    mutationFn: reverseEntryFn,
    onSuccess: async () => {
      setNotice('Entry reversed. A matching opposite entry was added to the ledger.')
      setReversing(null)
      setReason('')
      setReverseKey(newKey())
      await refresh()
    },
  })

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-3xl">Gifts & ledger</h1>
        <p className="mt-1 text-sm text-mute">Entries are permanent. If something is wrong, reverse it and record it again.</p>
      </div>

      {notice && <Notice tone="success">{notice}</Notice>}

      <Card className="space-y-5 p-6">
        <div role="tablist" aria-label="Entry type" className="flex gap-1 border-b border-line">
          {(
            [
              ['gift', 'Record a gift'],
              ['adjust', 'Adjust a balance'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m)
                setNotice(null)
              }}
              className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${mode === m ? 'border-pine text-ink' : 'border-transparent text-mute hover:text-ink'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === 'gift' ? <GiftForm onDone={(t) => { setNotice(t); refresh() }} /> : <AdjustForm onDone={(t) => { setNotice(t); refresh() }} />}
      </Card>

      <section className="space-y-3">
        <h2 className="text-xl">Recent entries</h2>
        {ledger.rows.length === 0 ? (
          <Empty title="No entries yet">Recorded gifts and adjustments will be listed here.</Empty>
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border border-line bg-surface">
              <table className="w-full min-w-[48rem] text-left text-sm">
                <thead className="border-b border-line text-mute">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Entered</th>
                    <th className="px-4 py-2.5 font-medium">Member</th>
                    <th className="px-4 py-2.5 font-medium">Given to</th>
                    <th className="px-4 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {ledger.rows.map((e) => (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap px-4 py-3">
                        {formatDateTime(e.createdAt)}
                        <span className="block text-xs text-mute">Received {formatDay(e.receivedOn)}</span>
                      </td>
                      <td className="px-4 py-3">{e.memberName}</td>
                      <td className="px-4 py-3">{e.commitmentTitle ?? FUND_LABELS[e.fund]}</td>
                      <td className="px-4 py-3">
                        <Badge tone={e.kind === 'PAYMENT' ? 'pine' : 'amber'}>{kindLabel(e)}</Badge>
                        {e.note && <span className="mt-1 block max-w-48 truncate text-xs text-mute" title={e.note}>{e.note}</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-medium">
                        <Amount centavos={e.amount} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {e.kind === 'REVERSAL' ? null : e.reversed ? (
                          <Badge tone="brick">Reversed</Badge>
                        ) : (
                          <Button variant="ghost" onClick={() => { setNotice(null); setReversing(e) }}>
                            Reverse
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} hasMore={ledger.hasMore} onChange={(p) => navigate({ search: { page: p } })} />
          </>
        )}
      </section>

      <ConfirmDialog
        open={!!reversing}
        title="Reverse this entry?"
        confirmLabel="Reverse entry"
        tone="danger"
        busy={reverseMut.isPending}
        error={reverseMut.error ? errorMessage(reverseMut.error) : null}
        onCancel={() => {
          setReversing(null)
          reverseMut.reset()
        }}
        onConfirm={() => reversing && reverseMut.mutate({ data: { idempotencyKey: reverseKey, entryId: reversing.id, note: reason } })}
      >
        {reversing && (
          <>
            <Summary
              rows={[
                ['Member', reversing.memberName],
                ['Given to', reversing.commitmentTitle ?? FUND_LABELS[reversing.fund]],
                ['Amount', formatPHP(reversing.amount)],
              ]}
            />
            <Field label="Reason" hint="Saved with the reversal and visible to the member.">
              {(p) => <textarea {...p} rows={2} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />}
            </Field>
          </>
        )}
      </ConfirmDialog>
    </div>
  )
}

/* ------------------------------- gift form ------------------------------- */

function GiftForm({ onDone }: { onDone: (text: string) => void }) {
  const { data: members } = useSuspenseQuery(memberOptionsQuery)
  const blank = () => ({ memberId: '', fund: 'TITHE' as Fund, commitmentId: '', amount: '', method: 'CASH' as keyof typeof METHOD_LABELS, reference: '', receivedOn: todayYmd(), note: '' })
  const [v, setV] = useState(blank)
  const [key, setKey] = useState(newKey) // same key until it succeeds, so a retry can't double-post
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)

  const member = members.find((m) => m.id === v.memberId)
  const forCommitment = isCommitmentFund(v.fund)
  const options = member?.commitments.filter((c) => c.fund === v.fund) ?? []
  const chosen = options.find((c) => c.id === v.commitmentId)
  const centavos = parseAmountToCentavos(v.amount) ?? 0

  const mut = useMutation({
    mutationFn: recordGiftFn,
    onSuccess: (r) => {
      setConfirming(false)
      onDone(r.duplicate ? 'That gift was already recorded.' : `Recorded ${formatPHP(centavos)} for ${member?.name}.`)
      setV(blank())
      setKey(newKey())
    },
  })

  function review() {
    const errs: Record<string, string> = {}
    if (!v.memberId) errs.memberId = 'Choose a member'
    if (forCommitment && !v.commitmentId) errs.commitmentId = options.length ? 'Choose a commitment' : 'This member has no commitment in this fund'
    if (centavos <= 0) errs.amount = 'Enter an amount like 1500 or 1500.50'
    if (forCommitment && chosen && centavos > chosen.remaining) errs.amount = `More than the remaining ${formatPHP(chosen.remaining)}`
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.receivedOn)) errs.receivedOn = 'Choose the date received'
    setErrors(errs)
    if (Object.keys(errs).length === 0) setConfirming(true)
  }

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setV((s) => ({ ...s, [k]: e.target.value, ...(k === 'memberId' || k === 'fund' ? { commitmentId: '' } : {}) }))

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Member" error={errors.memberId}>
          {(p) => (
            <select {...p} className={inputClass} value={v.memberId} onChange={set('memberId')}>
              <option value="">Choose a member…</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.name} (@{m.username})</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Given to">
          {(p) => (
            <select {...p} className={inputClass} value={v.fund} onChange={set('fund')}>
              {ALL_FUNDS.map((f) => (
                <option key={f} value={f}>{FUND_LABELS[f]}</option>
              ))}
            </select>
          )}
        </Field>
        {forCommitment && (
          <Field label="Commitment" error={errors.commitmentId}>
            {(p) => (
              <select {...p} className={inputClass} value={v.commitmentId} onChange={set('commitmentId')} disabled={!member}>
                <option value="">Choose a commitment…</option>
                {options.map((c) => (
                  <option key={c.id} value={c.id}>{c.title} (remaining {formatPHP(Math.max(c.remaining, 0))})</option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label="Amount (₱)" error={errors.amount}>
          {(p) => <input {...p} className={inputClass} inputMode="decimal" value={v.amount} onChange={set('amount')} />}
        </Field>
        <Field label="How was it given?">
          {(p) => (
            <select {...p} className={inputClass} value={v.method} onChange={set('method')}>
              {(Object.keys(METHOD_LABELS) as Array<keyof typeof METHOD_LABELS>).map((m) => (
                <option key={m} value={m}>{METHOD_LABELS[m]}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Date received" error={errors.receivedOn}>
          {(p) => <input {...p} type="date" className={inputClass} max={todayYmd()} value={v.receivedOn} onChange={set('receivedOn')} />}
        </Field>
        <Field label={v.method === 'CHECK' ? 'Check number' : 'Reference (optional)'}>
          {(p) => <input {...p} className={inputClass} value={v.reference} onChange={set('reference')} maxLength={60} />}
        </Field>
        <Field label="Note (optional)">
          {(p) => <input {...p} className={inputClass} value={v.note} onChange={set('note')} maxLength={300} />}
        </Field>
      </div>
      <Button onClick={review}>Review gift</Button>

      <ConfirmDialog
        open={confirming}
        title="Record this gift?"
        confirmLabel="Record gift"
        busy={mut.isPending}
        error={mut.error ? errorMessage(mut.error) : null}
        onCancel={() => {
          setConfirming(false)
          mut.reset()
        }}
        onConfirm={() =>
          mut.mutate({
            data: {
              idempotencyKey: key,
              memberId: v.memberId,
              fund: v.fund,
              commitmentId: forCommitment ? v.commitmentId : null,
              amount: v.amount,
              method: v.method,
              reference: v.reference.trim() || undefined,
              receivedOn: v.receivedOn,
              note: v.note.trim() || undefined,
            },
          })
        }
      >
        <Summary
          rows={[
            ['Member', member?.name ?? ''],
            ['Given to', chosen ? `${chosen.title} (${FUND_LABELS[v.fund]})` : FUND_LABELS[v.fund]],
            ['Amount', formatPHP(centavos)],
            ['Method', METHOD_LABELS[v.method]],
            ['Received', formatDay(v.receivedOn)],
          ]}
        />
        <p className="text-mute">This cannot be edited afterwards. A mistake can be reversed, which adds a matching opposite entry.</p>
      </ConfirmDialog>
    </div>
  )
}

/* ----------------------------- adjustment form ----------------------------- */

function AdjustForm({ onDone }: { onDone: (text: string) => void }) {
  const { data: members } = useSuspenseQuery(memberOptionsQuery)
  const [v, setV] = useState({ memberId: '', commitmentId: '', amount: '', note: '' })
  const [key, setKey] = useState(newKey)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)

  const member = members.find((m) => m.id === v.memberId)
  const chosen = member?.commitments.find((c) => c.id === v.commitmentId)
  const centavos = parseAmountToCentavos(v.amount, { allowNegative: true }) ?? 0

  const mut = useMutation({
    mutationFn: adjustBalanceFn,
    onSuccess: (r) => {
      setConfirming(false)
      onDone(r.duplicate ? 'That adjustment was already recorded.' : `Adjusted ${chosen?.title} for ${member?.name} by ${formatPHP(centavos)}.`)
      setV({ memberId: '', commitmentId: '', amount: '', note: '' })
      setKey(newKey())
    },
  })

  function review() {
    const errs: Record<string, string> = {}
    if (!v.memberId) errs.memberId = 'Choose a member'
    if (!v.commitmentId) errs.commitmentId = 'Choose a commitment'
    if (centavos === 0) errs.amount = 'Enter a non-zero amount like 200 or -200'
    if (v.note.trim().length < 5) errs.note = 'Explain the reason (at least 5 characters)'
    setErrors(errs)
    if (Object.keys(errs).length === 0) setConfirming(true)
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-mute">
        Use this to correct an amount paid, for example a payment received before this portal existed. Use a minus sign to reduce the amount paid.
        To undo a specific entry, use Reverse below instead.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Member" error={errors.memberId}>
          {(p) => (
            <select {...p} className={inputClass} value={v.memberId} onChange={(e) => setV((s) => ({ ...s, memberId: e.target.value, commitmentId: '' }))}>
              <option value="">Choose a member…</option>
              {members.filter((m) => m.commitments.length > 0).map((m) => (
                <option key={m.id} value={m.id}>{m.name} (@{m.username})</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Commitment" error={errors.commitmentId}>
          {(p) => (
            <select {...p} className={inputClass} value={v.commitmentId} disabled={!member} onChange={(e) => setV((s) => ({ ...s, commitmentId: e.target.value }))}>
              <option value="">Choose a commitment…</option>
              {member?.commitments.map((c) => (
                <option key={c.id} value={c.id}>{c.title} (remaining {formatPHP(Math.max(c.remaining, 0))})</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Adjustment (₱)" error={errors.amount} hint="Positive adds to the amount paid. Negative reduces it.">
          {(p) => <input {...p} className={inputClass} inputMode="decimal" value={v.amount} onChange={(e) => setV((s) => ({ ...s, amount: e.target.value }))} />}
        </Field>
        <Field label="Reason" error={errors.note} hint="Saved with the entry and visible to the member.">
          {(p) => <input {...p} className={inputClass} maxLength={300} value={v.note} onChange={(e) => setV((s) => ({ ...s, note: e.target.value }))} />}
        </Field>
      </div>
      <Button onClick={review}>Review adjustment</Button>

      <ConfirmDialog
        open={confirming}
        title="Record this adjustment?"
        confirmLabel="Record adjustment"
        busy={mut.isPending}
        error={mut.error ? errorMessage(mut.error) : null}
        onCancel={() => {
          setConfirming(false)
          mut.reset()
        }}
        onConfirm={() => mut.mutate({ data: { idempotencyKey: key, commitmentId: v.commitmentId, amount: v.amount, note: v.note.trim() } })}
      >
        <Summary
          rows={[
            ['Member', member?.name ?? ''],
            ['Commitment', chosen?.title ?? ''],
            ['Adjustment', formatPHP(centavos)],
            ['Remaining after', chosen ? formatPHP(Math.max(chosen.remaining - centavos, 0)) : ''],
            ['Reason', v.note.trim()],
          ]}
        />
      </ConfirmDialog>
    </div>
  )
}
