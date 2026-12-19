'use client'

import { Download04Icon, PencilEdit02Icon } from '@hugeicons/core-free-icons'
import { useState } from 'react'
import { PublishPanel, type PublishAccount } from '@/components/downloads/publish-panel'
import { RemoteImg } from '@/components/explore/remote-img'
import { LocalTime } from '@/components/overview/local-time'
import { PlatformBadge } from '@/components/platform-badge'
import { Button } from '@/components/ui/button'
import { buttonClass, type ButtonVariant } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/select'
import { Icon } from '@/components/ui/icon'
import type { MediaItem, MediaList } from '@/lib/explore/types'
import { bytes, safeHref } from '@/lib/safe'

/** A download: opens in a new tab, so the file saves and any error shows there instead of over this page. */
function FileLink({ href, label, variant = 'primary' }: { href: string; label: string; variant?: ButtonVariant }) {
  const safe = safeHref(href)
  if (!safe) return null
  return (
    <a className={buttonClass(variant, 'md')} href={safe} target="_blank" rel="noopener noreferrer" download>
      <Icon icon={Download04Icon} />
      {label}
    </a>
  )
}

const kindName = (kind: MediaItem['kind']) => (kind === 'image' ? 'Image' : 'Video')

function Item({ item, count, media, accounts, source }: { item: MediaItem; count: number; media: MediaList; accounts: PublishAccount[]; source: string }) {
  const [quality, setQuality] = useState(item.default_quality)
  const [posting, setPosting] = useState(false)
  const chosen = item.qualities.find((q) => q.id === quality) ?? item.qualities[0]
  const name = `${kindName(item.kind)}${count > 1 ? ` ${item.index + 1}` : ''}`
  const canPostThis = accounts.length > 0 && item.kind !== 'audio'

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {item.thumbnail && <RemoteImg src={item.thumbnail} className="h-28 w-full rounded-md object-cover sm:h-16 sm:w-16" />}
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{name}</p>
          <p className="text-sm text-muted">{[chosen?.label, bytes(chosen?.size_bytes)].filter(Boolean).join(' · ')}</p>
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
        <div className="flex flex-wrap gap-2">
          <FileLink href={chosen?.download_url ?? item.download_url} label="Download" />
          {canPostThis && (
            <Button variant="secondary" onClick={() => setPosting((v) => !v)} aria-expanded={posting}>
              <Icon icon={PencilEdit02Icon} />
              Post
            </Button>
          )}
        </div>
      </div>
      {posting && canPostThis && (
        <PublishPanel
          url={media.post.url ?? source}
          item={item.index}
          quality={chosen?.id ?? item.default_quality}
          accounts={accounts}
          defaultCaption={media.post.title ?? ''}
          source={media.post.url ?? source}
        />
      )}
    </Card>
  )
}

/** The result of a lookup: every file of the post, its qualities, audio, a ZIP, and (when Zernio is set up) a way to post it. */
export function MediaResult({ media, accounts, source }: { media: MediaList; accounts: PublishAccount[]; source: string }) {
  const { post, items, audio, zip_url } = media
  const expires = media.links_expire_at ? new Date(media.links_expire_at) : null
  return (
    <div className="space-y-3">
      <Card className="flex items-center gap-4 p-4">
        {post.thumbnail ? (
          <RemoteImg src={post.thumbnail} className="h-20 w-20 shrink-0 rounded-md object-cover" />
        ) : (
          <PlatformBadge platform={media.platform} size="lg" />
        )}
        <div className="min-w-0">
          <p className="line-clamp-2 font-semibold break-words">{post.title ?? `Post ${post.id}`}</p>
          <p className="truncate text-sm text-muted">{post.author ? `@${post.author}` : media.platform}</p>
        </div>
      </Card>

      {media.platform === 'youtube' && (
        <p className="rounded-md bg-brand-soft p-3 text-sm text-brand-text">YouTube files are prepared first, so a download can take up to a minute to start.</p>
      )}

      {items.map((item) => (
        <Item key={item.index} item={item} count={items.length} media={media} accounts={accounts} source={source} />
      ))}

      {audio && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <p className="flex-1 font-semibold">Audio only</p>
          {audio.formats.map((f) => (
            <FileLink key={f.format} href={f.download_url} label={f.format.toUpperCase()} variant="secondary" />
          ))}
        </Card>
      )}
      {zip_url && <FileLink href={zip_url} label={`Download all ${items.length} (ZIP)`} />}
      {expires && !Number.isNaN(expires.getTime()) && media.links_expire_at && (
        <p className="text-sm text-muted">
          These links work until <LocalTime iso={expires.toISOString()} />.
        </p>
      )}
    </div>
  )
}
