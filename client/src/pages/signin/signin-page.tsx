import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CodeInput } from '@/components/ui/code-input'
import { inputClass } from '@/components/ui/field'
import { ErrorNote, Skeleton } from '@/components/ui/states'
import { errorMessage } from '@/lib/api'
import { type NewApiKey, useRequestCode, useSession, useVerifyCode } from '@/lib/gateway'
import { useTitle } from '@/lib/use-title'

/** Only paths inside this app, never another site. */
const safeNext = (next: string | null) => (next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard')

export default function SignInPage() {
  useTitle('Sign in')
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const navigate = useNavigate()
  const qc = useQueryClient()
  const session = useSession()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState<{ delivery: 'email' | 'server-log' }>()
  const [cooldown, setCooldown] = useState(0)
  const [firstKey, setFirstKey] = useState<NewApiKey>()
  const requestCode = useRequestCode()
  const verify = useVerifyCode()

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const finish = () => {
    void qc.invalidateQueries({ queryKey: ['session'] })
    navigate(next, { replace: true })
  }

  const send = () =>
    requestCode.mutate(email, {
      onSuccess: (r) => {
        setEmail(r.email)
        setSent({ delivery: r.delivery })
        setCode('')
        setCooldown(60)
        verify.reset()
      },
    })

  const check = (value: string) =>
    verify.mutate(
      { email, code: value },
      {
        onSuccess: (r) => {
          if (r.api_key) setFirstKey(r.api_key) // shown once, before moving on
          else finish()
        },
      },
    )

  if (session.isPending) return <Skeleton className="mx-auto h-72 max-w-md" />
  if (session.data?.user && !firstKey && !verify.isSuccess) return <Navigate to={next} replace />

  return (
    <Card className="mx-auto max-w-md space-y-5 p-6 sm:mt-8 sm:p-8">
      {firstKey ? (
        <>
          <div>
            <h1 className="text-2xl font-bold">You’re in. Here’s your API key</h1>
            <p className="mt-1 text-muted">Copy it now and keep it somewhere safe: we only show it once.</p>
          </div>
          <code className="block rounded-xl bg-subtle p-3 text-sm break-all">{firstKey.key}</code>
          <div className="flex flex-col gap-2 sm:flex-row">
            <CopyButton text={firstKey.key} label="Copy key" variant="primary" />
            <Button variant="secondary" onClick={finish}>
              I’ve saved it, continue
            </Button>
          </div>
        </>
      ) : !sent ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <div>
            <h1 className="text-2xl font-bold">Sign in or sign up</h1>
            <p className="mt-1 text-muted">No password. We email you a 6-digit code.</p>
          </div>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Email</span>
            <input
              className={inputClass}
              type="email"
              autoComplete="email"
              required
              autoFocus
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {requestCode.isError && <ErrorNote message={errorMessage(requestCode.error)} />}
          <Button type="submit" size="lg" className="w-full" busy={requestCode.isPending}>
            Email me a code
          </Button>
        </form>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            check(code)
          }}
        >
          <div>
            <h1 className="text-2xl font-bold">Check your email</h1>
            <p className="mt-1 text-muted">
              {sent.delivery === 'server-log' ? (
                'This server has no email service: the code is in the API’s log.'
              ) : (
                <>
                  We sent a code to <b className="break-all text-ink">{email}</b>. It works for 10 minutes.
                </>
              )}
            </p>
          </div>
          <CodeInput value={code} onChange={setCode} onComplete={(c) => !verify.isPending && check(c)} invalid={verify.isError} />
          {verify.isError && <ErrorNote message={errorMessage(verify.error)} />}
          {requestCode.isError && <ErrorNote message={errorMessage(requestCode.error)} />}
          <Button type="submit" size="lg" className="w-full" busy={verify.isPending} disabled={code.length !== 6}>
            Sign in
          </Button>
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="ghost" size="sm" disabled={cooldown > 0 || requestCode.isPending} onClick={send}>
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSent(undefined)}>
              Use another email
            </Button>
          </div>
        </form>
      )}
    </Card>
  )
}
