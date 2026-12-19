import { RemoteImg } from '@/components/explore/remote-img'

/** A person's picture from the platform, or their first letter on a grey disc when there is none (or it can't load). */
export function Avatar({ src, name, size = 36 }: { src: string | null; name: string; size?: number }) {
  const letter = [...name.trim()][0]?.toUpperCase() ?? '?'
  return (
    <span
      className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-subtle text-sm font-semibold text-muted"
      style={{ width: size, height: size }}
      aria-hidden
    >
      {letter}
      {src && <RemoteImg src={src} className="absolute inset-0 h-full w-full object-cover" />}
    </span>
  )
}
