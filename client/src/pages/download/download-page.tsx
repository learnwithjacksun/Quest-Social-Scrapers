import { Cancel01Icon, ClipboardIcon, Download04Icon, Link01Icon } from '@hugeicons/core-free-icons'
import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PlatformBadge } from '@/components/platform-badge'
import { Button } from '@/components/ui/button'
import { buttonClass, type ButtonVariant } from '@/components/ui/button-styles'
import { Card, PageTitle } from '@/components/ui/card'
import { inputClass } from '@/components/ui/field'
import { Icon } from '@/components/ui/icon'
import { Empty, ErrorNote, Skeleton } from '@/components/ui/states'
import { errorMessage } from '@/lib/api'
import { env } from '@/lib/env'
import { bytes } from '@/lib/format'
import { type MediaList, useMedia } from '@/lib/gateway'
import { useTitle } from '@/lib/use-title'
import { Select } from '@/components/ui/select'

const fieldButton =
  'flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-muted hover:bg-strong hover:text-ink'

export default function DownloadPage() {
  useTitle('Downloads')
  const [params, setParams] = useSearchParams()
  const url = params.get('url')
  const [text, setText] = useState(url ?? '')
  const media = useMedia(url)
  const field = useRef<HTMLInputElement>(null)

  const clear = () => {
    setText('')
    setParams({})
    field.current?.focus()
  }

  const paste = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim()
      if (!clip) return toast.info('Your clipboard is empty.')
      setText(clip)
      field.current?.focus()
    } catch {
      // blocked by the browser or the person: pasting by hand still works
      toast.error('Could not read the clipboard. Paste the link into the box instead.')
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Download media">Paste a link to a video or post from TikTok, YouTube, X, Instagram or Threads.</PageTitle>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault()
          const value = text.trim()
          if (value === url) void media.refetch()
          else setParams(value ? { url: value } : {})
        }}
      >
        <div className="relative flex-1">
          <input
            ref={field}
            className={`${inputClass} !min-h-12 ${text ? 'pr-36' : 'pr-24'}`}
            aria-label="Post link"
            placeholder="https://www.youtube.com/watch?v=…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            inputMode="url"
            autoComplete="off"
            required
          />
          <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
            {text && (
              <button type="button" onClick={clear} className={fieldButton} aria-label="Clear link">
                <Icon icon={Cancel01Icon} size={16} />
                Clear
              </button>
            )}
            <button type="button" onClick={() => void paste()} className={fieldButton} aria-label="Paste link from clipboard">
              <Icon icon={ClipboardIcon} size={16} />
              Paste
            </button>
          </div>
        </div>
        <Button type="submit" size="lg" busy={media.isFetching}>
          {!media.isFetching && <Icon icon={Link01Icon} />}
          Find media
        </Button>
      </form>

      <div className="mt-6" aria-live="polite">
        {!url && <Empty title="Nothing yet">Your files will show up here.</Empty>}
        {url && media.isPending && <Skeleton className="h-64" />}
        {media.isError && <ErrorNote message={errorMessage(media.error)} onRetry={() => void media.refetch()} />}
        {media.data && <Results media={media.data} />}
      </div>
      <p className="mt-6 text-sm text-muted">Only download content you have the right to use. It belongs to its creators.</p>
    </div>
  )
}

/** Opens in a new tab: a file downloads and the tab closes; an error shows there, not over this page. */
function FileLink({ path, label, variant = 'primary' }: { path: string; label: string; variant?: ButtonVariant }) {
  return (
    <a className={buttonClass(variant, 'md')} href={env.API_URL + path} target="_blank" rel="noopener" download>
      <Icon icon={Download04Icon} />
      {label}
    </a>
  )
}

function Results({ media }: { media: MediaList }) {
  const { post, items, audio, zip_url } = media
  return (
    <div className="space-y-3">
      <Card className="flex items-center gap-4 p-4">
        {post.thumbnail ? (
          <img src={post.thumbnail} alt="" referrerPolicy="no-referrer" className="h-20 w-20 shrink-0 rounded-xl object-cover" />
        ) : (
          <PlatformBadge platform={media.platform} size="lg" />
        )}
        <div className="min-w-0">
          <p className="line-clamp-2 font-semibold">{post.title ?? `Post ${post.id}`}</p>
          <p className="truncate text-sm text-muted">{post.author ? `@${post.author}` : media.platform}</p>
        </div>
      </Card>

      {media.platform === 'youtube' && (
        <p className="rounded-xl bg-brand-soft p-3 text-sm text-brand-text">
          YouTube files are prepared on our server first. The download can take up to a minute to start.
        </p>
      )}

      {items.map((item) => (
        <Item key={item.index} item={item} count={items.length} />
      ))}

      {audio && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <p className="flex-1 font-semibold">Audio only</p>
          {audio.formats.map((f) => (
            <FileLink key={f.format} path={f.download_url} label={f.format.toUpperCase()} variant="secondary" />
          ))}
        </Card>
      )}
      {zip_url && <FileLink path={zip_url} label={`Download all ${items.length} (ZIP)`} />}
      <p className="text-sm text-muted">These links work until {new Date(media.links_expire_at).toLocaleTimeString()}.</p>
    </div>
  )
}

function Item({ item, count }: { item: MediaList['items'][number]; count: number }) {
  const [quality, setQuality] = useState(item.default_quality)
  const chosen = item.qualities.find((q) => q.id === quality) ?? item.qualities[0]
  const name = `${item.kind === 'image' ? 'Image' : 'Video'}${count > 1 ? ` ${item.index + 1}` : ''}`
  return (
    <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      {item.thumbnail && (
        <img src={item.thumbnail} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-28 w-full rounded-xl object-cover sm:h-16 sm:w-16" />
      )}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{name}</p>
        <p className="text-sm text-muted">{[chosen?.label, bytes(chosen?.size_bytes ?? null)].filter(Boolean).join(' · ')}</p>
      </div>
      {item.qualities.length > 1 && (
        <Select className="sm:w-40" aria-label={`Quality of ${name}`} value={quality} onChange={(e) => setQuality(e.target.value)}>
          {item.qualities.map((q) => (
            <option key={q.id} value={q.id}>
              {q.id}
            </option>
          ))}
        </Select>
      )}
      {chosen && <FileLink path={chosen.download_url} label="Download" />}
    </Card>
  )
}
