import { Bookmark02Icon, Clock01Icon, Download02Icon, Search01Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { POST_GRID } from '@/components/explore/grid'
import { PostCard } from '@/components/explore/post-card'
import { RemoteImg } from '@/components/explore/remote-img'
import { EmptyState, Panel } from '@/components/overview/panel'
import { PlatformBadge } from '@/components/platform-badge'
import { buttonClass } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'
import { searchTypeInfo, isSearchType } from '@/lib/explore/catalog'
import { downloadHref, searchHref } from '@/lib/explore/params'
import { isPlatformId, PLATFORM_LABELS, type Post } from '@/lib/explore/types'
import { listDownloads, listSaved, listSearches, type SavedItem } from '@/lib/library'
import { getPublishTargets } from '@/lib/publish/targets'

const POST_TYPES = ['video', 'image', 'carousel', 'text'] as const

/** A saved bookmark as a Post, so the same card shows it. Only what was saved is known: no numbers. */
function savedToPost(item: SavedItem): Post | null {
  if (!isPlatformId(item.platform)) return null
  const s = item.snapshot
  return {
    platform: item.platform,
    id: null,
    url: item.url,
    type: (POST_TYPES as readonly string[]).includes(s.type) ? (s.type as Post['type']) : 'video',
    is_short_form: false,
    title: s.title,
    text: s.text,
    language: null,
    created_at: null,
    created_text: null,
    author: s.username || s.author ? { id: null, username: s.username, name: s.author, avatar: s.avatar, verified: null, url: null } : null,
    stats: { views: null, likes: null, comments: null, shares: null, reposts: null, quotes: null, saves: null },
    thumbnail: s.thumbnail,
    duration_seconds: null,
    media: [],
    hashtags: [],
    mentions: [],
    is_reply: null,
  }
}

export async function SavedTab({ email }: { email: string }) {
  const [items, targets] = await Promise.all([listSaved(email), getPublishTargets(email).catch(() => ({ canPost: false }))])
  const posts = items.flatMap((i) => {
    const post = savedToPost(i)
    return post ? [post] : []
  })
  if (!posts.length) {
    return (
      <EmptyState icon={Bookmark02Icon} title="Nothing saved yet" body="Tap the bookmark on any post in Search or Discover and it will wait for you here.">
        <Link href="/dashboard/search" className={buttonClass('primary', 'md', 'mt-2')}>
          <Icon icon={Search01Icon} />
          Search
        </Link>
      </EmptyState>
    )
  }
  return (
    <div className={POST_GRID}>
      {posts.map((post) => (
        <PostCard key={post.url} post={post} canPost={targets.canPost} saved />
      ))}
    </div>
  )
}

const when = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })

function DownloadList({ downloads }: { downloads: Awaited<ReturnType<typeof listDownloads>> }) {
  return downloads.length === 0 ? (
    <p className="text-sm text-muted">No downloads yet.</p>
  ) : (
    <ul className="space-y-1">
      {downloads.map((d) => (
        <li key={d.url}>
          <Link href={downloadHref(d.url)} className="flex min-h-11 items-center gap-3 rounded-md px-2 hover:bg-subtle sm:min-h-10">
            <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded bg-subtle">
              <RemoteImg src={d.thumbnail} className="h-full w-full object-cover" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{d.title ?? d.url}</span>
              <span className="block truncate text-xs text-muted">{isPlatformId(d.platform) ? PLATFORM_LABELS[d.platform] : d.platform} · {when.format(d.at)}</span>
            </span>
            <Icon icon={Download02Icon} size={16} className="shrink-0 text-muted" />
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** The Downloads page's own list: links looked up before. Nothing is shown until there is something. */
export async function RecentDownloads({ email }: { email: string }) {
  const downloads = await listDownloads(email).catch(() => [])
  if (!downloads.length) return null
  return (
    <Panel title="Recent downloads" subtitle="Links you looked up. Kept for 90 days.">
      <DownloadList downloads={downloads} />
    </Panel>
  )
}

export async function RecentTab({ email }: { email: string }) {
  const [searches, downloads] = await Promise.all([listSearches(email), listDownloads(email)])
  if (!searches.length && !downloads.length) {
    return <EmptyState icon={Clock01Icon} title="Nothing recent" body="Your latest searches and download links will show up here, so you can pick up where you left off." />
  }
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel title="Recent searches" subtitle="Kept for 90 days. Clear them in Settings.">
        {searches.length === 0 ? (
          <p className="text-sm text-muted">No searches yet.</p>
        ) : (
          <ul className="space-y-1">
            {searches.map((s) => {
              const platforms = s.platforms.filter(isPlatformId)
              const type = isSearchType(s.type) ? s.type : null
              return (
                <li key={`${s.type}|${s.platforms.join()}|${s.q}`}>
                  <Link href={searchHref({ platforms, type, q: s.q })} className="flex min-h-11 items-center gap-3 rounded-md px-2 hover:bg-subtle sm:min-h-10">
                    <span className="flex -space-x-1">
                      {platforms.slice(0, 3).map((p) => (
                        <PlatformBadge key={p} platform={p} size="sm" />
                      ))}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.q}</span>
                    <span className="shrink-0 text-xs text-muted">{type ? searchTypeInfo(type).label : ''}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
      <Panel title="Recent downloads" subtitle="Links you looked up.">
        <DownloadList downloads={downloads} />
      </Panel>
    </div>
  )
}
