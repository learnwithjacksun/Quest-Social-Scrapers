import type { CSSProperties, ReactNode } from 'react'
import { BRAND_PATHS } from '@/lib/brand-logos'

type Brand = { tile: string; style?: CSSProperties; logo: ReactNode }

const mono = (d: string, fill = '#fff') => <path d={d} fill={fill} />

const BRANDS: Record<string, Brand> = {
  tiktok: {
    tile: 'bg-black',
    logo: (
      <>
        <path d={BRAND_PATHS.tiktok} fill="#25F4EE" transform="translate(-0.6 -0.6)" />
        <path d={BRAND_PATHS.tiktok} fill="#FE2C55" transform="translate(0.6 0.6)" />
        {mono(BRAND_PATHS.tiktok)}
      </>
    ),
  },
  youtube: { tile: 'bg-white ring-1 ring-inset ring-zinc-200', logo: mono(BRAND_PATHS.youtube, '#FF0000') },
  twitter: { tile: 'bg-black', logo: mono(BRAND_PATHS.x) },
  instagram: {
    tile: '',
    style: {
      background:
        'radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285aeb 90%)',
    },
    logo: mono(BRAND_PATHS.instagram),
  },
  threads: { tile: 'bg-black', logo: mono(BRAND_PATHS.threads) },
  duckduckgo: { tile: 'bg-[#DE5833]', logo: mono(BRAND_PATHS.duckduckgo) },
  // Simple Icons only has Yandex's wide wordmark; its app icon is a white Я on red
  yandex: {
    tile: 'bg-[#FC3F1D]',
    logo: (
      <text x="12" y="19.5" textAnchor="middle" fontSize="21" fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill="#fff">
        Я
      </text>
    ),
  },
}
BRANDS.x = BRANDS.twitter
BRANDS.ddg = BRANDS.duckduckgo

export function PlatformBadge({ platform, size = 'md' }: { platform: string; size?: 'sm' | 'md' | 'lg' }) {
  const brand = BRANDS[platform]
  const box = { sm: 'h-5 w-5 rounded-md text-[11px]', md: 'h-8 w-8 rounded-lg text-sm', lg: 'h-11 w-11 rounded-xl text-lg' }[size]
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${box} ${brand?.tile ?? 'bg-zinc-500 font-bold text-white'}`}
      style={brand?.style}
      aria-hidden
    >
      {brand ? (
        <svg viewBox="-1 -1 26 26" className="h-[62%] w-[62%]">
          {brand.logo}
        </svg>
      ) : (
        '?'
      )}
    </span>
  )
}
