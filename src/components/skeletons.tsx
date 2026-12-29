import type { ReactNode } from 'react'
import { Card } from './ui'

/** A pulsing placeholder block. Decorative, so screen readers skip it; the wrapper announces "Loading" once. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-md bg-primary-soft ${className}`} />
}

function Loading({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" className="space-y-8">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

const Heading = ({ subtitle = true }: { subtitle?: boolean }) => (
  <div className="space-y-2.5">
    <Skeleton className="h-9 w-64 max-w-full" />
    {subtitle && <Skeleton className="h-4 w-96 max-w-full" />}
  </div>
)

export function TableSkeleton({ rows = 6, cols = 4 }: { rows?: number; cols?: number }) {
  const grid = { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }
  return (
    <div aria-hidden className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="grid gap-4 bg-primary-wash px-4 py-3.5" style={grid}>
        {Array.from({ length: cols }, (_, i) => (
          <Skeleton key={i} className="h-3.5 w-3/4 bg-primary-soft" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid gap-4 border-t border-line px-4 py-4" style={grid}>
          {Array.from({ length: cols }, (_, c) => (
            <Skeleton key={c} className={`h-4 ${c === cols - 1 ? 'ml-auto w-20' : c === 0 ? 'w-24' : 'w-3/4'}`} />
          ))}
        </div>
      ))}
    </div>
  )
}

function StatCardSkeleton() {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-lg" />
        <Skeleton className="h-4 w-28" />
      </div>
      <Skeleton className="mt-4 h-9 w-44" />
      <Skeleton className="mt-2.5 h-3 w-52 max-w-full" />
    </Card>
  )
}

function CommitmentCardSkeleton() {
  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <Skeleton className="size-11 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-40 max-w-full" />
          <Skeleton className="h-3.5 w-28" />
        </div>
      </div>
      <Skeleton className="mt-4 h-20 w-full rounded-lg" />
      <Skeleton className="mt-4 h-3 w-full rounded-full" />
      <Skeleton className="mt-3 h-3.5 w-56 max-w-full" />
    </Card>
  )
}

const ListRowSkeleton = () => (
  <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-surface px-4 py-4">
    <div className="flex items-center gap-3">
      <Skeleton className="size-11 rounded-xl" />
      <div className="space-y-2">
        <Skeleton className="h-5 w-48 max-w-full" />
        <Skeleton className="h-3.5 w-64 max-w-full" />
      </div>
    </div>
    <Skeleton className="h-6 w-28 rounded-full" />
  </div>
)

const FormCardSkeleton = ({ fields = 6 }: { fields?: number }) => (
  <Card className="space-y-5 p-6">
    <Skeleton className="h-6 w-48" />
    <div className="grid gap-4 sm:grid-cols-2">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-10 w-full" />
        </div>
      ))}
    </div>
    <Skeleton className="h-10 w-32" />
  </Card>
)

/* ----------------------------- member pages ----------------------------- */

export const DashboardSkeleton = () => (
  <Loading label="Loading your commitments">
    <Heading />
    <div className="grid gap-4 sm:grid-cols-2">
      {Array.from({ length: 4 }, (_, i) => (
        <CommitmentCardSkeleton key={i} />
      ))}
    </div>
  </Loading>
)

export const CommitmentDetailSkeleton = () => (
  <Loading label="Loading the commitment">
    <Skeleton className="h-4 w-32" />
    <div className="flex items-center gap-4">
      <Skeleton className="size-11 rounded-xl" />
      <div className="space-y-2.5">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-4 w-48" />
      </div>
    </div>
    <Skeleton className="h-36 w-full rounded-xl" />
    <Skeleton className="h-6 w-60" />
    <TableSkeleton rows={4} cols={4} />
  </Loading>
)

export const HistorySkeleton = () => (
  <Loading label="Loading your giving history">
    <div className="flex items-end justify-between gap-3">
      <Heading />
      <Skeleton className="h-10 w-48" />
    </div>
    <TableSkeleton rows={8} cols={4} />
  </Loading>
)

export const TithesSkeleton = () => (
  <Loading label="Loading your tithes and offerings">
    <Heading />
    <div className="grid gap-4 sm:grid-cols-2">
      <StatCardSkeleton />
      <StatCardSkeleton />
    </div>
    <div className="flex items-end justify-between">
      <Skeleton className="h-6 w-24" />
      <Skeleton className="h-10 w-48" />
    </div>
    <TableSkeleton rows={6} cols={5} />
  </Loading>
)

/* ---------------------------- treasurer pages ---------------------------- */

export const MemberRowsSkeleton = () => (
  <div aria-hidden className="space-y-3">
    {Array.from({ length: 4 }, (_, i) => (
      <div key={i} className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-4">
        <div className="space-y-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-3.5 w-60 max-w-full" />
        </div>
        <Skeleton className="h-10 w-32" />
      </div>
    ))}
  </div>
)

export const MembersSkeleton = () => (
  <Loading label="Loading members">
    <Heading />
    <Skeleton className="h-9 w-80 max-w-full" />
    <MemberRowsSkeleton />
  </Loading>
)

export const CommitmentsSkeleton = () => (
  <Loading label="Loading commitments">
    <Heading />
    <FormCardSkeleton fields={4} />
    <div className="space-y-3">
      <Skeleton className="h-6 w-48" />
      {Array.from({ length: 4 }, (_, i) => (
        <ListRowSkeleton key={i} />
      ))}
    </div>
  </Loading>
)

export const LedgerSkeleton = () => (
  <Loading label="Loading the ledger">
    <Heading />
    <FormCardSkeleton fields={6} />
    <div className="space-y-3">
      <Skeleton className="h-6 w-40" />
      <TableSkeleton rows={8} cols={5} />
    </div>
  </Loading>
)

export const TotalsCardsSkeleton = () => (
  <div aria-hidden className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
    {Array.from({ length: 3 }, (_, i) => (
      <Card key={i} className="space-y-4 p-5">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-lg" />
          <Skeleton className="h-5 w-40" />
        </div>
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-10 w-44" />
      </Card>
    ))}
  </div>
)

export const YearSkeleton = () => (
  <div aria-hidden className="space-y-5">
    <div className="grid gap-4 md:grid-cols-3">
      {Array.from({ length: 3 }, (_, i) => (
        <StatCardSkeleton key={i} />
      ))}
    </div>
    <TableSkeleton rows={6} cols={4} />
  </div>
)

export const ServicesSkeleton = () => (
  <Loading label="Loading service totals">
    <Heading />
    <div className="space-y-5">
      <Skeleton className="h-7 w-64" />
      <Skeleton className="h-10 w-96 max-w-full" />
      <TotalsCardsSkeleton />
    </div>
    <YearSkeleton />
  </Loading>
)

export const AuditSkeleton = () => (
  <Loading label="Loading the audit log">
    <Heading />
    <TableSkeleton rows={10} cols={4} />
  </Loading>
)

export const FollowUpSkeleton = () => (
  <Loading label="Loading follow-up">
    <Heading />
    <div className="grid gap-4 sm:grid-cols-2">
      <StatCardSkeleton />
      <StatCardSkeleton />
    </div>
    <TableSkeleton rows={5} cols={5} />
  </Loading>
)

/** Used for any page that does not have its own. */
export const GenericSkeleton = () => (
  <Loading label="Loading">
    <Heading />
    <TableSkeleton rows={5} cols={4} />
  </Loading>
)
