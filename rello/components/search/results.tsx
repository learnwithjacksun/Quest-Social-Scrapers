import { Search01Icon } from '@hugeicons/core-free-icons'
import { redirect } from 'next/navigation'
import { CreatorCard } from '@/components/explore/creator-card'
import { CREATOR_GRID, POST_GRID } from '@/components/explore/grid'
import { MorePeople, MorePosts } from '@/components/explore/load-more'
import { PostCard } from '@/components/explore/post-card'
import { PlatformBadge } from '@/components/platform-badge'
import { EmptyState } from '@/components/overview/panel'
import { ErrorNote } from '@/components/ui/error-note'
import { UserError } from '@/lib/errors'
import { failureMessage } from '@/lib/explore/gateway'
import { type SearchType, unsupportedReason } from '@/lib/explore/catalog'
import { PLATFORM_LABELS, type Creator, type PlatformId, type Post, type SectionedPage } from '@/lib/explore/types'
import { recordSearch, savedUrls } from '@/lib/library'
import { runSearch } from '@/lib/explore/search'
import { getPublishTargets } from '@/lib/publish/targets'

/** The answer to a search: one section per platform, so a platform that failed says so and the others still show. */
export async function SearchResults({
  email, platforms, type, q,
}: {
  email: string
  platforms: PlatformId[]
  type: SearchType
  q: string
}) {
  let outcome
  let canPost = false
  try {
    // "Post" buttons only show when Zernio is linked with accounts; that lookup is cached and runs alongside the search
    const [found, targets] = await Promise.all([runSearch(email, { platforms, type, q }), getPublishTargets(email).catch(() => ({ canPost: false }))])
    outcome = found
    canPost = targets.canPost
  } catch (error) {
    return <ErrorNote message={error instanceof UserError ? error.message : failureMessage(error)} />
  }
  // redirect() throws to navigate, so it stays outside the try
  if (outcome.kind === 'redirect') redirect(outcome.href)

  // remembered for the Recent list; a failure here must never break the results
  await recordSearch(email, { platforms, type, q }).catch(() => undefined)

  const { sections, skipped } = outcome
  const urls = outcome.kind === 'posts' ? sections.flatMap((s) => (s.section.ok ? s.section.items.flatMap((p) => (p.url ? [p.url] : [])) : [])) : []
  const saved = urls.length ? await savedUrls(email, urls).catch(() => new Set<string>()) : new Set<string>()

  return (
    <div className="space-y-8">
      {skipped.length > 0 && (
        <p className="text-sm text-muted">
          {skipped.map((p) => PLATFORM_LABELS[p]).join(', ')} {skipped.length === 1 ? 'was' : 'were'} skipped: {unsupportedReason(type, skipped).toLowerCase()}
        </p>
      )}
      {outcome.kind === 'posts'
        ? outcome.sections.map((s) => <PostSection key={s.platform} s={s} type={type as 'keyword' | 'hashtag'} q={q} canPost={canPost} saved={saved} />)
        : outcome.sections.map((s) => <PeopleSection key={s.platform} s={s} type={type} q={q} />)}
    </div>
  )
}

function Heading({ platform, count }: { platform: PlatformId; count?: number }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
      <PlatformBadge platform={platform} size="sm" />
      {PLATFORM_LABELS[platform]}
      {count !== undefined && <span className="text-sm font-normal text-muted">{count} result{count === 1 ? '' : 's'}</span>}
    </h2>
  )
}

function Nothing({ platform, q }: { platform: PlatformId; q: string }) {
  return <EmptyState icon={Search01Icon} title={`Nothing found on ${PLATFORM_LABELS[platform]}`} body={`No results for “${q}”. Try another word, or another kind of search.`} />
}

function PostSection({ s, type, q, canPost, saved }: { s: SectionedPage<Post>; type: 'keyword' | 'hashtag'; q: string; canPost: boolean; saved: Set<string> }) {
  const { platform, section } = s
  return (
    <section aria-label={PLATFORM_LABELS[platform]}>
      <Heading platform={platform} count={section.ok ? section.items.length : undefined} />
      {!section.ok ? (
        <ErrorNote message={section.error} />
      ) : section.items.length === 0 ? (
        <Nothing platform={platform} q={q} />
      ) : (
        <>
          <div className={POST_GRID}>
            {section.items.map((post, i) => (
              <PostCard key={`${post.url ?? post.id ?? i}-${i}`} post={post} canPost={canPost} saved={!!post.url && saved.has(post.url)} />
            ))}
          </div>
          {section.hasMore && section.cursor && <MorePosts source={{ kind: 'search', platform, type, q }} cursor={section.cursor} canPost={canPost} />}
        </>
      )}
    </section>
  )
}

function PeopleSection({ s, type, q }: { s: SectionedPage<Creator>; type: SearchType; q: string }) {
  const { platform, section } = s
  return (
    <section aria-label={PLATFORM_LABELS[platform]}>
      <Heading platform={platform} count={section.ok ? section.items.length : undefined} />
      {!section.ok ? (
        <ErrorNote message={section.error} />
      ) : section.items.length === 0 ? (
        <EmptyState icon={Search01Icon} title={`Nobody found on ${PLATFORM_LABELS[platform]}`} body={type === 'profile' ? `There is no account called “${q.replace(/^@/, '')}”. Check the spelling.` : `No one matches “${q}”.`} />
      ) : (
        <>
          <div className={CREATOR_GRID}>
            {section.items.map((creator, i) => (
              <CreatorCard key={`${creator.id ?? creator.username ?? i}-${i}`} creator={creator} />
            ))}
          </div>
          {type === 'people' && section.hasMore && section.cursor && <MorePeople platform={platform} type="people" q={q} cursor={section.cursor} />}
        </>
      )}
    </section>
  )
}

