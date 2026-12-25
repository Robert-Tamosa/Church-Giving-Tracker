import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { AuthCard } from '~/components/auth-card'
import { Button, Field, inputClass, Notice } from '~/components/ui'
import { authClient } from '~/lib/auth-client'
import { fieldErrors } from '~/lib/forms'
import { loadSession, redirectHome } from '~/lib/session'
import { hiddenEmailFor, registerSchema } from '~/lib/validators'

export const Route = createFileRoute('/register')({
  beforeLoad: async ({ context }) => {
    const user = await loadSession(context.queryClient)
    if (user) redirectHome(user)
  },
  component: RegisterPage,
})

function RegisterPage() {
  const qc = useQueryClient()
  const router = useRouter()
  const navigate = useNavigate()
  const [values, setValues] = useState({ name: '', username: '', password: '', confirmPassword: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    const parsed = registerSchema.safeParse(values)
    if (!parsed.success) return setErrors(fieldErrors(parsed.error))
    setErrors({})
    setBusy(true)
    const { name, username, password } = parsed.data
    // The server derives the email again and forces status = PENDING; this value is only for the typed client.
    const { error } = await authClient.signUp.email({ name, username, password, email: hiddenEmailFor(username) })
    setBusy(false)
    if (error) {
      setFormError(
        error.status === 429
          ? 'Too many attempts. Please try again later.'
          : (error.message ?? 'We could not create your account. Please try again.'),
      )
      return
    }
    await qc.invalidateQueries({ queryKey: ['session'] })
    await router.invalidate()
    await navigate({ to: '/' })
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="The church treasurer will verify your details before you can see your records."
      footer={
        <>
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-primary underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Notice tone="error">{formError}</Notice>}
        <Field label="Full name" error={errors.name} hint="Use the name the church office knows you by.">
          {(p) => <input {...p} className={inputClass} autoComplete="name" value={values.name} onChange={set('name')} />}
        </Field>
        <Field label="Username" error={errors.username} hint="Letters, numbers, dots and underscores. You will sign in with this.">
          {(p) => (
            <input
              {...p}
              className={inputClass}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={values.username}
              onChange={set('username')}
            />
          )}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters.">
          {(p) => (
            <input {...p} className={inputClass} type="password" autoComplete="new-password" value={values.password} onChange={set('password')} />
          )}
        </Field>
        <Field label="Confirm password" error={errors.confirmPassword}>
          {(p) => (
            <input
              {...p}
              className={inputClass}
              type="password"
              autoComplete="new-password"
              value={values.confirmPassword}
              onChange={set('confirmPassword')}
            />
          )}
        </Field>
        <Button type="submit" busy={busy} className="w-full">
          Create account
        </Button>
      </form>
    </AuthCard>
  )
}
