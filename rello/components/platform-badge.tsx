import {
  BlueskyIcon, Facebook02Icon, Linkedin02Icon, PinterestIcon, RedditIcon, SnapchatIcon, TelegramIcon,
} from '@hugeicons/core-free-icons'
import type { IconSvgElement } from '@hugeicons/react'
import type { CSSProperties, ReactNode } from 'react'
import { Icon } from '@/components/ui/icon'
import { BRAND_PATHS } from '@/lib/brand-logos'

type Brand = { tile: string; style?: CSSProperties; logo: ReactNode }

const mono = (d: string, fill = '#fff') => <path d={d} fill={fill} />

// Each platform's logo on its own colour. The tiles keep their colours in light and dark.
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
}
BRANDS.x = BRANDS.twitter

// The platforms Rello only publishes to (Accounts, Compose): a line icon on the platform's own colour.
const ICON_BRANDS: Record<string, { tile: string; icon: IconSvgElement }> = {
  facebook: { tile: 'bg-[#1877F2] text-white', icon: Facebook02Icon },
  linkedin: { tile: 'bg-[#0A66C2] text-white', icon: Linkedin02Icon },
  pinterest: { tile: 'bg-[#E60023] text-white', icon: PinterestIcon },
  bluesky: { tile: 'bg-[#0085FF] text-white', icon: BlueskyIcon },
  reddit: { tile: 'bg-[#FF4500] text-white', icon: RedditIcon },
  telegram: { tile: 'bg-[#26A5E4] text-white', icon: TelegramIcon },
  snapchat: { tile: 'bg-[#FFFC00] text-black', icon: SnapchatIcon },
}
const ICON_PX = { sm: 12, md: 20, lg: 27 } as const

export function PlatformBadge({ platform, size = 'md' }: { platform: string; size?: 'sm' | 'md' | 'lg' }) {
  const brand = BRANDS[platform]
  const iconBrand = brand ? undefined : ICON_BRANDS[platform]
  // one step less round than ../client (rounded-md / -lg / -xl there)
  const box = { sm: 'h-5 w-5 rounded-sm text-[11px]', md: 'h-8 w-8 rounded-md text-sm', lg: 'h-11 w-11 rounded-lg text-lg' }[size]
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${box} ${brand?.tile ?? iconBrand?.tile ?? 'bg-zinc-500 font-bold text-white'}`}
      style={brand?.style}
      aria-hidden
    >
      {iconBrand ? (
        <Icon icon={iconBrand.icon} size={ICON_PX[size]} />
      ) : brand ? (
        <svg viewBox="-1 -1 26 26" className="h-[62%] w-[62%]">
          {brand.logo}
        </svg>
      ) : (
        (platform.charAt(0).toUpperCase() || '?')
      )}
    </span>
  )
}
