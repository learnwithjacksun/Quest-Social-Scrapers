'use client'

import { Cancel01Icon, ClipboardIcon, PencilEdit02Icon, Search01Icon } from '@hugeicons/core-free-icons'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { PlatformBadge } from '@/components/platform-badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { inputClass } from '@/components/ui/field'
import { Icon } from '@/components/ui/icon'
import {
  SEARCH_TYPES, searchTypeInfo, skippedFor, typeEnabled, unsupportedReason, type SearchType,
} from '@/lib/explore/catalog'
import { searchHref } from '@/lib/explore/params'
import { PLATFORM_IDS, PLATFORM_LABELS, type PlatformId } from '@/lib/explore/types'

/**
 * Search in three steps: where (one platform, several, or all), what kind of search (only the kinds those platforms
 * can do), then the search bar, which changes with that choice. Once a search has run, steps 1 and 2 shrink to
 * chips that can be reopened at any time: changing a choice runs the search again straight away.
 * The address bar holds the state (see lib/explore/params.ts); this component only builds addresses.
 */

type Props = { initial: { platforms: PlatformId[]; type: SearchType | null; q: string } }

const chip = 'inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors sm:min-h-9'
const on = 'bg-brand/15 font-semibold text-brand-text dark:bg-strong dark:text-white'
const off = 'bg-subtle text-ink hover:bg-strong'

const names = (list: readonly PlatformId[]) =>
  list.length === PLATFORM_IDS.length ? 'All platforms' : list.map((p) => PLATFORM_LABELS[p]).join(', ')

function StepHeading({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-subtle text-xs text-muted">{n}</span>
      {children}
    </h2>
  )
}

