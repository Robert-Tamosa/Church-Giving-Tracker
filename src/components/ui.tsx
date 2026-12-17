import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link, type ErrorComponentProps } from '@tanstack/react-router'
import { formatPHP } from '~/lib/money'

export const errorMessage = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong.')

/* ------------------------------ buttons ------------------------------ */

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
const variants: Record<Variant, string> = {
  primary: 'bg-pine text-white hover:bg-pine-dark',
  secondary: 'border border-line bg-surface text-ink hover:bg-pine-wash',
  danger: 'bg-brick text-white hover:bg-[#8c3226]',
  ghost: 'text-pine hover:bg-pine-wash',
}

export function Button({
  variant = 'primary',
  busy,
  className = '',
  disabled,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${className}`}
      {...rest}
    />
  )
}

/* ------------------------------- fields ------------------------------- */

export const inputClass =
  'block w-full rounded-md border border-line bg-surface px-3 py-2 text-base text-ink placeholder:text-mute/70 aria-[invalid=true]:border-brick sm:text-sm'

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string
  error?: string
  hint?: string
  children: (a: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode
}) {
  const id = useId()
  const descId = error || hint ? `${id}-desc` : undefined
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children({ id, 'aria-describedby': descId, 'aria-invalid': error ? true : undefined })}
      {(error || hint) && (
        <p id={descId} className={`text-sm ${error ? 'text-brick' : 'text-mute'}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  )
}

/* ----------------------------- display bits ----------------------------- */

export function Card({ className = '', ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-lg border border-line bg-surface ${className}`} {...rest} />
}

const tones = {
  neutral: 'bg-line/50 text-ink',
  pine: 'bg-pine-wash text-pine-dark',
  amber: 'bg-amber-wash text-amber',
  brick: 'bg-brick-wash text-brick',
}
export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={`flex items-center rounded px-2 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>
}

export function Notice({ tone, children }: { tone: 'error' | 'success' | 'info'; children: ReactNode }) {
  const cls = {
    error: 'border-brick/40 bg-brick-wash text-brick',
    success: 'border-pine/40 bg-pine-wash text-pine-dark',
    info: 'border-line bg-surface text-ink',
  }[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-md border px-3 py-2 text-sm ${cls}`}>
      {children}
    </div>
  )
}

/** Thick bar = how much of the promise has been kept. */
export function Progress({ paid, target }: { paid: number; target: number }) {
  const pct = target > 0 ? Math.max(0, Math.min(100, Math.round((paid / target) * 100))) : 0
  return (
    <div
      role="progressbar"
      aria-label="Amount paid"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="h-3 w-full overflow-hidden rounded-full bg-line/70"
    >
      <div className="h-full rounded-full bg-pine" style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Amount({ centavos, className = '' }: { centavos: number; className?: string }) {
  return <span className={`tabular ${centavos < 0 ? 'text-brick' : ''} ${className}`}>{formatPHP(centavos)}</span>
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line px-6 py-10 text-center">
      <p className="font-serif text-lg">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-mute">{children}</p>}
    </div>
  )
}

export function Pager({ page, hasMore, onChange }: { page: number; hasMore: boolean; onChange: (p: number) => void }) {
  if (page === 0 && !hasMore) return null
  return (
    <div className="flex items-center justify-between pt-3 text-sm">
      <Button variant="secondary" disabled={page === 0} onClick={() => onChange(page - 1)}>
        Newer
      </Button>
      <span className="text-mute">Page {page + 1}</span>
      <Button variant="secondary" disabled={!hasMore} onClick={() => onChange(page + 1)}>
        Older
      </Button>
    </div>
  )
}

/* ------------------------------- dialog ------------------------------- */

/** Native <dialog>: focus trap, Esc to close and backdrop come for free. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  tone = 'primary',
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  children: ReactNode
  confirmLabel: string
  tone?: 'primary' | 'danger'
  busy?: boolean
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onCancel()
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-0 text-ink shadow-xl"
    >
      <div className="space-y-4 p-6">
        <h2 className="text-xl">{title}</h2>
        <div className="space-y-3 text-sm">{children}</div>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant={tone} busy={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  )
}

/** Label + value rows for confirmation summaries. */
export function Summary({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="divide-y divide-line rounded-md border border-line">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 px-3 py-2">
          <dt className="text-mute">{k}</dt>
          <dd className="text-right font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

/* --------------------------- router fallbacks --------------------------- */

export function ErrorView({ error, reset }: ErrorComponentProps) {
  return (
    <div className="mx-auto max-w-md space-y-4 px-6 py-16 text-center">
      <h1 className="text-2xl">That did not load</h1>
      <p className="text-sm text-mute">{errorMessage(error)}</p>
      <div className="flex justify-center gap-2">
        <Button onClick={reset}>Try again</Button>
        <Link to="/" className="inline-flex items-center rounded-md px-4 py-2 text-sm font-semibold text-pine hover:bg-pine-wash">
          Go home
        </Link>
      </div>
    </div>
  )
}

export function NotFoundView() {
  return (
    <div className="mx-auto max-w-md space-y-3 px-6 py-16 text-center">
      <h1 className="text-2xl">Page not found</h1>
      <p className="text-sm text-mute">The page you are looking for does not exist.</p>
      <Link to="/" className="text-sm font-semibold text-pine underline">
        Back to the portal
      </Link>
    </div>
  )
}
