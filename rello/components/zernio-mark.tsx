/**
 * Zernio's logo mark (the white shape from its app icon), traced to a path so it can take any colour.
 * Use it in white on Zernio's orange (the "zernio" button variant); the full-colour tile is /zernio.png.
 */
export function ZernioMark({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden className={`shrink-0 ${className}`}>
      <path d="M0.24 1.94 L9.33 0 Q10.35 -0.22 11.03 0.48 L23.27 13.09 Q23.93 13.76 23.64 15.15 L21.82 23.88 L13.09 23.88 L17.09 9.58 Q18.11 5.92 13.94 7.03 L0.24 10.67 Z" />
    </svg>
  )
}
