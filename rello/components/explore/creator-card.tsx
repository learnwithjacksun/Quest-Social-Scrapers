import { ArrowUpRight01Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { RemoteImg } from '@/components/explore/remote-img'
import { Verified } from '@/components/explore/verified'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'
import { creatorHref } from '@/lib/explore/params'
import type { Creator } from '@/lib/explore/types'
import { compact, safeHref } from '@/lib/safe'

/** One person or channel: who they are, how big, and a way in. */
export function CreatorCard({ creator }: { creator: Creator }) {
  const original = safeHref(creator.url)
  const followers = compact(creator.followers)
  const name = creator.name ?? creator.username ?? 'Unknown'
  return (
    <article className="flex min-w-0 gap-3 rounded-lg bg-surface p-3">
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full bg-subtle">
        <RemoteImg src={creator.avatar} className="h-full w-full object-cover" />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex min-w-0 items-center gap-1 text-sm font-semibold">
          <span className="truncate">{name}</span>
          {creator.verified && <Verified />}
        </p>
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <PlatformBadge platform={creator.platform} size="sm" />
          <span className="truncate">{creator.username ? `@${creator.username}` : ''}</span>
          {followers && <span className="shrink-0">· {followers} followers</span>}
        </p>
        {creator.bio && <p className="line-clamp-2 text-xs break-words text-muted">{creator.bio}</p>}
        <div className="flex flex-wrap gap-1.5 pt-1">
          <Link href={creatorHref(creator)} className={buttonClass('secondary', 'sm')}>
            View profile
          </Link>
          {original && (
            <a href={original} target="_blank" rel="noopener noreferrer" className={buttonClass('ghost', 'sm')}>
              Open
              <Icon icon={ArrowUpRight01Icon} size={14} />
            </a>
          )}
        </div>
      </div>
    </article>
  )
}
