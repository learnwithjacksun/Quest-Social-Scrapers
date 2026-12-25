import { useEffect, useState } from 'react'
import { CodeBlock } from '@/components/code-block'
import { CopyButton } from '@/components/copy-button'
import { JsonTree } from '@/components/json-tree'
import { UnifiedView } from '@/components/unified-cards'
import type { ApiErrorBody, Exchange } from '@/lib/api'
import { type Action, type PlatformCatalog, type RunEnvelope, useUnified } from '@/lib/gateway'
import { snippet, type SnippetLang, type SnippetRequest } from '@/lib/snippets'
import { env } from '@/lib/env'

type Tab = 'response' | 'unified' | 'code'

/** The params for the next page: a cursor, or (search engines) the next page number. */
function nextPage(env: RunEnvelope, pageable: boolean): Record<string, string> | null {
  if (env.next_cursor) return { cursor: env.next_cursor }
  const data = env.data as { current_page?: unknown; next?: unknown } | null
  if (pageable && data && typeof data.current_page === 'number' && data.next) return { page: String(data.current_page + 1) }
  return null
}

export function ResultPanel({
  platform,
  action,
  values,
  ranWith,
  result,
  running,
  onNextPage,
}: {
  platform: PlatformCatalog
  action: Action
  /** Live form values (for the code snippets). */
  values: Record<string, string>
  /** Values of the last run (for the unified view), so typing doesn't refetch. */
  ranWith: Record<string, string> | undefined
  result: Exchange<RunEnvelope> | undefined
  running: boolean
  onNextPage: (params: Record<string, string>) => void
}) {
  const [tab, setTab] = useState<Tab>('response')
  const tabs: [Tab, string][] = [
    ['response', 'Response'],
    ...(action.unified ? ([['unified', 'Unified view']] as [Tab, string][]) : []),
    ['code', 'Code'],
  ]

  return (
    <div className="overflow-hidden rounded-2xl bg-surface">
      <div className="flex flex-wrap items-center gap-1 px-3 pt-3">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-9 rounded-lg px-3 text-sm ${tab === id ? 'bg-subtle font-semibold' : 'text-muted hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
        {result && <Meta result={result} />}
      </div>
      <div className="p-4">
        {tab === 'response' && <ResponseTab result={result} running={running} pageable={action.params.some((p) => p.name === 'page')} onNextPage={onNextPage} />}
        {tab === 'unified' && action.unified && (
          <UnifiedTab platform={platform.id} action={action} ranWith={ranWith} live={values} />
        )}
        {tab === 'code' && <CodeTab platform={platform.id} action={action} values={values} />}
      </div>
    </div>
  )
}

function Meta({ result }: { result: Exchange }) {
  const { headers: h } = result
  return (
    <div className="ml-auto flex flex-wrap items-center gap-2 py-1.5 text-xs text-muted">
      <span className={`rounded px-1.5 py-0.5 font-medium ${result.ok ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/15 text-red-700 dark:text-red-300'}`}>
        {result.status || 'network error'}
      </span>
      <span>{result.ms} ms</span>
      {h.cache && <span title="X-Cache">cache {h.cache}</span>}
      {h.rateRemaining && (
        <span title="X-RateLimit-Remaining">
          {h.rateRemaining}/{h.rateLimit} left
        </span>
      )}
      {h.requestId && (
        <span className="hidden sm:inline" title="X-Request-Id">
          id <code>{h.requestId.slice(0, 8)}</code>
        </span>
      )}
    </div>
  )
}

const HINTS: Record<string, string> = {
  platform_blocked: 'The platform is blocking requests right now. Try again in a few minutes.',
  upstream_timeout: 'This took too long. Big pages can be slow; try again.',
  scraper_unavailable: 'This platform is temporarily unavailable.',
  unauthorized: 'Your sign-in expired. Sign in again.',
  rate_limited: 'Too many requests in a short time. Wait a minute and try again.',
  not_found: 'The platform says this item does not exist (or is private).',
}

function ResponseTab({
  result,
  running,
  pageable,
  onNextPage,
}: {
  result: Exchange<RunEnvelope> | undefined
  running: boolean
  pageable: boolean
  onNextPage: (params: Record<string, string>) => void
}) {
  const [envelope, setEnvelope] = useState(false)
  if (running) return <p className="animate-pulse text-sm text-muted">Scraping… (some actions take several seconds)</p>
  if (!result) return <p className="text-sm text-muted">Run the action to see the answer here.</p>
  if (result.networkError) return <ErrorBox code="network" message={result.networkError} />
  if (!result.ok) {
    const e = (result.data as ApiErrorBody | null)?.error
    return <ErrorBox code={e?.code ?? `HTTP ${result.status}`} message={e?.message ?? 'Request failed'} details={e?.details} />
  }

  const env = result.data as RunEnvelope
  const next = nextPage(env, pageable)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-muted">
          <input type="checkbox" checked={envelope} onChange={(e) => setEnvelope(e.target.checked)} />
          show the whole envelope
        </label>
        <span className="ml-auto flex gap-2">
          <CopyButton text={JSON.stringify(envelope ? env : env.data, null, 2)} label="Copy JSON" />
          {next && (
            <button
              type="button"
              onClick={() => onNextPage(next)}
              className="rounded bg-brand px-2.5 py-0.5 text-xs text-white hover:bg-brand-hover"
            >
              Next page →
            </button>
          )}
        </span>
      </div>
      <div className="max-h-[65vh] overflow-auto rounded-lg bg-subtle p-3">
        <JsonTree value={envelope ? env : env.data} />
      </div>
    </div>
  )
}

