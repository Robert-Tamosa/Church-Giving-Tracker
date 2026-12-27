import { createFileRoute, Link } from '@tanstack/react-router'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { z } from 'zod'
import { Badge, Button, ConfirmDialog, Empty, errorMessage, Field, inputClass, Notice, Summary } from '~/components/ui'
import { formatDateTime } from '~/lib/format'
import { memberCountsQuery, membersQuery } from '~/lib/queries'
import { MEMBER_STATUSES, passwordSchema, type MemberStatus } from '~/lib/validators'
import { resetMemberPasswordFn, reviewMemberFn } from '~/server/fns/members'
import { MemberRowsSkeleton, MembersSkeleton } from '~/components/skeletons'
import { UpdatingRegion } from '~/components/updating'
import { useListQuery } from '~/lib/use-list-query'

const searchSchema = z.object({ status: z.enum(MEMBER_STATUSES).default('PENDING').catch('PENDING') })

export const Route = createFileRoute('/_admin/admin/members')({
  validateSearch: searchSchema,
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(membersQuery('PENDING')),
      context.queryClient.ensureQueryData(memberCountsQuery),
    ]),
  component: Members,
  pendingComponent: MembersSkeleton,
})

type Member = { id: string; name: string; username: string | null; createdAt: string }
const TAB_LABELS: Record<MemberStatus, string> = { PENDING: 'To review', VERIFIED: 'Verified', REJECTED: 'Declined' }

function randomPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no look-alikes (0/O, 1/l/I)
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}

