import type { ReactNode } from 'react'
import { CopyButton } from '@/components/copy-button'

/** Code is dark in both themes. */
export function CodeBlock({ code, title }: { code: string; title?: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-[#171717] text-neutral-100">
      <div className="flex min-h-12 items-center justify-between gap-3 px-3">
        <div className="min-w-0 text-xs font-medium text-neutral-400">{title}</div>
        <CopyButton text={code} variant="ghost" className="!text-neutral-300 hover:!bg-white/10" />
      </div>
      <pre className="overflow-x-auto p-4 text-[13px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  )
}
