const BARS = Array.from({ length: 12 }, (_, i) => i)

/** Twelve bars fading in turn (the spinner Vercel uses). Takes the colour of the surrounding text. */
export function Loader({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" className={`shrink-0 ${className}`} role="status" aria-label="Loading">
      {BARS.map((i) => (
        <rect
          key={i}
          x="11"
          y="2"
          width="2"
          height="6"
          rx="1"
          className="loader-bar"
          style={{ transform: `rotate(${i * 30}deg)`, animationDelay: `${(i - 12) * 0.1}s` }}
        />
      ))}
    </svg>
  )
}
