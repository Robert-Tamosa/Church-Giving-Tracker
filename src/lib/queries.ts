import { queryOptions } from '@tanstack/react-query'
import type { MemberStatus } from './validators'
import type { CommitmentType } from './money'
import { auditLogFn } from '../server/fns/audit'
import { adminCommitmentsFn, commitmentAssignmentsFn, commitmentDetailFn, memberOptionsFn, myCommitmentsFn } from '../server/fns/commitments'
import { adminLedgerFn, myHistoryFn } from '../server/fns/ledger'
import { listMembersFn, memberCountsFn } from '../server/fns/members'
import { getSessionFn } from '../server/fns/session'

export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: () => getSessionFn(),
  staleTime: 5_000,
})

// ---- member ----
export const myCommitmentsQuery = queryOptions({
  queryKey: ['me', 'commitments'],
  queryFn: () => myCommitmentsFn(),
})
export const commitmentQuery = (id: string) =>
  queryOptions({ queryKey: ['me', 'commitment', id], queryFn: () => commitmentDetailFn({ data: { id } }) })
export const historyQuery = (page: number, fund?: CommitmentType) =>
  queryOptions({ queryKey: ['me', 'history', page, fund ?? 'ALL'], queryFn: () => myHistoryFn({ data: { page, fund } }) })

// ---- treasurer ----
export const memberCountsQuery = queryOptions({ queryKey: ['admin', 'member-counts'], queryFn: () => memberCountsFn() })
export const membersQuery = (status: MemberStatus) =>
  queryOptions({ queryKey: ['admin', 'members', status], queryFn: () => listMembersFn({ data: { status } }) })
export const adminCommitmentsQuery = queryOptions({
  queryKey: ['admin', 'commitments'],
  queryFn: () => adminCommitmentsFn(),
})
export const commitmentAssignmentsQuery = (commitmentId: string) =>
  queryOptions({
    queryKey: ['admin', 'commitment-assignments', commitmentId],
    queryFn: () => commitmentAssignmentsFn({ data: { commitmentId } }),
  })
export const memberOptionsQuery = queryOptions({ queryKey: ['admin', 'member-options'], queryFn: () => memberOptionsFn() })
export const adminLedgerQuery = (page: number) =>
  queryOptions({ queryKey: ['admin', 'ledger', page], queryFn: () => adminLedgerFn({ data: { page } }) })
export const auditQuery = (page: number) =>
  queryOptions({ queryKey: ['admin', 'audit', page], queryFn: () => auditLogFn({ data: { page } }) })
