import { safeImg } from '@/lib/safe'

/**
 * A picture from a platform's servers (thumbnails, avatars). The address is checked first (http/https only), no
 * referrer is sent, and it loads lazily. A plain <img> on purpose: these hosts change all the time, and next/image
 * would need each one allow-listed and would proxy every picture through Rello.
 */
export function RemoteImg({ src, className = '', alt = '' }: { src: string | null | undefined; className?: string; alt?: string }) {
  const href = safeImg(src)
  if (!href) return null
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={href} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" className={className} />
}
