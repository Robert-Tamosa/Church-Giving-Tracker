import { LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * Wrap the part of a page that changes when a filter, page or date changes.
 * The old content stays (no jump), goes slightly faded and cannot be clicked, and a small chip says it is updating.
 */
export function UpdatingRegion({ updating, children }: { updating: boolean; children: ReactNode }) {
  return (
    <div aria-busy={updating} className="relative">
      <div className={`transition-opacity duration-150 ${updating ? 'pointer-events-none opacity-60' : ''}`}>{children}</div>
      {updating && (
        <span
          role="status"
          className="absolute left-1/2 top-0 z-10 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-white shadow-md"
        >
          <LoaderCircle aria-hidden className="size-3.5 animate-spin" />
          Updating…
        </span>
      )}
    </div>
  )
}
