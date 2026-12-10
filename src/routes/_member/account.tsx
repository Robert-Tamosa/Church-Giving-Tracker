import { createFileRoute } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Button, Card, Field, inputClass, Notice } from '~/components/ui'
import { authClient } from '~/lib/auth-client'
import { fieldErrors } from '~/lib/forms'
import { passwordSchema } from '~/lib/validators'
import { z } from 'zod'

export const Route = createFileRoute('/_member/account')({ component: Account })

const changeSchema = z
  .object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword: passwordSchema, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })

function Account() {
  const { user } = Route.useRouteContext()
  const [v, setV] = useState({ currentPassword: '', newPassword: '', confirm: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [result, setResult] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setResult(null)
    const parsed = changeSchema.safeParse(v)
    if (!parsed.success) return setErrors(fieldErrors(parsed.error))
    setErrors({})
    setBusy(true)
    const { error } = await authClient.changePassword({
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
      revokeOtherSessions: true, // sign out every other device
    })
    setBusy(false)
    if (error) {
      return setResult({
        tone: 'error',
        text: error.status === 429 ? 'Too many attempts. Wait a minute and try again.' : 'Your current password is not correct.',
      })
    }
    setV({ currentPassword: '', newPassword: '', confirm: '' })
    setResult({ tone: 'success', text: 'Password changed. Any other devices were signed out.' })
  }

  return (
    <div className="max-w-md space-y-6">
      <div>
        <h1 className="text-3xl">Account</h1>
        <p className="mt-2 text-sm text-mute">
          {user.name} · @{user.username}
        </p>
      </div>
      <Card className="p-6">
        <h2 className="mb-4 text-xl">Change password</h2>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {result && <Notice tone={result.tone}>{result.text}</Notice>}
          <Field label="Current password" error={errors.currentPassword}>
            {(p) => <input {...p} className={inputClass} type="password" autoComplete="current-password" value={v.currentPassword} onChange={set('currentPassword')} />}
          </Field>
          <Field label="New password" error={errors.newPassword} hint="At least 8 characters.">
            {(p) => <input {...p} className={inputClass} type="password" autoComplete="new-password" value={v.newPassword} onChange={set('newPassword')} />}
          </Field>
          <Field label="Confirm new password" error={errors.confirm}>
            {(p) => <input {...p} className={inputClass} type="password" autoComplete="new-password" value={v.confirm} onChange={set('confirm')} />}
          </Field>
          <Button type="submit" busy={busy}>
            Change password
          </Button>
        </form>
      </Card>
    </div>
  )
}
