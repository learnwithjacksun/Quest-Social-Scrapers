import { SparklesIcon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { buttonClass } from '@/components/ui/button-styles'
import { Icon } from '@/components/ui/icon'
import { ZernioMark } from '@/components/zernio-mark'

/** Says, plainly, that the numbers below are examples, and how to see your own. */
export function SampleBanner({ expired, notice }: { expired: boolean; notice?: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-brand-soft p-4 sm:flex-row sm:items-center">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface text-brand-text">
        <Icon icon={SparklesIcon} size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{expired ? 'Your Zernio link needs renewing' : 'You’re looking at sample data'}</p>
        <p className="text-sm text-muted">
          {expired
            ? `${notice ?? 'Link Zernio again'} The numbers below are examples until then.`
            : 'These numbers are examples, so you can see what Rello does. Link your Zernio account to replace them with your own.'}
        </p>
      </div>
      <Link href="/connect" className={buttonClass('zernio', 'md', 'w-full sm:w-auto')}>
        <ZernioMark />
        {expired ? 'Link again' : 'Link Zernio'}
      </Link>
    </div>
  )
}