function ErrorBox({ code, message, details }: { code: string; message: string; details?: unknown }) {
  return (
    <div className="space-y-2 rounded-xl bg-red-500/10 p-4 text-sm">
      <p>
        <code className="rounded bg-red-500/15 px-1.5 py-0.5 text-red-700 dark:text-red-300">{code}</code>{' '}
        <span className="text-ink">{message}</span>
      </p>
      {HINTS[code] && <p className="text-muted">{HINTS[code]}</p>}
      {details !== undefined && (
        <div className="rounded-lg bg-canvas p-2">
          <JsonTree value={details} />
        </div>
      )}
    </div>
  )
}

function unifiedRequest(platform: string, action: Action, values: Record<string, string>) {
  const u = action.unified!
  return { route: u.route, params: { platform, [u.param]: values[u.from] ?? '' } }
}

function UnifiedTab({
  platform,
  action,
  ranWith,
  live,
}: {
  platform: string
  action: Action
  ranWith: Record<string, string> | undefined
  live: Record<string, string>
}) {
  const unified = useUnified()
  // the last run's values; before any run, the form as it was when the tab opened
  const [opened] = useState(live)
  const values = ranWith ?? opened
  const req = unifiedRequest(platform, action, values)
  const ready = !!req.params[action.unified!.param]
  const { mutate } = unified

  // load when the tab opens / the input changes
  const reqKey = JSON.stringify(req)
  useEffect(() => {
    if (ready) mutate(JSON.parse(reqKey))
  }, [reqKey, ready, mutate])

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        The same data in the shared shape every platform uses:{' '}
        <code className="text-ink">
          GET {req.route}?{new URLSearchParams(req.params).toString()}
        </code>
      </p>
      {!ready && <p className="text-sm text-muted">Fill in {action.unified!.from} first.</p>}
      {unified.isPending && <p className="animate-pulse text-sm text-muted">Loading…</p>}
      {unified.data && !unified.data.ok && (
        <ErrorBox
          code={(unified.data.data as ApiErrorBody | null)?.error?.code ?? 'error'}
          message={(unified.data.data as ApiErrorBody | null)?.error?.message ?? unified.data.networkError ?? 'Request failed'}
        />
      )}
      {unified.data?.ok && <UnifiedView data={unified.data.data} />}
    </div>
  )
}

function CodeTab({ platform, action, values }: { platform: string; action: Action; values: Record<string, string> }) {
  const baseUrl = env.API_URL
  const [lang, setLang] = useState<SnippetLang>('curl')
  const variants: [string, SnippetRequest][] = [
    ['Run by action (GET /v1/run)', { baseUrl, method: 'GET', path: '/v1/run', query: { platform, action: action.id, ...values } }],
    ['Run by action (POST /v1/run)', { baseUrl, method: 'POST', path: '/v1/run', body: { platform, action: action.id, params: values } }],
    ['Platform route', { baseUrl, method: 'GET', path: action.endpoint, query: values }],
  ]
  if (action.unified) {
    const u = unifiedRequest(platform, action, values)
    variants.push(['Unified route', { baseUrl, method: 'GET', path: u.route, query: u.params }])
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1">
        {(['curl', 'javascript', 'python'] as SnippetLang[]).map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setLang(l)}
            className={`rounded-md px-2.5 py-1 text-xs ${lang === l ? 'bg-brand text-white' : 'bg-subtle text-ink hover:bg-subtle'}`}
          >
            {l}
          </button>
        ))}
        <span className="self-center text-xs text-muted sm:ml-auto">Replace $API_KEY with your key.</span>
      </div>
      {variants.map(([title, req]) => (
        <CodeBlock key={title} title={title} code={snippet(lang, req)} />
      ))}
    </div>
  )
}
