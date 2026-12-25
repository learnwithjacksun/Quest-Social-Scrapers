import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { type FormValues, ParamForm } from '@/components/param-form'
import { PlatformBadge } from '@/components/platform-badge'
import { type Action, type PlatformCatalog, useRunAction } from '@/lib/gateway'
import { ResultPanel } from '@/pages/playground/result-panel'

/** Initial form values: the URL's query (shared links) wins, else the action's examples. */
function initialValues(action: Action, search: URLSearchParams): FormValues {
  const fromUrl = action.params.filter((p) => search.has(p.name))
  if (fromUrl.length) return Object.fromEntries(fromUrl.map((p) => [p.name, search.get(p.name) ?? '']))
  return Object.fromEntries(action.params.filter((p) => p.example !== undefined).map((p) => [p.name, p.example!]))
}

const filled = (v: FormValues) => Object.fromEntries(Object.entries(v).filter(([, x]) => x.trim() !== ''))

export function ActionPanel({ platform, action }: { platform: PlatformCatalog; action: Action }) {
  const [search, setSearch] = useSearchParams()
  const [values, setValues] = useState<FormValues>(() => initialValues(action, search))
  const [fresh, setFresh] = useState(false)
  const [ranWith, setRanWith] = useState<FormValues>()
  const run = useRunAction()

  const submit = (override?: FormValues) => {
    const params = filled(override ?? values)
    setRanWith(params)
    setSearch(params, { replace: true }) // the URL now reproduces this request
    run.mutate({ platform: platform.id, action: action.id, params, fresh })
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl bg-surface p-5">
        <div className="flex items-start gap-3">
          <PlatformBadge platform={platform.id} size="lg" />
          <div className="min-w-0">
            <h1 className="text-xl font-semibold">{action.title}</h1>
            <p className="text-sm text-muted">{action.description}</p>
            <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
              <span>
                action <code className="text-ink">{action.id}</code>
              </span>
              <span>
                endpoint <code className="text-ink">GET {action.endpoint}</code>
              </span>
              {action.paginated && <span>pages with cursor</span>}
              {!action.paginated && action.params.some((p) => p.name === 'page') && <span>pages with page</span>}
              {action.unified && (
                <span>
                  unified: <code className="text-ink">{action.unified.route}</code>
                </span>
              )}
            </p>
          </div>
        </div>
        <ParamForm params={action.params} values={values} onChange={setValues} onSubmit={() => submit()} busy={run.isPending} />
        <label className="flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={fresh} onChange={(e) => setFresh(e.target.checked)} />
          Skip the cache (Cache-Control: no-cache)
        </label>
      </div>

      <ResultPanel
        platform={platform}
        action={action}
        values={filled(values)}
        ranWith={ranWith}
        result={run.data}
        running={run.isPending}
        onNextPage={(page) => {
          const next = { ...values, ...page }
          setValues(next)
          submit(next)
        }}
      />
    </div>
  )
}
