import { createFileRoute } from '@tanstack/react-router'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Amount, Badge, Button, Card, ConfirmDialog, Empty, errorMessage, Field, inputClass, Notice, Progress, Summary } from '~/components/ui'
import { fieldErrors } from '~/lib/forms'
import { COMMITMENT_FUNDS, formatPHP, FUND_LABELS, parseAmountToCentavos } from '~/lib/money'
import { adminCommitmentsQuery, memberOptionsQuery } from '~/lib/queries'
import { amountTextSchema } from '~/lib/validators'
import { z } from 'zod'
import { assignCommitmentFn } from '~/server/fns/commitments'

export const Route = createFileRoute('/_admin/admin/commitments')({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(adminCommitmentsQuery),
      context.queryClient.ensureQueryData(memberOptionsQuery),
    ]),
  component: Commitments,
})

const formSchema = z.object({
  title: z.string().trim().min(2, 'Give the commitment a name').max(80, 'Keep the name under 80 characters'),
  amount: amountTextSchema,
})

function Commitments() {
  const qc = useQueryClient()
  const { data: all } = useSuspenseQuery(adminCommitmentsQuery)
  const { data: members } = useSuspenseQuery(memberOptionsQuery)

  const [scope, setScope] = useState<'ALL' | 'SELECTED'>('ALL')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [memberSearch, setMemberSearch] = useState('')
  const [fund, setFund] = useState<(typeof COMMITMENT_FUNDS)[number]>('FAITH_PROMISE')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [filter, setFilter] = useState('')

  const shownMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase()
    return q ? members.filter((m) => `${m.name} ${m.username}`.toLowerCase().includes(q)) : members
  }, [members, memberSearch])

  const mut = useMutation({
    mutationFn: assignCommitmentFn,
    onSuccess: async (r) => {
      setConfirming(false)
      setResult(
        `Assigned to ${r.created} ${r.created === 1 ? 'member' : 'members'}.` +
          (r.skipped ? ` ${r.skipped} already had "${title.trim()}" and were left unchanged.` : ''),
      )
      setTitle('')
      setAmount('')
      setSelected(new Set())
      await qc.invalidateQueries({ queryKey: ['admin'] })
    },
  })

  const recipientCount = scope === 'ALL' ? members.length : selected.size

  function review() {
    setResult(null)
    const parsed = formSchema.safeParse({ title, amount })
    const errs = parsed.success ? {} : fieldErrors(parsed.error)
    if (scope === 'SELECTED' && selected.size === 0) errs.members = 'Choose at least one member'
    if (scope === 'ALL' && members.length === 0) errs.members = 'There are no verified members yet'
    setErrors(errs)
    if (Object.keys(errs).length === 0) setConfirming(true)
  }

  const rows = all.filter((c) =>
    filter.trim() ? `${c.memberName} ${c.username} ${c.title}`.toLowerCase().includes(filter.trim().toLowerCase()) : true,
  )

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-3xl">Commitments</h1>
        <p className="mt-1 text-sm text-mute">Set a target for a fund, for everyone at once or for specific members.</p>
      </div>

      <Card className="space-y-5 p-6">
        <h2 className="text-xl">Assign a commitment</h2>
        {result && <Notice tone="success">{result}</Notice>}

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
          <div className="space-y-2">
            <input
              className={inputClass}
              placeholder="Search members"
              aria-label="Search members"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
            />
            <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-md border border-line">
              {shownMembers.map((m) => (
                <li key={m.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-pine-wash">
                    <input
                      type="checkbox"
                      checked={selected.has(m.id)}
                      onChange={(e) =>
                        setSelected((prev) => {
                          const next = new Set(prev)
                          if (e.target.checked) next.add(m.id)
                          else next.delete(m.id)
                          return next
                        })
                      }
                    />
                    <span>
                      {m.name} <span className="text-mute">@{m.username}</span>
                    </span>
                  </label>
                </li>
              ))}
              {shownMembers.length === 0 && <li className="px-3 py-3 text-sm text-mute">No verified members match.</li>}
            </ul>
            <p className="text-sm text-mute">{selected.size} selected</p>
          </div>
        )}
        {errors.members && <p className="text-sm text-brick">{errors.members}</p>}

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Fund">
            {(p) => (
              <select {...p} className={inputClass} value={fund} onChange={(e) => setFund(e.target.value as typeof fund)}>
                {COMMITMENT_FUNDS.map((f) => (
                  <option key={f} value={f}>
                    {FUND_LABELS[f]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Name" error={errors.title} hint="e.g. Faith Promise 2027">
            {(p) => <input {...p} className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />}
          </Field>
          <Field label="Target amount (₱)" error={errors.amount}>
            {(p) => <input {...p} className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}
          </Field>
        </div>
        <Button onClick={review}>Review assignment</Button>
      </Card>

      <ConfirmDialog
        open={confirming}
        title="Assign this commitment?"
        confirmLabel={`Assign to ${recipientCount} ${recipientCount === 1 ? 'member' : 'members'}`}
        busy={mut.isPending}
        error={mut.error ? errorMessage(mut.error) : null}
        onCancel={() => {
          setConfirming(false)
          mut.reset()
        }}
        onConfirm={() => mut.mutate({ data: { scope, memberIds: scope === 'ALL' ? [] : [...selected], fund, title: title.trim(), amount } })}
      >
        <Summary
          rows={[
            ['Fund', FUND_LABELS[fund]],
            ['Name', title.trim()],
            ['Target each', formatPHP(parseAmountToCentavos(amount) ?? 0)],
            ['Recipients', scope === 'ALL' ? `All ${members.length} verified members` : `${selected.size} selected`],
          ]}
        />
        <p className="text-mute">Members who already have a commitment with this fund and name are skipped, never duplicated.</p>
      </ConfirmDialog>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl">All commitments</h2>
          <input className={`${inputClass} max-w-xs`} placeholder="Filter by member or name" aria-label="Filter commitments" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        {rows.length === 0 ? (
          <Empty title="No commitments yet">Assign one above and it will be listed here.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className="border-b border-line text-mute">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Member</th>
                  <th className="px-4 py-2.5 font-medium">Commitment</th>
                  <th className="w-44 px-4 py-2.5 font-medium">Progress</th>
                  <th className="px-4 py-2.5 text-right font-medium">Paid</th>
                  <th className="px-4 py-2.5 text-right font-medium">Remaining</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3">
                      {c.memberName} <span className="text-mute">@{c.username}</span>
                    </td>
                    <td className="px-4 py-3">
                      {c.title} <Badge>{FUND_LABELS[c.fund]}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Progress paid={c.paid} target={c.targetAmount} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Amount centavos={c.paid} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Amount centavos={Math.max(c.remaining, 0)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
