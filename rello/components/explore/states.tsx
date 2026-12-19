import { CREATOR_GRID, POST_GRID } from '@/components/explore/grid'

const block = 'animate-pulse rounded-lg bg-surface'

/** What a grid of posts looks like while it loads. */
export function PostGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className={POST_GRID} aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`${block} h-72`} />
      ))}
    </div>
  )
}

export function CreatorGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className={CREATOR_GRID} aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`${block} h-28`} />
      ))}
    </div>
  )
}

/** The search wizard card while the page reads the address bar. */
export function WizardSkeleton() {
  return <div className={`${block} h-48`} aria-busy="true" aria-label="Loading" />
}
