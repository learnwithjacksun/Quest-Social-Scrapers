import { ArrowUpRight01Icon, Comment01Icon, EyeIcon, FavouriteIcon, PencilEdit02Icon, Share08Icon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { RemoteImg } from '@/components/explore/remote-img'
import { formatCompact } from '@/components/overview/format'
import { LocalTime } from '@/components/overview/local-time'
import { Panel } from '@/components/overview/panel'
import { PlatformBadge } from '@/components/platform-badge'
import { StatusChip } from '@/components/posts/status-chip'
import { buttonClass } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/card'
import { ConfirmButton } from '@/components/ui/confirm-button'
import { Icon } from '@/components/ui/icon'
import { deletePost, retryPost, unpublishPost } from '@/lib/posts/actions'
import type { PlatformMetrics, PostMetrics, PostRow } from '@/lib/posts/data'
import { platformLabel } from '@/lib/zernio/platforms'

// Zernio can take these down again; the other platforms don't allow it
const UNPUBLISH = ['threads', 'facebook', 'twitter', 'linkedin', 'youtube', 'pinterest', 'reddit', 'bluesky', 'googlebusiness', 'telegram']

export type PostNumbers = { total: PostMetrics; byPlatform: PlatformMetrics[]; message: string | null }
/** The post's numbers, or why there are none (they need Zernio's analytics add-on); null for a post that hasn't gone out. */
export type NumbersState = { data: PostNumbers } | { error: { kind: string; message: string } } | null

/** One post in full: what it says, where it went (with its errors and links), and how it did. */
export function PostView({ post, numbers }: { post: PostRow; numbers: NumbersState }) {
  return (
    <>
      <Card className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip status={post.status} />
          {post.when && (
            <span className="text-sm text-muted">
              <LocalTime iso={post.when} />
            </span>
          )}
        </div>
        <p className="text-sm break-words whitespace-pre-line">{post.text || 'No text'}</p>
        {post.media.length > 0 && (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {post.media.map((m, i) => (
              <li key={`${m.url}-${i}`} className="aspect-square overflow-hidden rounded-md bg-subtle">
                {m.type === 'image' ? <RemoteImg src={m.url} className="h-full w-full object-cover" /> : <video src={m.url} className="h-full w-full object-cover" muted preload="metadata" controls />}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {['draft', 'scheduled', 'failed'].includes(post.status) && (
            <Link href={`/dashboard/compose?edit=${encodeURIComponent(post.id)}`} className={buttonClass('primary', 'md')}>
              <Icon icon={PencilEdit02Icon} />
              Edit
            </Link>
          )}
          {(post.status === 'failed' || post.status === 'partial') && (
            <form action={retryPost}>
              <input type="hidden" name="post" value={post.id} />
              <input type="hidden" name="from" value="detail" />
              <button type="submit" className={buttonClass('secondary', 'md')}>Try again</button>
            </form>
          )}
          <ConfirmButton action={deletePost} fields={{ post: post.id, from: 'detail' }} label="Delete" question="Delete this post?" />
        </div>
      </Card>

      <Panel title="Where it goes" subtitle={`${post.targets.length} account${post.targets.length === 1 ? '' : 's'}`}>
        <ul className="divide-y divide-strong">
          {post.targets.map((t, i) => (
            <li key={`${t.platform}-${t.accountId ?? i}`} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
              <PlatformBadge platform={t.platform} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{t.accountName ?? platformLabel(t.platform)}</p>
                <p className="text-xs text-muted">
                  {t.status ?? 'pending'}
                  {t.publishedAt && (<> · <LocalTime iso={t.publishedAt} /></>)}
                </p>
                {t.error && <p className="mt-1 text-xs break-words text-red-700 dark:text-red-300">{t.error}</p>}
              </div>
              {t.url && (
                <a href={t.url} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm')}>
                  Open
                  <Icon icon={ArrowUpRight01Icon} size={14} />
                </a>
              )}
              {t.status === 'published' && UNPUBLISH.includes(t.platform) && (
                <ConfirmButton
                  action={unpublishPost}
                  fields={{ post: post.id, platform: t.platform, ...(t.accountId ? { account: t.accountId } : {}) }}
                  label="Take down"
                  question={`Take it down from ${platformLabel(t.platform)}?`}
                  confirmLabel="Take down"
                />
              )}
            </li>
          ))}
        </ul>
      </Panel>

      {numbers && (
        <Panel title="How it did" subtitle="From the platforms, through Zernio">
          {'error' in numbers ? <p className="text-sm text-muted">{numbers.error.kind === 'addon' ? 'Post numbers need Zernio’s analytics add-on.' : numbers.error.message}</p> : <Numbers data={numbers.data} />}
        </Panel>
      )}
    </>
  )
}

const LABELS: [keyof PostMetrics, string][] = [
  ['views', 'Views'], ['impressions', 'Impressions'], ['reach', 'Reach'], ['likes', 'Likes'], ['comments', 'Comments'], ['shares', 'Shares'], ['saves', 'Saves'], ['clicks', 'Clicks'],
]

function Grid({ metrics }: { metrics: PostMetrics }) {
  const shown = LABELS.filter(([k]) => metrics[k] !== null)
  if (shown.length === 0) return <p className="text-sm text-muted">No numbers yet.</p>
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {shown.map(([k, label]) => (
        <div key={k} className="rounded-md bg-subtle/60 p-3">
          <dt className="flex items-center gap-1.5 text-xs text-muted">
            <Icon icon={k === 'views' || k === 'impressions' || k === 'reach' ? EyeIcon : k === 'likes' ? FavouriteIcon : k === 'comments' ? Comment01Icon : Share08Icon} size={14} />
            {label}
          </dt>
          <dd className="mt-1 text-xl font-bold tabular-nums">{formatCompact(metrics[k] ?? 0)}</dd>
        </div>
      ))}
    </dl>
  )
}

function Numbers({ data }: { data: PostNumbers }) {
  return (
    <div className="space-y-4">
      <Grid metrics={data.total} />
      {data.message && <p className="text-xs text-muted">{data.message}</p>}
      {data.byPlatform.length > 1 &&
        data.byPlatform.map((p) => (
          <div key={p.platform} className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <PlatformBadge platform={p.platform} size="sm" />
              {platformLabel(p.platform)}
            </p>
            <Grid metrics={p.metrics} />
          </div>
        ))}
    </div>
  )
}