export function SearchWizard({ initial }: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [platforms, setPlatforms] = useState<PlatformId[]>(initial.platforms)
  const [type, setType] = useState<SearchType | null>(initial.type)
  const [q, setQ] = useState(initial.q)
  const [editing, setEditing] = useState<'platforms' | 'type' | null>(null)
  const field = useRef<HTMLInputElement>(null)

  // a search is in the address bar: steps 1 and 2 are done, so they shrink to chips
  const ran = initial.q !== '' && initial.type !== null && initial.platforms.length > 0
  const showPlatforms = !ran || editing === 'platforms'
  const showType = platforms.length > 0 && (!ran || editing === 'type')
  const showBar = platforms.length > 0 && type !== null
  const info = type ? searchTypeInfo(type) : null

  const go = (next: { platforms?: PlatformId[]; type?: SearchType | null; q?: string }) => {
    const state = { platforms: next.platforms ?? platforms, type: next.type === undefined ? type : next.type, q: (next.q ?? q).trim() }
    start(() => router.push(searchHref(state)))
  }

  const togglePlatform = (id: PlatformId | 'all') => {
    let next: PlatformId[]
    if (id === 'all') next = platforms.length === PLATFORM_IDS.length ? [] : [...PLATFORM_IDS]
    else next = platforms.includes(id) ? platforms.filter((p) => p !== id) : PLATFORM_IDS.filter((p) => p === id || platforms.includes(p))
    setPlatforms(next)
    // the kind of search may not exist for these platforms any more
    const stillOk = type !== null && typeEnabled(type, next)
    if (!stillOk) setType(null)
    if (ran && next.length > 0 && stillOk) go({ platforms: next })
  }

  const pickType = (next: SearchType) => {
    setType(next)
    setEditing(null)
    if (ran && q.trim()) go({ type: next })
    else setTimeout(() => field.current?.focus(), 0)
  }

  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (!text) return toast.info('Your clipboard is empty.')
      setQ(text)
      field.current?.focus()
    } catch {
      toast.error('Could not read the clipboard. Paste into the box instead.')
    }
  }

  const allSelected = platforms.length === PLATFORM_IDS.length
  const skipped = type ? skippedFor(type, platforms) : []

  return (
    <Card className="space-y-5 p-4 sm:p-5">
      {/* chips: what was chosen, each one reopens its step */}
      {ran && editing === null && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Your choices">
          <button type="button" onClick={() => setEditing('platforms')} className={`${chip} ${off}`} aria-label="Change platforms">
            <span className="flex -space-x-1">
              {platforms.slice(0, 4).map((p) => (
                <PlatformBadge key={p} platform={p} size="sm" />
              ))}
            </span>
            {names(platforms)}
            <Icon icon={PencilEdit02Icon} size={14} className="text-muted" />
          </button>
          <button type="button" onClick={() => setEditing('type')} className={`${chip} ${off}`} aria-label="Change the kind of search">
            {info?.label}
            <Icon icon={PencilEdit02Icon} size={14} className="text-muted" />
          </button>
        </div>
      )}

      {showPlatforms && (
        <section aria-label="Platforms">
          <StepHeading n={1}>Where do you want to search?</StepHeading>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={allSelected} onClick={() => togglePlatform('all')} className={`${chip} ${allSelected ? on : off}`}>
              All
            </button>
            {PLATFORM_IDS.map((id) => (
              <button key={id} type="button" aria-pressed={platforms.includes(id)} onClick={() => togglePlatform(id)} className={`${chip} ${platforms.includes(id) ? on : off}`}>
                <PlatformBadge platform={id} size="sm" />
                {PLATFORM_LABELS[id]}
              </button>
            ))}
          </div>
          {ran && editing === 'platforms' && (
            <button type="button" onClick={() => setEditing(null)} className="mt-3 text-sm font-medium text-brand-text hover:underline">
              Done
            </button>
          )}
        </section>
      )}

      {showType && (
        <section aria-label="Kind of search">
          <StepHeading n={2}>What are you looking for?</StepHeading>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {SEARCH_TYPES.map((t) => {
              const enabled = typeEnabled(t.id, platforms)
              const selected = type === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={!enabled}
                  aria-pressed={selected}
                  onClick={() => pickType(t.id)}
                  className={`flex min-h-11 flex-col items-start gap-0.5 rounded-md px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${selected ? on : off}`}
                >
                  <span className="text-sm font-semibold">{t.label}</span>
                  <span className={`text-xs ${selected ? 'opacity-80' : 'text-muted'}`}>{enabled ? t.blurb : unsupportedReason(t.id, platforms)}</span>
                </button>
              )
            })}
          </div>
          {skipped.length > 0 && type && (
            <p className="mt-2 text-xs text-muted">
              Skipping {names(skipped)}: {unsupportedReason(type, skipped).toLowerCase()}
            </p>
          )}
          {ran && editing === 'type' && (
            <button type="button" onClick={() => setEditing(null)} className="mt-3 text-sm font-medium text-brand-text hover:underline">
              Done
            </button>
          )}
        </section>
      )}

      {showBar && info && (
        <section aria-label="Search">
          <StepHeading n={3}>{type === 'link' ? 'Paste the link' : 'Search'}</StepHeading>
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault()
              if (q.trim()) go({})
            }}
          >
            <div className="relative flex-1">
              <input
                ref={field}
                name="q"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={info.placeholder}
                aria-label={info.label}
                inputMode={type === 'link' ? 'url' : 'search'}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={400}
                required
                className={`${inputClass} min-h-12! ${type === 'link' ? 'pr-24' : q ? 'pr-10' : ''}`}
              />
              <div className="absolute inset-y-0 right-1 flex items-center">
                {type === 'link' ? (
                  <button type="button" onClick={() => void paste()} className="flex min-h-9 items-center gap-1 rounded-md px-2 text-sm font-semibold text-muted hover:bg-strong hover:text-ink" aria-label="Paste link from clipboard">
                    <Icon icon={ClipboardIcon} size={16} />
                    Paste
                  </button>
                ) : (
                  q && (
                    <button type="button" onClick={() => { setQ(''); field.current?.focus() }} className="flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-strong hover:text-ink" aria-label="Clear">
                      <Icon icon={Cancel01Icon} size={16} />
                    </button>
                  )
                )}
              </div>
            </div>
            <Button type="submit" size="lg" busy={pending}>
              {!pending && <Icon icon={Search01Icon} />}
              {type === 'link' ? 'Open' : 'Search'}
            </Button>
          </form>
        </section>
      )}
    </Card>
  )
}