function Members() {
  const { status } = Route.useSearch()
  const qc = useQueryClient()
  const { data: members, updating } = useListQuery(membersQuery(status))
  const { data: counts } = useSuspenseQuery(memberCountsQuery)
  const [review, setReview] = useState<{ member: Member; decision: MemberStatus } | null>(null)
  const [resetFor, setResetFor] = useState<Member | null>(null)
  const [tempPassword, setTempPassword] = useState('')
  const [done, setDone] = useState<string | null>(null)

  const reviewMut = useMutation({
    mutationFn: (v: { userId: string; decision: MemberStatus }) => reviewMemberFn({ data: v }),
    onSuccess: async () => {
      setDone(
        review?.decision === 'VERIFIED'
          ? `${review.member.name} is verified and can now see their records.`
          : review?.decision === 'REJECTED'
            ? `${review.member.name} was declined.`
            : `${review?.member.name}'s request was reopened for review.`,
      )
      setReview(null)
      await qc.invalidateQueries({ queryKey: ['admin'] })
    },
  })
  const resetMut = useMutation({
    mutationFn: (v: { userId: string; newPassword: string }) => resetMemberPasswordFn({ data: v }),
    onSuccess: () => {
      setDone(`Password reset for ${resetFor?.name}. Give them the temporary password in person; they can change it under Account.`)
      setResetFor(null)
      setTempPassword('')
    },
  })

  const pwCheck = passwordSchema.safeParse(tempPassword)

  const decisionCopy = {
    VERIFIED: { title: 'Verify this member?', confirm: 'Verify member', tone: 'primary' as const, body: 'They will be able to see their own commitments and giving history.' },
    REJECTED: { title: 'Decline this signup?', confirm: 'Decline signup', tone: 'danger' as const, body: 'They will see a "verification declined" message and no records.' },
    PENDING: { title: 'Reopen this request?', confirm: 'Reopen request', tone: 'primary' as const, body: 'It moves back to "To review" so you can verify or decline it again.' },
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl">Members</h1>
        <p className="mt-1 text-sm text-mute">Check each signup against the church's records before verifying.</p>
      </div>

      {done && <Notice tone="success">{done}</Notice>}

      <nav aria-label="Member status" className="flex gap-1 border-b border-line">
        {MEMBER_STATUSES.map((s) => (
          <Link
            key={s}
            to="/admin/members"
            search={{ status: s }}
            onClick={() => setDone(null)}
            className="-mb-px border-b-2 px-4 py-2 text-sm font-semibold"
            activeOptions={{ includeSearch: true }}
            activeProps={{ className: 'border-primary text-primary-dark', 'aria-current': 'page' }}
            inactiveProps={{ className: 'border-transparent text-mute hover:text-ink' }}
          >
            {TAB_LABELS[s]}{' '}
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${s === 'PENDING' && counts[s] > 0 ? 'bg-accent text-ink' : 'bg-white-100 text-white-800'}`}>{counts[s]}</span>
          </Link>
        ))}
      </nav>

      <UpdatingRegion updating={updating}>
      {!members ? (
        <MemberRowsSkeleton />
      ) : members.length === 0 ? (
        <Empty title={status === 'PENDING' ? 'No signups waiting' : 'Nobody here'}>
          {status === 'PENDING' ? 'New signups will appear here for you to review.' : 'Members with this status will be listed here.'}
        </Empty>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-semibold">{m.name}</p>
                <p className="text-sm text-mute">
                  @{m.username} · signed up {formatDateTime(m.createdAt)}
                </p>
              </div>
              <div className="flex gap-2">
                {status === 'PENDING' && (
                  <>
                    <Button onClick={() => setReview({ member: m, decision: 'VERIFIED' })}>Verify</Button>
                    <Button variant="secondary" onClick={() => setReview({ member: m, decision: 'REJECTED' })}>
                      Decline
                    </Button>
                  </>
                )}
                {status === 'REJECTED' && (
                  <Button variant="secondary" onClick={() => setReview({ member: m, decision: 'PENDING' })}>
                    Reopen request
                  </Button>
                )}
                {status === 'VERIFIED' && (
                  <>
                    <Badge tone="primary">Verified</Badge>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setDone(null)
                        setTempPassword(randomPassword())
                        setResetFor(m)
                      }}
                    >
                      Reset password
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      </UpdatingRegion>

      <ConfirmDialog
        open={!!review}
        title={review ? decisionCopy[review.decision].title : ''}
        confirmLabel={review ? decisionCopy[review.decision].confirm : ''}
        tone={review ? decisionCopy[review.decision].tone : 'primary'}
        busy={reviewMut.isPending}
        error={reviewMut.error ? errorMessage(reviewMut.error) : null}
        onCancel={() => {
          setReview(null)
          reviewMut.reset()
        }}
        onConfirm={() => review && reviewMut.mutate({ userId: review.member.id, decision: review.decision })}
      >
        {review && (
          <>
            <Summary rows={[['Name', review.member.name], ['Username', `@${review.member.username}`]]} />
            <p className="text-mute">{decisionCopy[review.decision].body}</p>
          </>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={!!resetFor}
        title="Reset password"
        confirmLabel="Set temporary password"
        busy={resetMut.isPending}
        error={resetMut.error ? errorMessage(resetMut.error) : null}
        onCancel={() => {
          setResetFor(null)
          resetMut.reset()
        }}
        onConfirm={() => resetFor && pwCheck.success && resetMut.mutate({ userId: resetFor.id, newPassword: tempPassword })}
      >
        {resetFor && (
          <>
            <p>
              Set a temporary password for <strong>{resetFor.name}</strong> (@{resetFor.username}). Their current sessions
              will be signed out. Confirm who they are before sharing it.
            </p>
            <Field label="Temporary password" error={tempPassword && !pwCheck.success ? pwCheck.error.issues[0]?.message : undefined}>
              {(p) => (
                <div className="flex gap-2">
                  <input {...p} className={`${inputClass} font-mono`} value={tempPassword} onChange={(e) => setTempPassword(e.target.value)} />
                  <Button variant="secondary" onClick={() => setTempPassword(randomPassword())}>
                    New
                  </Button>
                </div>
              )}
            </Field>
          </>
        )}
      </ConfirmDialog>
    </div>
  )
}
