import { SparklesIcon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { buttonClass } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'
import { ZernioMark } from '@/components/zernio-mark'

/** Says why the numbers below are empty, and how to see them. Searching and downloading don't need Zernio. */
export function LinkBanner({ expired }: { expired: boolean }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-brand-soft p-4 sm:flex-row sm:items-center">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface text-brand-text">
        <Icon icon={SparklesIcon} size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{expired ? 'Your Zernio link needs renewing' : 'Link Zernio to see your numbers'}</p>
        <p className="text-sm text-muted">
          {expired
            ? 'Your accounts, followers and posts will show here again once you link it.'
            : 'Your accounts, followers and posts show here once your Zernio account is linked. Search and downloads work without it.'}
        </p>
      </div>
      <Link href="/connect" className={buttonClass('zernio', 'md', 'w-full sm:w-auto')}>
        <ZernioMark />
        {expired ? 'Link again' : 'Link Zernio'}
      </Link>
    </div>
  )
}
