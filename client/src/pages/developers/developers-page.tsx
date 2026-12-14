import { Add01Icon, Delete02Icon, Key01Icon, RefreshIcon } from '@hugeicons/core-free-icons'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { CodeTabs } from '@/components/code-tabs'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { PageTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { inputClass } from '@/components/ui/field'
import { Icon } from '@/components/ui/icon'
import { Empty, ErrorNote, Skeleton } from '@/components/ui/states'
import { errorMessage } from '@/lib/api'
import { env } from '@/lib/env'
import { day } from '@/lib/format'
import { type ApiKey, type NewApiKey, useApiKeys, useCreateKey, useRegenerateKey, useRevokeKey } from '@/lib/gateway'
import { useTitle } from '@/lib/use-title'

type Asking = { kind: 'create' } | { kind: 'regenerate' | 'revoke'; key: ApiKey }

export default function DevelopersPage() {
  useTitle('API & Developers')
  const keys = useApiKeys()
  const [asking, setAsking] = useState<Asking>()
  const [fresh, setFresh] = useState<NewApiKey>()
  const full = !!keys.data && keys.data.keys.length >= keys.data.max

  return (
    <>
      <PageTitle
        title="API & Developers"
        action={
          <Button onClick={() => setAsking({ kind: 'create' })} disabled={!keys.data || full}>
            <Icon icon={Add01Icon} />
            New key
          </Button>
        }
      >
        Your apps send one of these keys with every request. Never put a key in code that runs in someone else’s browser.
      </PageTitle>

      {keys.isPending && <Skeleton className="h-32" />}
      {keys.isError && <ErrorNote message={errorMessage(keys.error)} onRetry={() => void keys.refetch()} />}
      {keys.data && keys.data.keys.length === 0 && <Empty title="No keys yet">Create one to start calling the API.</Empty>}
      {keys.data && keys.data.keys.length > 0 && (
          <ul className="space-y-2">
            {keys.data.keys.map((k) => (
              <li key={k.id} className="flex flex-col gap-3 rounded-2xl bg-surface p-4 sm:flex-row sm:items-center">
                <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text sm:flex">
                  <Icon icon={Key01Icon} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{k.name}</p>
                  <p className="text-sm text-muted">
                    <code>{k.prefix}…</code> · created {day(k.created_at)} · last used {day(k.last_used_at)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setAsking({ kind: 'regenerate', key: k })}>
                    <Icon icon={RefreshIcon} size={16} />
                    Regenerate
                  </Button>
                  <Button variant="ghost" size="sm" className="!text-red-600 dark:!text-red-400" onClick={() => setAsking({ kind: 'revoke', key: k })}>
                    <Icon icon={Delete02Icon} size={16} />
                    Revoke
                  </Button>
                </div>
              </li>
            ))}
          </ul>
      )}
      {keys.data && (
        <p className="mt-2 text-sm text-muted">
          {keys.data.keys.length} of {keys.data.max} keys. Usage and limits are per account, not per key.
        </p>
      )}

      <section className="mt-10 grid gap-4 lg:grid-cols-[1fr_2fr]">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">Quick start</h2>
          <p className="mt-1 text-sm text-muted">Base URL</p>
          <div className="mt-1 flex items-center gap-2">
            <code className="min-w-0 truncate rounded-lg bg-surface px-3 py-2 text-sm">{env.API_URL}</code>
            <CopyButton text={env.API_URL} />
          </div>
          <p className="mt-3 text-sm text-muted">
            Send your key in the <code>X-API-Key</code> header. More in the{' '}
            <Link to="/docs" className="text-brand-text underline">
              docs
            </Link>
            .
          </p>
        </div>
        <div className="min-w-0">
          <CodeTabs request={{ method: 'GET', path: '/v1/profiles', query: { platform: 'youtube', user: 'nasa' } }} />
        </div>
      </section>

      {asking && <KeyDialog asking={asking} onClose={() => setAsking(undefined)} onNewKey={setFresh} />}
      {fresh && (
        <Dialog title={`Your key “${fresh.name}”`} onClose={() => setFresh(undefined)}>
          <p className="text-sm text-muted">Copy it now and keep it somewhere safe. We can’t show it again.</p>
          <code className="block rounded-xl bg-subtle p-3 text-sm break-all">{fresh.key}</code>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setFresh(undefined)}>
              Done
            </Button>
            <CopyButton text={fresh.key} label="Copy key" variant="primary" />
          </div>
        </Dialog>
      )}
    </>
  )
}

function KeyDialog({ asking, onClose, onNewKey }: { asking: Asking; onClose: () => void; onNewKey: (k: NewApiKey) => void }) {
  const [name, setName] = useState('')
  const create = useCreateKey()
  const regenerate = useRegenerateKey()
  const revoke = useRevokeKey()
  const failed = create.error ?? regenerate.error ?? revoke.error

  const done = (key: NewApiKey) => {
    onClose()
    onNewKey(key)
  }

  if (asking.kind === 'create') {
    return (
      <Dialog title="New API key" onClose={onClose}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            create.mutate(name, { onSuccess: done })
          }}
        >
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">Name</span>
            <input className={inputClass} autoFocus required maxLength={40} placeholder="e.g. production" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {failed && <ErrorNote message={errorMessage(failed)} />}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={create.isPending}>
              Create key
            </Button>
          </div>
        </form>
      </Dialog>
    )
  }

  const { key, kind } = asking
  const confirm = () => {
    if (kind === 'regenerate') regenerate.mutate(key.id, { onSuccess: done })
    else
      revoke.mutate(key.id, {
        onSuccess: () => {
          toast.success('Key revoked')
          onClose()
        },
      })
  }
  return (
    <Dialog title={kind === 'revoke' ? `Revoke “${key.name}”?` : `Regenerate “${key.name}”?`} onClose={onClose}>
      <p className="text-sm text-muted">
        The current key (<code>{key.prefix}…</code>) stops working immediately, everywhere it’s used.
        {kind === 'regenerate' && ' You’ll get a new one with the same name.'}
      </p>
      {failed && <ErrorNote message={errorMessage(failed)} />}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" busy={regenerate.isPending || revoke.isPending} onClick={confirm}>
          {kind === 'revoke' ? 'Revoke key' : 'Regenerate'}
        </Button>
      </div>
    </Dialog>
  )
}
