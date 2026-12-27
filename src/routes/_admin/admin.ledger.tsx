import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { z } from 'zod'
import { kindLabel } from '~/components/entries-table'
import { MemberCombobox, type PickedMember } from '~/components/member-combobox'
import {
  Amount, Badge, Button, Card, ConfirmDialog, Empty, errorMessage, Field, inputClass, Notice, Pager, Summary,
} from '~/components/ui'
import { formatDateTime, formatDay, todayYmd } from '~/lib/format'
import { formatPHP, FUND_LABELS, METHOD_LABELS, parseAmountToCentavos, SERVICE_LABELS, type SERVICES } from '~/lib/money'
import { adminLedgerQuery, memberOptionsQuery } from '~/lib/queries'
import { adjustBalanceFn, recordGiftFn, recordTithesOfferingsFn, reverseEntryFn } from '~/server/fns/ledger'
import { LedgerSkeleton, TableSkeleton } from '~/components/skeletons'
import { UpdatingRegion } from '~/components/updating'
import { useListQuery } from '~/lib/use-list-query'

const searchSchema = z.object({ page: z.number().int().min(0).default(0).catch(0) })

export const Route = createFileRoute('/_admin/admin/ledger')({
  validateSearch: searchSchema,
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(adminLedgerQuery(0)),
      context.queryClient.ensureQueryData(memberOptionsQuery),
    ]),
  component: Ledger,
  pendingComponent: LedgerSkeleton,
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
  const { data: ledger, updating } = useListQuery(adminLedgerQuery(page))
  const [mode, setMode] = useState<Mode>('gift')
  const [notice, setNotice] = useState<string | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] })
  const done = (text: string) => {
    setNotice(text)
    refresh()
  }

  const [reversing, setReversing] = useState<NonNullable<typeof ledger>['rows'][number] | null>(null)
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

  const where = (e: NonNullable<typeof ledger>['rows'][number]) =>
    e.commitmentTitle ?? `${FUND_LABELS[e.fund]}${e.service ? ` · ${SERVICE_LABELS[e.service]}` : ''}`

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-3xl">Gifts & ledger</h1>
        <p className="mt-1 text-sm text-mute">Entries are permanent. If something is wrong, reverse it and record it again.</p>
      </div>

      {notice && <Notice tone="success">{notice}</Notice>}

      <Card className="space-y-5 p-6">
        <div role="tablist" aria-label="Entry type" className="grid grid-cols-3 gap-1 rounded-xl bg-primary-wash p-1">
          {MODES.map(([m, label]) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m)
                setNotice(null)
              }}
              className={`rounded-lg px-2 py-2 text-center text-xs font-semibold leading-tight sm:px-4 sm:text-sm ${mode === m ? 'bg-primary text-white shadow-sm' : 'text-primary-dark hover:bg-surface/80'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === 'gift' && <GiftForm onDone={done} />}
        {mode === 'service' && <TithesForm onDone={done} />}
        {mode === 'adjust' && <AdjustForm onDone={done} />}
      </Card>

      <section className="space-y-3">
        <h2 className="text-xl">Recent entries</h2>
        <UpdatingRegion updating={updating}>
        {!ledger ? (
          <TableSkeleton rows={8} cols={5} />
        ) : ledger.rows.length === 0 ? (
          <Empty title="No entries yet">Recorded gifts, tithes and offerings will be listed here.</Empty>
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border border-line bg-surface">
              <table className="w-full min-w-[48rem] text-left text-sm">
                <thead className="border-b border-line bg-primary-wash text-primary-dark">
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
                        <Badge tone={e.kind === 'PAYMENT' ? 'primary' : 'accent'}>{kindLabel(e)}</Badge>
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
        </UpdatingRegion>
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
  const [picked, setPicked] = useState<PickedMember | null>(null)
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
      setPicked(null)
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
        <MemberCombobox
          value={picked}
          error={errors.memberId}
          onChange={(m) => {
            setPicked(m)
            setV((s) => ({ ...s, memberId: m?.id ?? '', commitmentId: '' }))
          }}
        />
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

/* ------------------- tithes & offerings (member or general) ------------------- */

type Source = 'MEMBER' | 'GENERAL'
type Day = 'NONE' | 'SUNDAY' | 'WEDNESDAY'
type GroupKey = 'NONE' | 'SUNDAY_MORNING' | 'SUNDAY_AFTERNOON' | 'WEDNESDAY'
type Pair = { tithes: string; offerings: string }

/** Sunday has two separate services; Wednesday has one; with no service there is a single set of amounts. */
const GROUPS: Record<Day, Array<{ key: GroupKey; service: (typeof SERVICES)[number] | null; title: string }>> = {
  NONE: [{ key: 'NONE', service: null, title: 'Amounts' }],
  SUNDAY: [
    { key: 'SUNDAY_MORNING', service: 'SUNDAY_MORNING', title: 'Morning service' },
    { key: 'SUNDAY_AFTERNOON', service: 'SUNDAY_AFTERNOON', title: 'Afternoon service' },
  ],
  WEDNESDAY: [{ key: 'WEDNESDAY', service: 'WEDNESDAY', title: 'Wednesday service' }],
}
const emptyAmounts = (): Record<GroupKey, Pair> => ({
  NONE: { tithes: '', offerings: '' },
  SUNDAY_MORNING: { tithes: '', offerings: '' },
  SUNDAY_AFTERNOON: { tithes: '', offerings: '' },
  WEDNESDAY: { tithes: '', offerings: '' },
})
const centsOrNull = (v: string) => (v.trim() === '' ? 0 : parseAmountToCentavos(v))

function TithesForm({ onDone }: { onDone: (text: string) => void }) {
  const [source, setSource] = useState<Source>('MEMBER')
  const [picked, setPicked] = useState<PickedMember | null>(null)
  const [day, setDay] = useState<Day>('NONE')
  const [receivedOn, setReceivedOn] = useState(todayYmd)
  const [amounts, setAmounts] = useState(emptyAmounts)
  const [note, setNote] = useState('')
  const [key, setKey] = useState(newKey)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)

  const groups = GROUPS[day]
  const total = groups.reduce((sum, g) => sum + (centsOrNull(amounts[g.key].tithes) ?? 0) + (centsOrNull(amounts[g.key].offerings) ?? 0), 0)
  const from = source === 'MEMBER' ? picked?.name ?? '' : 'General giving (not tied to a member)'

  const mut = useMutation({
    mutationFn: recordTithesOfferingsFn,
    onSuccess: (r) => {
      setConfirming(false)
      onDone(
        r.duplicate
          ? 'That entry was already recorded.'
          : `Recorded tithes and offerings for ${source === 'MEMBER' ? picked?.name : 'general giving'}, ${formatDay(receivedOn)}.`,
      )
      // Keep who/when so several entries for the same service are quick; clear the amounts and the person.
      setAmounts(emptyAmounts())
      setNote('')
      setPicked(null)
      setKey(newKey())
    },
  })

  function review() {
    const errs: Record<string, string> = {}
    if (source === 'MEMBER' && !picked) errs.member = 'Choose a member, or switch to general giving'
    if (!receivedOn) errs.receivedOn = 'Choose the date'
    for (const g of groups) {
      for (const f of ['tithes', 'offerings'] as const) {
        const c = centsOrNull(amounts[g.key][f])
        if (c === null || c < 0) errs[`${g.key}.${f}`] = 'Enter an amount like 1500 or 1500.50, or leave blank'
      }
    }
    if (Object.keys(errs).length === 0 && total <= 0) errs.amounts = 'Enter an amount for tithes, offerings, or both'
    setErrors(errs)
    if (Object.keys(errs).length === 0) setConfirming(true)
  }

  const setAmount = (g: GroupKey, f: keyof Pair) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setAmounts((a) => ({ ...a, [g]: { ...a[g], [f]: e.target.value } }))

  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Who is it from?</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="source" checked={source === 'MEMBER'} onChange={() => setSource('MEMBER')} />
            An individual member
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="source" checked={source === 'GENERAL'} onChange={() => setSource('GENERAL')} />
            General giving (anonymous, not tied to a member)
          </label>
        </div>
      </fieldset>

      {source === 'MEMBER' && <MemberCombobox value={picked} onChange={setPicked} error={errors.member} />}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date" error={errors.receivedOn}>
          {(p) => <input {...p} type="date" className={inputClass} max={todayYmd()} value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />}
        </Field>
        <Field label="Service (optional)">
          {(p) => (
            <select {...p} className={inputClass} value={day} onChange={(e) => setDay(e.target.value as Day)}>
              <option value="NONE">No specific service</option>
              <option value="SUNDAY">Sunday service</option>
              <option value="WEDNESDAY">Wednesday service</option>
            </select>
          )}
        </Field>
      </div>

      {groups.map((g) => (
        <fieldset key={g.key} className="space-y-3 rounded-md border border-line p-4">
          <legend className="px-1 text-sm font-medium">{day === 'NONE' ? 'Amounts' : g.title}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tithes (₱)" error={errors[`${g.key}.tithes`]}>
              {(p) => <input {...p} className={inputClass} inputMode="decimal" value={amounts[g.key].tithes} onChange={setAmount(g.key, 'tithes')} />}
            </Field>
            <Field label="Offerings (₱)" error={errors[`${g.key}.offerings`]}>
              {(p) => <input {...p} className={inputClass} inputMode="decimal" value={amounts[g.key].offerings} onChange={setAmount(g.key, 'offerings')} />}
            </Field>
          </div>
        </fieldset>
      ))}
      {errors.amounts && <p className="text-sm text-brick">{errors.amounts}</p>}

      <Field
        label="Note (optional)"
        hint={source === 'MEMBER' ? 'The member can see this note on their Tithes and offerings page.' : 'Not shown to any member.'}
      >
        {(p) => <input {...p} className={inputClass} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <Button onClick={review}>Review</Button>

      <ConfirmDialog
        open={confirming}
        title="Record these tithes and offerings?"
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
              memberId: source === 'MEMBER' ? (picked?.id ?? '') : null,
              receivedOn,
              note: note.trim() || undefined,
              // Only the services that actually have an amount are sent.
              lines: groups
                .filter((g) => (centsOrNull(amounts[g.key].tithes) ?? 0) + (centsOrNull(amounts[g.key].offerings) ?? 0) > 0)
                .map((g) => ({ service: g.service, tithes: amounts[g.key].tithes, offerings: amounts[g.key].offerings })),
            },
          })
        }
      >
        <Summary
          rows={[
            ['From', from],
            ['Date', receivedOn ? formatDay(receivedOn) : ''],
            ...groups
              .filter((g) => (centsOrNull(amounts[g.key].tithes) ?? 0) + (centsOrNull(amounts[g.key].offerings) ?? 0) > 0)
              .map((g): [string, string] => [
                g.service ? SERVICE_LABELS[g.service] : 'Service',
                `Tithes ${formatPHP(centsOrNull(amounts[g.key].tithes) ?? 0)} · Offerings ${formatPHP(centsOrNull(amounts[g.key].offerings) ?? 0)}`,
              ]),
            ['Total', formatPHP(total)],
            ...(note.trim() ? ([['Note', note.trim()]] as Array<[string, string]>) : []),
          ]}
        />
        <p className="text-mute">Recording the same service twice for the same person is blocked. A wrong entry can be reversed.</p>
      </ConfirmDialog>
    </div>
  )
}

/* ----------------------------- adjustment form ----------------------------- */

function AdjustForm({ onDone }: { onDone: (text: string) => void }) {
  const { data: members } = useSuspenseQuery(memberOptionsQuery)
  const [v, setV] = useState({ memberId: '', commitmentId: '', amount: '', note: '' })
  const [picked, setPicked] = useState<PickedMember | null>(null)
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
      setPicked(null)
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
        <MemberCombobox
          hasCommitment
          value={picked}
          onChange={(m) => {
            setErrors({})
            setPicked(m)
            setV((s) => ({ ...s, memberId: m?.id ?? '', commitmentId: '' }))
          }}
        />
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
                <Field label="Reason" error={errors.note} hint="Saved with the entry and visible to the member.">
                  {(p) => <input {...p} className={inputClass} maxLength={300} value={v.note} onChange={(e) => setV((s) => ({ ...s, note: e.target.value }))} />}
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
