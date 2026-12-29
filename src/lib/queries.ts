import { queryOptions } from '@tanstack/react-query'
import type { MemberStatus } from './validators'
import type { CommitmentType } from './money'
import { auditLogFn } from '../server/fns/audit'
import { adminCommitmentsFn, commitmentAssignmentsFn, commitmentDetailFn, memberOptionsFn, myCommitmentsFn } from '../server/fns/commitments'
import { adminLedgerFn, myHistoryFn, myTithesOfferingsFn } from '../server/fns/ledger'
import { listMembersFn, memberCountsFn, searchMembersFn } from '../server/fns/members'
import { serviceTotalsFn, yearSummaryFn } from '../server/fns/services'
import { followUpFn } from '../server/fns/followup'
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

export const myTithesQuery = (page: number, fund?: 'TITHE' | 'OFFERING') =>
  queryOptions({ queryKey: ['me', 'tithes', page, fund ?? 'ALL'], queryFn: () => myTithesOfferingsFn({ data: { page, fund } }) })

/** Member autocomplete. `q` is already debounced by the caller. */
export const memberSearchQuery = (q: string, hasCommitment: boolean) =>
  queryOptions({
    queryKey: ['admin', 'member-search', q, hasCommitment],
    queryFn: () => searchMembersFn({ data: { q, hasCommitment } }),
    staleTime: 15_000,
  })

export const serviceTotalsQuery = (date: string) =>
  queryOptions({ queryKey: ['admin', 'service-totals', date], queryFn: () => serviceTotalsFn({ data: { date } }) })
export const yearSummaryQuery = (year: number) =>
  queryOptions({ queryKey: ['admin', 'year-summary', year], queryFn: () => yearSummaryFn({ data: { year } }) })

export const followUpQuery = queryOptions({ queryKey: ['admin', 'follow-up'], queryFn: () => followUpFn() })
