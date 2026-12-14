import { Link, useNavigate, useRouter, type LinkProps } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { LogOut, Menu, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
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

/** The same panel is the fixed sidebar on large screens and the slide-in menu on small ones. */
function SidebarContent({
  user,
  nav,
  onNavigate,
  onClose,
}: {
  user: SessionUser
  nav: NavItem[]
  onNavigate?: () => void
  onClose?: () => void
}) {
  const signOut = useSignOut()
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 py-5">
        <Link to="/" onClick={onNavigate} className="font-serif text-xl leading-tight">
          Church Giving Tracker
        </Link>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="-mr-2 grid size-10 place-items-center rounded-md text-mute hover:bg-pine-wash hover:text-ink"
          >
            <X aria-hidden className="size-5" />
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
              className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-mute hover:bg-pine-wash hover:text-ink"
              activeProps={{ className: 'bg-pine-wash text-pine-dark', 'aria-current': 'page' }}
            >
              <Icon aria-hidden className="size-5 shrink-0" />
              <span className="flex-1">{n.label}</span>
              {n.badge ? (
                <span className="rounded-full bg-amber-wash px-2 text-xs font-semibold text-amber">{n.badge}</span>
              ) : null}
            </Link>
          )
        })}
      </nav>

      <div className="border-t border-line p-4">
        <p className="truncate text-sm font-medium">{user.name}</p>
        <p className="mb-3 text-xs text-mute">{user.role === 'admin' ? 'Treasurer' : 'Member'}</p>
        <button
          type="button"
          onClick={signOut}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-mute hover:bg-pine-wash hover:text-ink"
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

  // Native <dialog>: focus trap and Esc to close come for free.
  useEffect(() => {
    const el = drawer.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  // Growing the window past the breakpoint while the menu is open would leave a stray overlay.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const close = () => mq.matches && setOpen(false)
    mq.addEventListener('change', close)
    return () => mq.removeEventListener('change', close)
  }, [])

  return (
    <div className="min-h-dvh lg:pl-64">
      {/* Large screens: fixed left sidebar */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-line bg-surface lg:block">
        <SidebarContent user={user} nav={nav} />
      </aside>

      {/* Small screens: top bar with a menu button that opens the same navigation */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-surface px-4 py-2 lg:hidden">
        <Link to="/" className="font-serif text-lg">
          Church Giving Portal
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
          aria-controls="mobile-nav"
          className="grid size-11 place-items-center rounded-md hover:bg-pine-wash"
        >
          <Menu aria-hidden className="size-6" />
        </button>
      </header>

      <dialog
        ref={drawer}
        id="mobile-nav"
        aria-label="Menu"
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)} // tap the dimmed area to close
        className="ml-auto mr-0 my-0 h-dvh max-h-none w-72 max-w-[85vw] border-l border-line bg-surface p-0 text-ink backdrop:bg-ink/40"
      >
        <SidebarContent user={user} nav={nav} onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} />
      </dialog>

      <main className="mx-auto max-w-5xl px-4 py-8 lg:px-8">{children}</main>
    </div>
  )
}
