import type { ReactNode } from 'react'
import { Card } from './ui'

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <p className="font-serif text-lg text-pine-dark">Church Giving Portal</p>
          <h1 className="mt-2 text-3xl">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-mute">{subtitle}</p>}
        </div>
        <Card className="p-6">{children}</Card>
        {footer && <p className="text-center text-sm text-mute">{footer}</p>}
      </div>
    </main>
  )
}
