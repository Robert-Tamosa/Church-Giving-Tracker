import { Link, useNavigate, useRouter, type LinkProps } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { authClient } from '~/lib/auth-client'
import type { SessionUser } from '~/server/fns/session'
import { Button } from './ui'

export type NavItem = { to: LinkProps['to']; label: string; badge?: number }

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

export function Shell({ user, nav, children }: { user: SessionUser; nav: NavItem[]; children: ReactNode }) {
  const signOut = useSignOut()
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link to="/" className="font-serif text-xl">
            Church Giving Portal
          </Link>
          <nav aria-label="Main" className="flex flex-1 flex-wrap items-center gap-1">
            {nav.map((n) => (
              <Link
                key={n.label}
                to={n.to}
                className="rounded-md px-3 py-1.5 text-sm font-medium text-mute hover:bg-pine-wash hover:text-ink"
                activeProps={{ className: 'bg-pine-wash text-pine-dark', 'aria-current': 'page' }}
              >
                {n.label}
                {n.badge ? (
                  <span className="ml-1.5 rounded-full bg-amber-wash px-1.5 text-xs font-semibold text-amber">{n.badge}</span>
                ) : null}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-mute">{user.name}</span>
            <Button variant="secondary" onClick={signOut}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
    </div>
  )
}
