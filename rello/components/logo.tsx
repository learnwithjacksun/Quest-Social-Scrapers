import Image from 'next/image'
import Link from 'next/link'

const sizes = {
  // the header
  md: { gap: 'gap-2', mark: 'h-6', word: 'text-lg' },
  // the top of the hero
  xl: { gap: 'gap-3', mark: 'h-12 sm:h-14', word: 'text-3xl sm:text-4xl' },
} as const

/** The mark and the wordmark, side by side. Not a link: use <Logo> for that. */
export function Brand({ size = 'md' }: { size?: keyof typeof sizes }) {
  const s = sizes[size]
  return (
    <span className={`flex items-center ${s.gap} font-extrabold tracking-tight whitespace-nowrap ${s.word}`}>
      <Image src="/logo.svg" alt="" width={63} height={40} className={`${s.mark} w-auto`} priority />
      <span>Rello</span>
    </span>
  )
}

/** The brand as a link (to the home page, unless told otherwise). */
export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} aria-label="Rello">
      <Brand />
    </Link>
  )
}
