import { createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { z } from 'zod'
import {
  Amount, Badge, Button, Card, ConfirmDialog, Empty, errorMessage, Field, inputClass, Notice, Summary,
} from '~/components/ui'
import { FundChip } from '~/components/fund-icon'
import { commitmentStatus, describeStatus } from '~/lib/commitment-status'
import { fieldErrors } from '~/lib/forms'
import { formatDay, todayYmd } from '~/lib/format'
import { COMMITMENT_TYPES, formatPHP, FUND_LABELS, parseAmountToCentavos, type CommitmentType } from '~/lib/money'
import { adminCommitmentsQuery, commitmentAssignmentsQuery, memberOptionsQuery } from '~/lib/queries'
import { periodText, SCHEDULE_LABELS, type Schedule } from '~/lib/schedule'
import { createCommitmentSchema } from '~/lib/validators'
import {
  addMembersToCommitmentFn, createCommitmentFn, setAmountsFn,
} from '~/server/fns/commitments'
import { CommitmentsSkeleton, TableSkeleton } from '~/components/skeletons'

export const Route = createFileRoute('/_admin/admin/commitments')({
  // ?open=<commitment id> opens that commitment's member list straight away (used by the Follow-up page).
  validateSearch: z.object({ open: z.string().uuid().optional().catch(undefined) }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(adminCommitmentsQuery),
      context.queryClient.ensureQueryData(memberOptionsQuery),
    ]),
  component: Commitments,
  pendingComponent: CommitmentsSkeleton,
})

const toInput = (centavos: number) => (centavos / 100).toFixed(2)

