import { CircleAlert, CircleCheck, Info, LoaderCircle, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link, type ErrorComponentProps } from '@tanstack/react-router'
import { formatPHP } from '~/lib/money'

export const errorMessage = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong.')

/* ------------------------------ buttons ------------------------------ */

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
const variants: Record<Variant, string> = {
  primary: 'bg-primary text-white shadow-sm hover:bg-primary-dark',
  secondary: 'border border-primary/40 bg-surface text-primary-dark hover:border-primary hover:bg-primary-wash',
  danger: 'bg-brick text-white shadow-sm hover:brightness-90',
  ghost: 'text-primary hover:bg-primary-wash',
}

export function Button({
  variant = 'primary',
  busy,
  className = '',
  disabled,
  type = 'button',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${className}`}
      {...rest}
    >
      {busy && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
      {children}
    </button>
  )
}

/* ------------------------------- fields ------------------------------- */

export const inputClass =
  'block w-full rounded-md border border-edge bg-surface px-3 py-2 text-base text-ink placeholder:text-white-600 focus:border-primary aria-[invalid=true]:border-brick sm:text-sm'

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
      <label htmlFor={id} className="block text-sm font-semibold">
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

const cardTones = {
  plain: 'border-line bg-surface',
  soft: 'border-primary-soft bg-primary-wash',
  primary: 'border-primary bg-primary text-white shadow-lg shadow-primary/25',
  accent: 'border-accent bg-accent-wash',
}
export type CardTone = keyof typeof cardTones

export function Card({ tone = 'plain', className = '', ...rest }: React.HTMLAttributes<HTMLDivElement> & { tone?: CardTone }) {
  return <div className={`rounded-xl border ${cardTones[tone]} ${className}`} {...rest} />
}

/**
 * A big number with a small label, optionally with an icon chip. The number is always the loudest thing on the card.
 * `primary` is solid indigo with white text; the others keep dark text for contrast.
 */
export function StatCard({
  label,
  amount,
  note,
  icon: Icon,
  tone = 'plain',
}: {
  label: string
  /** Centavos; shown as pesos in the heaviest weight on the card. */
  amount: number
  note?: ReactNode
  icon?: LucideIcon
  tone?: CardTone
}) {
  const onDark = tone === 'primary'
  const chip = { plain: 'bg-primary-wash text-primary', soft: 'bg-surface text-primary', primary: 'bg-white/15 text-white', accent: 'bg-accent text-ink' }[tone]
  return (
    <Card tone={tone} className="p-5">
      <div className="flex items-center gap-3">
        {Icon && (
          <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${chip}`}>
            <Icon aria-hidden className="size-5" />
          </span>
        )}
        <p className={`text-sm font-semibold ${onDark ? 'text-white/85' : 'text-mute'}`}>{label}</p>
      </div>
      <p className={`mt-3 text-3xl tracking-tight ${onDark ? 'text-white' : 'text-primary-dark'}`}>
        <Amount centavos={amount} className="font-extrabold" />
      </p>
      {note && <div className={`mt-1 text-xs ${onDark ? 'text-white/80' : 'text-mute'}`}>{note}</div>}
    </Card>
  )
}

const tones = {
  neutral: 'bg-white-100 text-white-800',
  primary: 'bg-primary-soft text-primary-dark',
  accent: 'bg-accent-wash text-accent-ink ring-1 ring-inset ring-accent/70',
  brick: 'bg-brick-wash text-brick',
}
export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>
}

export function Notice({ tone, children }: { tone: 'error' | 'success' | 'info'; children: ReactNode }) {
  const { cls, Icon } = {
    error: { cls: 'border-brick/40 bg-brick-wash text-brick', Icon: CircleAlert },
    success: { cls: 'border-primary/30 bg-primary-wash text-primary-dark', Icon: CircleCheck },
    info: { cls: 'border-accent/70 bg-accent-wash text-accent-ink', Icon: Info },
  }[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm font-medium ${cls}`}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div>{children}</div>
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
      className="h-3 w-full overflow-hidden rounded-full bg-primary-soft ring-1 ring-inset ring-primary/15"
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Amount({ centavos, className = '' }: { centavos: number; className?: string }) {
  return <span className={`tabular ${className.includes('font-') ? '' : 'font-semibold'} ${centavos < 0 ? 'text-brick' : ''} ${className}`}>{formatPHP(centavos)}</span>
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-primary/30 bg-primary-wash/50 px-6 py-10 text-center">
      <p className="text-lg font-bold tracking-tight text-primary-dark">{title}</p>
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
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-ink shadow-xl"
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
        <Link to="/" className="inline-flex items-center rounded-md px-4 py-2 text-sm font-semibold text-primary hover:bg-primary-wash">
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
      <Link to="/" className="text-sm font-semibold text-primary underline">
        Back to the portal
      </Link>
    </div>
  )
}
