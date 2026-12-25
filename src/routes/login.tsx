import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { AuthCard } from '~/components/auth-card'
import { Button, Field, inputClass, Notice } from '~/components/ui'
import { authClient } from '~/lib/auth-client'
import { fieldErrors } from '~/lib/forms'
import { loadSession, redirectHome } from '~/lib/session'
import { loginSchema } from '~/lib/validators'

export const Route = createFileRoute('/login')({
  beforeLoad: async ({ context }) => {
    const user = await loadSession(context.queryClient)
    if (user) redirectHome(user)
  },
  component: LoginPage,
})

function LoginPage() {
  const qc = useQueryClient()
  const router = useRouter()
  const navigate = useNavigate()
  const [values, setValues] = useState({ username: '', password: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    const parsed = loginSchema.safeParse(values)
    if (!parsed.success) return setErrors(fieldErrors(parsed.error))
    setErrors({})
    setBusy(true)
    const { error } = await authClient.signIn.username(parsed.data)
    setBusy(false)
    if (error) {
      setFormError(
        error.status === 429
          ? 'Too many sign-in attempts. Wait a minute, then try again.'
          : error.status === 403
            ? (error.message ?? 'This account is disabled. Contact the church office.')
            : 'That username and password do not match.', // same message whether or not the username exists
      )
      return
    }
    await qc.invalidateQueries({ queryKey: ['session'] })
    await router.invalidate()
    await navigate({ to: '/' })
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="View your commitments and giving history."
      footer={
        <>
          New here?{' '}
          <Link to="/register" className="font-semibold text-primary underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Notice tone="error">{formError}</Notice>}
        <Field label="Username" error={errors.username}>
          {(p) => (
            <input
              {...p}
              className={inputClass}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={values.username}
              onChange={(e) => setValues((v) => ({ ...v, username: e.target.value }))}
            />
          )}
        </Field>
        <Field label="Password" error={errors.password}>
          {(p) => (
            <input
              {...p}
              className={inputClass}
              type="password"
              autoComplete="current-password"
              value={values.password}
              onChange={(e) => setValues((v) => ({ ...v, password: e.target.value }))}
            />
          )}
        </Field>
        <Button type="submit" busy={busy} className="w-full">
          Sign in
        </Button>
        <p className="text-center text-xs text-mute">Forgot your password? Ask the church treasurer to reset it for you.</p>
      </form>
    </AuthCard>
  )
}
