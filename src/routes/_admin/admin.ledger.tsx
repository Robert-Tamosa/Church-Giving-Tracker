import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { z } from 'zod'
import { kindLabel } from '~/components/entries-table'
import {
  Amount, Badge, Button, Card, ConfirmDialog, Empty, errorMessage, Field, inputClass, Notice, Pager, Summary,
} from '~/components/ui'
import { formatDateTime, formatDay, todayYmd } from '~/lib/format'
import { formatPHP, FUND_LABELS, METHOD_LABELS, parseAmountToCentavos, SERVICE_LABELS, type Service } from '~/lib/money'
import { adminLedgerQuery, memberOptionsQuery } from '~/lib/queries'
import { adjustBalanceFn, recordGiftFn, recordServiceGivingFn, reverseEntryFn } from '~/server/fns/ledger'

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

const newKey = () => crypto.randomUUID()
type Mode = 'gift' | 'service' | 'adjust'
const MODES: Array<[Mode, string]> = [
  ['gift', 'Member gift'],
  ['service', 'Tithes & offerings'],
  ['adjust', 'Adjust a balance'],
]

function Ledger() {
  const { page } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const qc = useQueryClient()
  const { data: ledger } = useSuspenseQuery(adminLedgerQuery(page))
  const [mode, setMode] = useState<Mode>('gift')
  const [notice, setNotice] = useState<string | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] })
  const done = (text: string) => {
    setNotice(text)
    refresh()
  }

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

  const where = (e: (typeof ledger.rows)[number]) =>
    e.commitmentTitle ?? `${FUND_LABELS[e.fund]}${e.service ? ` · ${SERVICE_LABELS[e.service]}` : ''}`

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-3xl">Gifts & ledger</h1>
        <p className="mt-1 text-sm text-mute">Entries are permanent. If something is wrong, reverse it and record it again.</p>
      </div>

      {notice && <Notice tone="success">{notice}</Notice>}

      <Card className="space-y-5 p-6">
        <div role="tablist" aria-label="Entry type" className="flex flex-wrap gap-1 border-b border-line">
          {MODES.map(([m, label]) => (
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
        {mode === 'gift' && <GiftForm onDone={done} />}
        {mode === 'service' && <ServiceForm onDone={done} />}
        {mode === 'adjust' && <AdjustForm onDone={done} />}
      </Card>

      <section className="space-y-3">
        <h2 className="text-xl">Recent entries</h2>
        {ledger.rows.length === 0 ? (
          <Empty title="No entries yet">Recorded gifts, tithes and offerings will be listed here.</Empty>
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border border-line bg-surface">
              <table className="w-full min-w-3xl text-left text-sm">
                <thead className="border-b border-line text-mute">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Entered</th>
                    <th className="px-4 py-2.5 font-medium">From</th>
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
                      <td className="px-4 py-3">{e.memberName ?? <span className="text-mute">Church (general)</span>}</td>
                      <td className="px-4 py-3">
                        {where(e)}
                        {e.givenTo && <span className="block text-xs text-mute">{e.givenTo}</span>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={e.kind === 'PAYMENT' ? 'pine' : 'amber'}>{kindLabel(e)}</Badge>
                        {e.note && (
                          <span className="mt-1 block max-w-48 truncate text-xs text-mute" title={e.note}>
                            {e.note}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-medium">
                        <Amount centavos={e.amount} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {e.kind === 'REVERSAL' ? null : e.reversed ? (
                          <Badge tone="brick">Reversed</Badge>
                        ) : (
                          <Button
                            variant="ghost"
                            onClick={() => {
                              setNotice(null)
                              setReversing(e)
                            }}
                          >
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
                ['From', reversing.memberName ?? 'Church (general)'],
                ['Given to', where(reversing)],
                ['Amount', formatPHP(reversing.amount)],
              ]}
            />
            <Field label="Reason" hint="Saved with the reversal.">
              {(p) => <textarea {...p} rows={2} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />}
            </Field>
          </>
        )}
      </ConfirmDialog>
    </div>
  )
}

/* ---------------------------- member gift form ---------------------------- */

function GiftForm({ onDone }: { onDone: (text: string) => void }) {
  const { data: members } = useSuspenseQuery(memberOptionsQuery)
  const blank = () => ({
    memberId: '', commitmentId: '', amount: '', method: 'CASH' as keyof typeof METHOD_LABELS,
    givenTo: '', reference: '', receivedOn: todayYmd(), note: '',
  })
  const [v, setV] = useState(blank)
  const [key, setKey] = useState(newKey) // same key until it succeeds, so a retry can't double-post
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)

  const member = members.find((m) => m.id === v.memberId)
  const chosen = member?.commitments.find((c) => c.id === v.commitmentId)
  const centavos = parseAmountToCentavos(v.amount) ?? 0

  const mut = useMutation({
    mutationFn: recordGiftFn,
    onSuccess: (r) => {
      setConfirming(false)
      onDone(r.duplicate ? 'That gift was already recorded.' : `Recorded ${formatPHP(centavos)} from ${member?.name}.`)
      setV(blank())
      setKey(newKey())
    },
  })

  function review() {
    const errs: Record<string, string> = {}
    if (!v.memberId) errs.memberId = 'Choose a member'
    else if (!v.commitmentId) {
      errs.commitmentId = member?.commitments.length
        ? 'Choose a commitment'
        : 'This member has no commitment with an amount set yet. Set it on the Commitments page.'
    }
    if (centavos <= 0) errs.amount = 'Enter an amount like 1500 or 1500.50'
    if (chosen?.remaining != null && centavos > chosen.remaining) errs.amount = `More than the remaining ${formatPHP(Math.max(chosen.remaining, 0))}`
    if (!v.receivedOn) errs.receivedOn = 'Choose the date received'
    setErrors(errs)
    if (Object.keys(errs).length === 0) setConfirming(true)
  }

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setV((s) => ({ ...s, [k]: e.target.value, ...(k === 'memberId' ? { commitmentId: '' } : {}) }))

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Member" error={errors.memberId}>
          {(p) => (
            <select {...p} className={inputClass} value={v.memberId} onChange={set('memberId')}>
              <option value="">Choose a member…</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (@{m.username})
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Commitment" error={errors.commitmentId}>
          {(p) => (
            <select {...p} className={inputClass} value={v.commitmentId} onChange={set('commitmentId')} disabled={!member}>
              <option value="">Choose a commitment…</option>
              {member?.commitments.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.remaining !== null ? ` (remaining ${formatPHP(Math.max(c.remaining, 0))})` : ' (monthly)'}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Amount (₱)" error={errors.amount}>
          {(p) => <input {...p} className={inputClass} inputMode="decimal" value={v.amount} onChange={set('amount')} />}
        </Field>
        <Field label="Given to" hint="Optional. Type who or what it was given to.">
          {(p) => <input {...p} className={inputClass} maxLength={100} value={v.givenTo} onChange={set('givenTo')} />}
        </Field>
        <Field label="How was it given?">
          {(p) => (
            <select {...p} className={inputClass} value={v.method} onChange={set('method')}>
              {(Object.keys(METHOD_LABELS) as Array<keyof typeof METHOD_LABELS>).map((m) => (
                <option key={m} value={m}>
                  {METHOD_LABELS[m]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Date received" error={errors.receivedOn}>
          {(p) => <input {...p} type="date" className={inputClass} max={todayYmd()} value={v.receivedOn} onChange={set('receivedOn')} />}
        </Field>
        <Field label={v.method === 'CHECK' ? 'Check number' : 'Reference (optional)'}>
          {(p) => <input {...p} className={inputClass} maxLength={60} value={v.reference} onChange={set('reference')} />}
        </Field>
        <Field label="Note (optional)">
          {(p) => <input {...p} className={inputClass} maxLength={300} value={v.note} onChange={set('note')} />}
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
              commitmentId: v.commitmentId,
              amount: v.amount,
              method: v.method,
              givenTo: v.givenTo.trim() || undefined,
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
            ['Commitment', chosen?.name ?? ''],
            ['Amount', formatPHP(centavos)],
            ...(v.givenTo.trim() ? ([['Given to', v.givenTo.trim()]] as Array<[string, string]>) : []),
            ['Method', METHOD_LABELS[v.method]],
            ['Received', v.receivedOn ? formatDay(v.receivedOn) : ''],
          ]}
        />
        <p className="text-mute">This cannot be edited afterwards. A mistake can be reversed, which adds a matching opposite entry.</p>
      </ConfirmDialog>
    </div>
  )
}

/* --------------------- general tithes & offerings form --------------------- */

function ServiceForm({ onDone }: { onDone: (text: string) => void }) {
  const blank = () => ({ service: 'SUNDAY' as Service, receivedOn: todayYmd(), tithes: '', offerings: '', note: '' })
  const [v, setV] = useState(blank)
  const [key, setKey] = useState(newKey)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)

  const tithes = v.tithes.trim() === '' ? 0 : parseAmountToCentavos(v.tithes)
  const offerings = v.offerings.trim() === '' ? 0 : parseAmountToCentavos(v.offerings)

  const mut = useMutation({
    mutationFn: recordServiceGivingFn,
    onSuccess: (r) => {
      setConfirming(false)
      onDone(r.duplicate ? 'That entry was already recorded.' : `Recorded tithes and offerings for ${SERVICE_LABELS[v.service]}, ${formatDay(v.receivedOn)}.`)
      setV(blank())
      setKey(newKey())
    },
  })

  function review() {
    const errs: Record<string, string> = {}
    if (tithes === null || tithes < 0) errs.tithes = 'Enter an amount like 1500 or 1500.50, or leave blank'
    if (offerings === null || offerings < 0) errs.offerings = 'Enter an amount like 1500 or 1500.50, or leave blank'
    if (!errs.tithes && !errs.offerings && (tithes ?? 0) + (offerings ?? 0) <= 0) errs.tithes = 'Enter tithes, offerings, or both'
    if (!v.receivedOn) errs.receivedOn = 'Choose the service date'
    setErrors(errs)
    if (Object.keys(errs).length === 0) setConfirming(true)
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-mute">Tithes and offerings belong to the church, not to a member. Record what was counted at each service.</p>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Service</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {(Object.keys(SERVICE_LABELS) as Service[]).map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input type="radio" name="service" checked={v.service === s} onChange={() => setV((x) => ({ ...x, service: s }))} />
              {SERVICE_LABELS[s]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Service date" error={errors.receivedOn}>
          {(p) => <input {...p} type="date" className={inputClass} max={todayYmd()} value={v.receivedOn} onChange={(e) => setV((x) => ({ ...x, receivedOn: e.target.value }))} />}
        </Field>
        <Field label="Note (optional)">
          {(p) => <input {...p} className={inputClass} maxLength={300} value={v.note} onChange={(e) => setV((x) => ({ ...x, note: e.target.value }))} />}
        </Field>
        <Field label="Tithes (₱)" error={errors.tithes}>
          {(p) => <input {...p} className={inputClass} inputMode="decimal" value={v.tithes} onChange={(e) => setV((x) => ({ ...x, tithes: e.target.value }))} />}
        </Field>
        <Field label="Offerings (₱)" error={errors.offerings}>
          {(p) => <input {...p} className={inputClass} inputMode="decimal" value={v.offerings} onChange={(e) => setV((x) => ({ ...x, offerings: e.target.value }))} />}
        </Field>
      </div>
      <Button onClick={review}>Review</Button>

      <ConfirmDialog
        open={confirming}
        title="Record this service's giving?"
        confirmLabel="Record"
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
              service: v.service,
              receivedOn: v.receivedOn,
              tithes: v.tithes,
              offerings: v.offerings,
              note: v.note.trim() || undefined,
            },
          })
        }
      >
        <Summary
          rows={[
            ['Service', `${SERVICE_LABELS[v.service]}, ${v.receivedOn ? formatDay(v.receivedOn) : ''}`],
            ['Tithes', formatPHP(tithes ?? 0)],
            ['Offerings', formatPHP(offerings ?? 0)],
            ['Total', formatPHP((tithes ?? 0) + (offerings ?? 0))],
          ]}
        />
        <p className="text-mute">Recording the same service twice is blocked. A wrong entry can be reversed.</p>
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
  /** How much can still be added: what is left in total, or for monthly ones, what is still due this month. */
  const room = chosen ? (chosen.schedule === 'MONTHLY' ? chosen.targetAmount - chosen.monthPaid : chosen.targetAmount - chosen.paid) : 0
  const full = !!chosen && room <= 0

  /** The member's current balance for this one commitment, plus what it becomes after the typed adjustment. */
  function balanceRows(withAfter: boolean): Array<[string, string]> {
    if (!chosen) return []
    const adjusting = withAfter && centavos !== 0
    if (chosen.schedule === 'MONTHLY') {
      const due = (monthPaid: number) => formatPHP(Math.max(chosen.targetAmount - monthPaid, 0))
      return [
        ['Amount per month', formatPHP(chosen.targetAmount)],
        ['Paid this month', formatPHP(chosen.monthPaid)],
        ['Still due this month', due(chosen.monthPaid)],
        ['Paid in total', formatPHP(chosen.paid)],
        ...(adjusting
          ? ([
              ['Still due after adjustment', due(chosen.monthPaid + centavos)],
              ['Paid in total after adjustment', formatPHP(chosen.paid + centavos)],
            ] as Array<[string, string]>)
          : []),
      ]
    }
    const left = (paid: number) => formatPHP(Math.max(chosen.targetAmount - paid, 0))
    return [
      ['Target', formatPHP(chosen.targetAmount)],
      ['Paid so far', formatPHP(chosen.paid)],
      ['Remaining balance', left(chosen.paid)],
      ...(adjusting ? ([['Remaining after adjustment', left(chosen.paid + centavos)]] as Array<[string, string]>) : []),
    ]
  }

  const mut = useMutation({
    mutationFn: adjustBalanceFn,
    onSuccess: (r) => {
      setConfirming(false)
      onDone(r.duplicate ? 'That adjustment was already recorded.' : `Adjusted ${chosen?.name} for ${member?.name} by ${formatPHP(centavos)}.`)
      setV({ memberId: '', commitmentId: '', amount: '', note: '' })
      setKey(newKey())
    },
  })

  function review() {
    const errs: Record<string, string> = {}
    if (full) return
    if (centavos === 0) errs.amount = 'Enter a non-zero amount like 200 or -200'
    else if (chosen && centavos > room) errs.amount = `That is more than the ${formatPHP(room)} ${chosen.schedule === 'MONTHLY' ? 'still due this month' : 'remaining balance'}.`
    else if (chosen && chosen.paid + centavos < 0) errs.amount = `That would make the amount paid negative (currently ${formatPHP(chosen.paid)}).`
    if (v.note.trim().length < 5) errs.note = 'Explain the reason (at least 5 characters)'
    setErrors(errs)
    if (Object.keys(errs).length === 0) setConfirming(true)
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-mute">
        Use this to correct an amount paid, for example a payment received before this portal existed. To undo a specific entry, use Reverse below instead.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Member">
          {(p) => (
            <select
              {...p}
              className={inputClass}
              value={v.memberId}
              onChange={(e) => {
                setErrors({})
                setV((s) => ({ ...s, memberId: e.target.value, commitmentId: '' }))
              }}
            >
              <option value="">Choose a member…</option>
              {members.filter((m) => m.commitments.length > 0).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (@{m.username})
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Commitment">
          {(p) => (
            <select
              {...p}
              className={inputClass}
              value={v.commitmentId}
              disabled={!member}
              onChange={(e) => {
                setErrors({})
                setV((s) => ({ ...s, commitmentId: e.target.value }))
              }}
            >
              <option value="">Choose a commitment…</option>
              {member?.commitments.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {(c.schedule === 'MONTHLY' ? c.targetAmount - c.monthPaid : c.targetAmount - c.paid) <= 0 ? ' (paid in full)' : ''}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      {!chosen ? (
        <p className="text-sm text-mute">Choose a member and a commitment to see their balance and adjust it.</p>
      ) : (
        <>
          <section aria-label="Current balance" className="space-y-2">
            <h3 className="text-sm font-medium">
              {member?.name}'s balance for {chosen.name}
            </h3>
            <Summary rows={balanceRows(true)} />
          </section>

          {full ? (
            <Notice tone="info">
              {chosen.schedule === 'MONTHLY' ? 'This month is already paid in full' : 'This commitment is already paid in full'}, so it can no
              longer be adjusted. If a payment was recorded by mistake, reverse that entry in Recent entries below.
            </Notice>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Adjustment (₱)"
                  error={errors.amount}
                  hint={`You can add up to ${formatPHP(room)}${chosen.paid > 0 ? ` or reduce by up to ${formatPHP(chosen.paid)}` : ''}. Use a minus sign to reduce.`}
                >
                  {(p) => <input {...p} className={inputClass} inputMode="decimal" value={v.amount} onChange={(e) => setV((s) => ({ ...s, amount: e.target.value }))} />}
                </Field>

              </div>
              <Button onClick={review}>Review adjustment</Button>
            </>
          )}
        </>
      )}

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
        onConfirm={() => mut.mutate({ data: { idempotencyKey: key, memberId: v.memberId, commitmentId: v.commitmentId, amount: v.amount, note: v.note.trim() } })}
      >
        <Summary
          rows={[
            ['Member', member?.name ?? ''],
            ['Commitment', chosen?.name ?? ''],
            ['Adjustment', formatPHP(centavos)],
            ...balanceRows(true),
            ['Reason', v.note.trim()],
          ]}
        />
      </ConfirmDialog>
    </div>
  )
}
