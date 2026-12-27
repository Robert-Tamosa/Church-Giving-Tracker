import { Link, useNavigate, useRouter, useRouterState, type LinkProps } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { LogOut, Menu, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useAfterDelay } from '~/lib/use-after-delay'
import type { SessionUser } from '~/server/fns/session'
import { authClient } from '~/lib/auth-client'

export type NavItem = { to: LinkProps['to']; label: string; icon: LucideIcon; badge?: number }

export function useSignOut() {
  const qc = useQueryClient()
  const router = useRouter()
  const navigate = useNavigate()
  return async () => {
    await authClient.signOut()
    qc.clear() // nothing from the last person's session may linger in memory
    await router.invalidate()
    await navigate({ to: '/login' })
  }
}

export function Brand({ onNavigate, size = 'md', name = 'Church Giving Tracker' }: { onNavigate?: () => void; size?: 'sm' | 'md'; name?: string }) {
  return (
    <Link to="/" onClick={onNavigate} className="flex items-center gap-2.5">
      <img src="/church-logo.png" alt="Church Logo" className={size === 'sm' ? 'size-10' : 'size-15'} />
      <span className={`font-bold leading-tight tracking-tight text-ink ${size === 'sm' ? 'text-base' : 'text-lg'}`}>{name}</span>
    </Link>
  )
}

/** The same panel is the fixed sidebar on large screens and the slide-in drawer on small ones. */
function SidebarContent({
  user,
  nav,
  onNavigate,
  onClose,
  brandName,
}: {
  user: SessionUser
  nav: NavItem[]
  onNavigate?: () => void
  /** Only the drawer has a close button. */
  onClose?: () => void
  brandName?: string
}) {
  const signOut = useSignOut()
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 px-5 py-5">
        <Brand onNavigate={onNavigate} name={brandName} />
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="-mr-2 grid size-10 shrink-0 place-items-center rounded-md text-mute hover:bg-primary-wash hover:text-primary-dark"
          >
            <X aria-hidden className="size-6" />
          </button>
        )}
      </div>

      <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3">
        {nav.map((n) => {
          const Icon = n.icon
          return (
            <Link
              key={n.label}
              to={n.to}
              onClick={onNavigate}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold"
              activeProps={{ className: 'bg-primary text-white shadow-sm', 'aria-current': 'page' }}
              inactiveProps={{ className: 'text-mute hover:bg-primary-wash hover:text-primary-dark' }}
            >
              <Icon aria-hidden className="size-5 shrink-0" />
              <span className="flex-1">{n.label}</span>
              {n.badge ? <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-ink">{n.badge}</span> : null}
            </Link>
          )
        })}
      </nav>

      <div className="border-t border-line p-4">
        <div className="mb-3 flex items-center gap-3">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-base font-bold text-ink">
            {user.name.trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{user.name}</p>
            <p className="text-xs text-mute">{user.role === 'admin' ? 'Treasurer' : 'Member'}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={signOut}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-mute hover:bg-primary-wash hover:text-primary-dark"
        >
          <LogOut aria-hidden className="size-5 shrink-0" />
          Sign out
        </button>
      </div>
    </div>
  )
}

export function Shell({ user, nav, children }: { user: SessionUser; nav: NavItem[]; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const drawer = useRef<HTMLDialogElement>(null)
  // Any navigation or filter/page change that is waiting on data. Under 150 ms nothing is shown at all.
  const loading = useAfterDelay(useRouterState({ select: (st) => st.isLoading }), 150)

  // Native <dialog>: the rest of the page goes dark and inert, focus stays inside, Esc closes.
  useEffect(() => {
    const el = drawer.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
    document.body.style.overflow = open ? 'hidden' : '' // the page behind must not scroll
    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  // Growing the window past the breakpoint while the menu is open would leave it stranded.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const close = () => mq.matches && setOpen(false)
    mq.addEventListener('change', close)
    return () => mq.removeEventListener('change', close)
  }, [])

  return (
    <div className="min-h-dvh lg:pl-64">
      {loading && (
        <div role="progressbar" aria-label="Loading" className="fixed inset-x-0 top-0 z-[60] h-1 overflow-hidden bg-primary-soft">
          <div className="h-full w-1/3 animate-[nav-progress_1.1s_ease-in-out_infinite] bg-primary" />
        </div>
      )}

      {/* Large screens: fixed left sidebar */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-line bg-surface lg:block">
        <SidebarContent user={user} nav={nav} />
      </aside>

      {/* Small screens: top bar with the menu icon */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface px-4 py-2 lg:hidden">
        <Brand size="sm" />
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
          aria-controls="mobile-nav"
          className="grid size-11 place-items-center rounded-md hover:bg-primary-wash"
        >
          <Menu aria-hidden className="size-6" />
        </button>
      </header>

      {/* Drawer from the right, the full height of the screen. The dimmed area behind it is the dialog's backdrop. */}
      <dialog
        ref={drawer}
        id="mobile-nav"
        aria-label="Menu"
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)} // a tap on the dark area closes it
        className="drawer mb-0 ml-auto mr-0 mt-0 h-dvh max-h-none w-[22rem] max-w-[88vw] border-l border-line bg-surface p-0 text-ink shadow-2xl"
      >
        <SidebarContent user={user} nav={nav} brandName="Church Giving Tracker" onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} />
      </dialog>

      <main aria-busy={loading} className="mx-auto max-w-5xl px-4 py-8 lg:px-8">
        {children}
      </main>
    </div>
  )
}
