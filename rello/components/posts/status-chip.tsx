import type { PostStatus } from '@/lib/posts/data'

const LOOK: Record<PostStatus, { text: string; style: string }> = {
  draft: { text: 'Draft', style: 'bg-subtle text-muted' },
  pending_approval: { text: 'Waiting for approval', style: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  scheduled: { text: 'Scheduled', style: 'bg-brand-soft text-brand-text' },
  publishing: { text: 'Publishing', style: 'bg-brand-soft text-brand-text' },
  published: { text: 'Published', style: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  partial: { text: 'Partly published', style: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  failed: { text: 'Failed', style: 'bg-red-500/10 text-red-700 dark:text-red-300' },
  cancelled: { text: 'Cancelled', style: 'bg-subtle text-muted' },
}

export const statusText = (status: PostStatus) => LOOK[status].text

export function StatusChip({ status }: { status: PostStatus }) {
  const look = LOOK[status]
  return <span className={`inline-flex shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${look.style}`}>{look.text}</span>
}