function Commitments() {
  const { data: list } = useSuspenseQuery(adminCommitmentsQuery)
  const { open: openFromLink } = Route.useSearch()
  const [openId, setOpenId] = useState<string | null>(openFromLink ?? null)
  const [justCreated, setJustCreated] = useState<string | null>(null)

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-3xl">Commitments</h1>
        <p className="mt-1 text-sm text-mute">
          First create the commitment and choose who it is for. Then set each member's own amount.
        </p>
      </div>

      <CreateCommitment
        onCreated={(id, name) => {
          setOpenId(id)
          setJustCreated(`"${name}" was created. Now set each member's amount below.`)
        }}
      />
      {justCreated && <Notice tone="success">{justCreated}</Notice>}

      <section className="space-y-3">
        <h2 className="text-xl">All commitments</h2>
        {list.length === 0 ? (
          <Empty title="No commitments yet">Create the first one above.</Empty>
        ) : (
          <ul className="space-y-3">
            {list.map((c) => {
              const open = openId === c.id
              const missing = c.assigned - c.withAmount
              return (
                <li key={c.id} className="rounded-xl border border-line bg-surface">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => {
                      setOpenId(open ? null : c.id)
                      setJustCreated(null)
                    }}
                    className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left"
                  >
                    <span className="flex items-center gap-3">
                      <FundChip fund={c.type} />
                      <span>
                        <span className="text-lg font-bold tracking-tight">{c.name}</span> <Badge>{FUND_LABELS[c.type]}</Badge>
                        <span className="mt-0.5 block text-sm text-mute">
                          {SCHEDULE_LABELS[c.schedule]} · {periodText(c)}
                        </span>
                      </span>
                    </span>
                    <span className="text-right text-sm">
                      <span className="block">
                        {c.assigned} {c.assigned === 1 ? 'member' : 'members'}
                      </span>
                      {missing > 0 ? (
                        <Badge tone="accent">{missing} need an amount</Badge>
                      ) : (
                        <Badge tone="primary">All amounts set</Badge>
                      )}
                    </span>
                  </button>
                  {open && <Manage commitment={c} />}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

/* ---------------------------- step 1: create ---------------------------- */

function CreateCommitment({ onCreated }: { onCreated: (id: string, name: string) => void }) {
  const qc = useQueryClient()
  const { data: members } = useSuspenseQuery(memberOptionsQuery)
  const [type, setType] = useState<CommitmentType>('BUILDING_FUND')
  const [name, setName] = useState('')
  const [schedule, setSchedule] = useState<Schedule>('MONTHLY')
  const [startDate, setStartDate] = useState(todayYmd)
  const [endDate, setEndDate] = useState('')
  const [scope, setScope] = useState<'ALL' | 'SELECTED'>('ALL')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? members.filter((m) => `${m.name} ${m.username}`.toLowerCase().includes(q)) : members
  }, [members, search])

  const payload = {
    type,
    name: name.trim(),
    schedule,
    startDate,
    endDate: endDate || null,
    scope,
    memberIds: scope === 'ALL' ? [] : [...selected],
  }
  const recipients = scope === 'ALL' ? members.length : selected.size
  const finalName = payload.name || FUND_LABELS[type]

  const mut = useMutation({
    mutationFn: createCommitmentFn,
    onSuccess: async (r) => {
      setConfirming(false)
      setName('')
      setEndDate('')
      setSelected(new Set())
      await qc.invalidateQueries({ queryKey: ['admin'] })
      onCreated(r.id, r.name)
    },
  })

  function review() {
    const parsed = createCommitmentSchema.safeParse(payload)
    const errs = parsed.success ? {} : fieldErrors(parsed.error)
    if (scope === 'ALL' && members.length === 0) errs.memberIds = 'There are no verified members yet'
    setErrors(errs)
    if (Object.keys(errs).length === 0) setConfirming(true)
  }

  return (
    <Card className="space-y-5 p-6">
      <h2 className="text-xl">1. Create a commitment</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Type">
          {(p) => (
            <select {...p} className={inputClass} value={type} onChange={(e) => setType(e.target.value as CommitmentType)}>
              {COMMITMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {FUND_LABELS[t]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          label={type === 'OTHERS' ? 'Name (required)' : 'Name (optional)'}
          error={errors.name}
          hint={type === 'OTHERS' ? 'What is this commitment for?' : `Leave blank to use "${FUND_LABELS[type]}".`}
        >
          {(p) => <input {...p} className={inputClass} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">How long does it run?</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {(['MONTHLY', 'PERIOD'] as const).map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input type="radio" name="schedule" checked={schedule === s} onChange={() => setSchedule(s)} />
              {s === 'MONTHLY' ? 'Monthly (the amount is due every month)' : 'A specific period (one total amount)'}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Start date" error={errors.startDate}>
          {(p) => <input {...p} type="date" className={inputClass} value={startDate} onChange={(e) => setStartDate(e.target.value)} />}
        </Field>
        <Field
          label={schedule === 'PERIOD' ? 'End date' : 'End date (optional)'}
          error={errors.endDate}
          hint={schedule === 'MONTHLY' ? 'Leave blank if it has no end.' : undefined}
        >
          {(p) => <input {...p} type="date" className={inputClass} min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} />}
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Who is it for?</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {(['ALL', 'SELECTED'] as const).map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input type="radio" name="scope" checked={scope === s} onChange={() => setScope(s)} />
              {s === 'ALL' ? `All verified members (${members.length})` : 'Specific members'}
            </label>
          ))}
        </div>
      </fieldset>

      {scope === 'SELECTED' && (
        <MemberChecklist members={shown} selected={selected} setSelected={setSelected} search={search} setSearch={setSearch} />
      )}
      {errors.memberIds && <p className="text-sm text-brick">{errors.memberIds}</p>}

      <Button onClick={review}>Review</Button>

      <ConfirmDialog
        open={confirming}
        title="Create this commitment?"
        confirmLabel="Create commitment"
        busy={mut.isPending}
        error={mut.error ? errorMessage(mut.error) : null}
        onCancel={() => {
          setConfirming(false)
          mut.reset()
        }}
        onConfirm={() => mut.mutate({ data: payload })}
      >
        <Summary
          rows={[
            ['Type', FUND_LABELS[type]],
            ['Name', finalName],
            ['Runs', schedule === 'MONTHLY' ? 'Monthly' : 'One period'],
            ['From', formatDay(startDate)],
            ['Until', endDate ? formatDay(endDate) : 'No end date'],
            ['For', scope === 'ALL' ? `All ${members.length} verified members` : `${recipients} selected`],
          ]}
        />
        <p className="text-mute">You will set each member's own amount next.</p>
      </ConfirmDialog>
    </Card>
  )
}

function MemberChecklist({
  members, selected, setSelected, search, setSearch,
}: {
  members: Array<{ id: string; name: string; username: string | null }>
  selected: Set<string>
  setSelected: (s: Set<string>) => void
  search: string
  setSearch: (v: string) => void
}) {
  return (
    <div className="space-y-2">
      <input className={inputClass} placeholder="Search members" aria-label="Search members" value={search} onChange={(e) => setSearch(e.target.value)} />
      <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-md border border-line">
        {members.map((m) => (
          <li key={m.id}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-primary-wash">
              <input
                type="checkbox"
                checked={selected.has(m.id)}
                onChange={(e) => {
                  const next = new Set(selected)
                  if (e.target.checked) next.add(m.id)
                  else next.delete(m.id)
                  setSelected(next)
                }}
              />
              <span>
                {m.name} <span className="text-mute">@{m.username}</span>
              </span>
            </label>
          </li>
        ))}
        {members.length === 0 && <li className="px-3 py-3 text-sm text-mute">No verified members match.</li>}
      </ul>
      <p className="text-sm text-mute">{selected.size} selected</p>
    </div>
  )
}

/* ------------------------- step 2: amounts per member ------------------------- */

type ListItem = {
  id: string
  name: string
  type: CommitmentType
  schedule: Schedule
  startDate: string
  endDate: string | null
}

/** What the treasurer typed, and the amount that row showed when they started typing. */
type Draft = { value: string; base: number | null }

function Manage({ commitment }: { commitment: ListItem }) {
  const qc = useQueryClient()
  // Re-check every 20 seconds so a change made on another device shows up while this editor is open.
  const { data: rows, isPending, error } = useQuery({ ...commitmentAssignmentsQuery(commitment.id), refetchInterval: 20_000 })
  const { data: allMembers } = useSuspenseQuery(memberOptionsQuery)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [confirming, setConfirming] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [addSel, setAddSel] = useState<Set<string>>(new Set())
  const [addSearch, setAddSearch] = useState('')

  const monthly = commitment.schedule === 'MONTHLY'
  const show = (c: number | null) => (c === null ? 'no amount' : formatPHP(c))

  const analysis = useMemo(() => {
    const changes: Array<{ memberId: string; name: string; amount: string; centavos: number; was: number | null; base: number | null }> = []
    const invalid: string[] = []
    const stale: string[] = []
    for (const r of rows ?? []) {
      const d = drafts[r.memberId]
      if (!d || d.value.trim() === '') continue
      const centavos = parseAmountToCentavos(d.value)
      if (centavos === null || centavos <= 0) {
        invalid.push(r.memberId)
        continue
      }
      if (centavos === r.targetAmount) continue // someone already saved exactly this, nothing left to do
      // The stored amount moved since this row was started: somebody else changed it.
      if (r.targetAmount !== d.base) {
        stale.push(r.memberId)
        continue
      }
      changes.push({ memberId: r.memberId, name: r.name, amount: d.value, centavos, was: r.targetAmount, base: d.base })
    }
    return { changes, invalid, stale }
  }, [rows, drafts])
  const { changes, invalid, stale } = analysis

  const save = useMutation({
    mutationFn: setAmountsFn,
    onSuccess: async (r) => {
      setConfirming(false)
      if (!r.ok) {
        // Someone saved first. Nothing was written; refresh so each affected row shows their value next to yours.
        setWarning(
          `${r.conflicts.map((c) => c.name).join(', ')} ${r.conflicts.length === 1 ? 'was' : 'were'} changed by someone else just now. Nothing was saved. Review the highlighted rows below.`,
        )
        await qc.invalidateQueries({ queryKey: ['admin'] })
        return
      }
      setDrafts({})
      setDone(`Saved: ${r.set} new ${r.set === 1 ? 'amount' : 'amounts'}${r.changed ? `, ${r.changed} changed` : ''}.`)
      await qc.invalidateQueries({ queryKey: ['admin'] })
    },
  })
  const add = useMutation({
    mutationFn: addMembersToCommitmentFn,
    onSuccess: async (r) => {
      setAdding(false)
      setAddSel(new Set())
      setDone(`Added ${r.added} ${r.added === 1 ? 'member' : 'members'}. Set their amounts below.`)
      await qc.invalidateQueries({ queryKey: ['admin'] })
    },
  })

  const assignedIds = new Set((rows ?? []).map((r) => r.memberId))
  const candidates = allMembers
    .filter((m) => !assignedIds.has(m.id))
    .filter((m) => `${m.name} ${m.username}`.toLowerCase().includes(addSearch.trim().toLowerCase()))

  return (
    <div className="space-y-4 border-t border-line px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg">2. Amount for each member</h3>
        <Button variant="secondary" onClick={() => setAdding((v) => !v)}>
          {adding ? 'Close' : 'Add members'}
        </Button>
      </div>
      <p className="text-sm text-mute">
        {monthly ? 'Each amount is what that member gives every month.' : "Each amount is that member's total for the whole period."} Amounts can differ for every member.
      </p>

      {done && <Notice tone="success">{done}</Notice>}
      {warning && <Notice tone="error">{warning}</Notice>}
      {stale.length > 0 && (
        <Notice tone="error">
          {stale.length === 1 ? 'An amount was' : `${stale.length} amounts were`} changed by someone else while you were editing. For each highlighted row, choose
          whether to use their amount or keep yours.
        </Notice>
      )}

      {adding && (
        <div className="space-y-3 rounded-md border border-line p-3">
          <MemberChecklist members={candidates} selected={addSel} setSelected={setAddSel} search={addSearch} setSearch={setAddSearch} />
          {add.error && <Notice tone="error">{errorMessage(add.error)}</Notice>}
          <Button
            busy={add.isPending}
            disabled={addSel.size === 0}
            onClick={() => add.mutate({ data: { commitmentId: commitment.id, memberIds: [...addSel] } })}
          >
            Add {addSel.size || ''} selected
          </Button>
        </div>
      )}

      {isPending ? (
        <div role="status"><span className="sr-only">Loading members</span><TableSkeleton rows={4} cols={4} /></div>
      ) : error ? (
        <Notice tone="error">{errorMessage(error)}</Notice>
      ) : (
        <>
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <thead className="border-b border-line bg-primary-wash text-primary-dark">
                <tr>
                  <th className="px-3 py-2 font-medium">Member</th>
                  <th className="px-3 py-2 font-medium">{monthly ? 'Amount per month (₱)' : 'Total amount (₱)'}</th>
                  <th className="px-3 py-2 text-right font-medium">Paid</th>
                  <th className="px-3 py-2 text-right font-medium">{monthly ? 'This month' : 'Remaining'}</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => {
                  const draft = drafts[r.memberId]
                  const shownValue = draft?.value ?? (r.targetAmount !== null ? toInput(r.targetAmount) : '')
                  const bad = invalid.includes(r.memberId)
                  const isStale = stale.includes(r.memberId)
                  return (
                    <tr key={r.memberId} className={isStale ? 'bg-brick-wash/60' : ''}>
                      <td className="px-3 py-2 align-top">
                        {r.name} <span className="text-mute">@{r.username}</span>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          aria-label={`Amount for ${r.name}`}
                          aria-invalid={bad || isStale || undefined}
                          inputMode="decimal"
                          placeholder="Not set"
                          className={`${inputClass} max-w-40`}
                          value={shownValue}
                          onChange={(e) => {
                            setDone(null)
                            setWarning(null)
                            const value = e.target.value
                            // Remember what this row showed when editing began; that is what the server checks against.
                            setDrafts((d) => {
                              const existing = d[r.memberId]
                              // `null` is a real starting point ("no amount yet"), so test for the draft, not for null.
                              return { ...d, [r.memberId]: { value, base: existing ? existing.base : r.targetAmount } }
                            })
                          }}
                        />
                        {isStale && draft && (
                          <div role="alert" className="mt-2 space-y-2 text-xs">
                            <p className="text-brick">
                              Changed by someone else to <strong>{show(r.targetAmount)}</strong>. You started from {show(draft.base)} and typed {draft.value || 'nothing'}.
                            </p>
                            <div className="flex gap-2">
                              <Button
                                variant="secondary"
                                className="min-h-8 px-3 py-1 text-xs"
                                onClick={() =>
                                  setDrafts((d) => {
                                    const { [r.memberId]: _drop, ...rest } = d
                                    return rest
                                  })
                                }
                              >
                                Use their amount
                              </Button>
                              <Button
                                variant="secondary"
                                className="min-h-8 px-3 py-1 text-xs"
                                onClick={() => setDrafts((d) => ({ ...d, [r.memberId]: { ...draft, base: r.targetAmount } }))}
                              >
                                Keep mine
                              </Button>
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right align-top">
                        <Amount centavos={r.paid} />
                      </td>
                      <td className="px-3 py-2 text-right align-top">
                        {r.targetAmount === null ? (
                          <Badge tone="accent">No amount</Badge>
                        ) : monthly ? (
                          <Amount centavos={r.monthPaid} />
                        ) : (
                          <Amount centavos={Math.max(r.targetAmount - r.paid, 0)} />
                        )}
                      </td>
                      <td className="px-3 py-2 align-top">
                        {(() => {
                          const st = commitmentStatus({ ...commitment, targetAmount: r.targetAmount, paid: r.paid }, todayYmd())
                          const d = describeStatus(st, 'treasurer')
                          return (
                            <>
                              <Badge tone={d.tone}>{d.label}</Badge>
                              {(st.kind === 'BEHIND' || st.kind === 'ENDED_UNPAID') && <p className="mt-1 text-xs text-mute">{formatPHP(st.owed)} owed</p>}
                            </>
                          )
                        })()}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {invalid.length > 0 && <p className="text-sm text-brick">Fix the amounts marked in red (numbers like 1500 or 1500.50).</p>}
          <Button disabled={changes.length === 0 || invalid.length > 0 || stale.length > 0} onClick={() => setConfirming(true)}>
            Save {changes.length || ''} {changes.length === 1 ? 'amount' : 'amounts'}
          </Button>
          {stale.length > 0 && <p className="text-sm text-mute">Resolve the highlighted rows first.</p>}
        </>
      )}

      <ConfirmDialog
        open={confirming}
        title="Save these amounts?"
        confirmLabel="Save amounts"
        busy={save.isPending}
        error={save.error ? errorMessage(save.error) : null}
        onCancel={() => {
          setConfirming(false)
          save.reset()
        }}
        onConfirm={() =>
          save.mutate({
            data: { commitmentId: commitment.id, amounts: changes.map((c) => ({ memberId: c.memberId, amount: c.amount, expected: c.base })) },
          })
        }
      >
        <Summary rows={changes.slice(0, 8).map((c) => [c.name, c.was === null ? formatPHP(c.centavos) : `${formatPHP(c.was)} → ${formatPHP(c.centavos)}`])} />
        {changes.length > 8 && <p className="text-mute">…and {changes.length - 8} more.</p>}
        <p className="text-mute">Every change is saved in the audit log. If someone else changes one of these first, nothing is saved and you will be asked to review.</p>
      </ConfirmDialog>
    </div>
  )
}
