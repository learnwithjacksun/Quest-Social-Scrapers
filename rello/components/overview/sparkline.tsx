/** A small trend line with a soft fill, in the colour of the text around it (currentColor). Stretches to its width. */
export function Sparkline({ values, className = '' }: { values: number[]; className?: string }) {
  if (values.length < 2) return null
  const max = Math.max(...values)
  const min = Math.min(...values)
  const span = max - min || 1
  const points = values.map((v, i) => [(i / (values.length - 1)) * 100, 29 - ((v - min) / span) * 25] as const)
  const line = `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L')}`

  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className={`h-9 w-full ${className}`} aria-hidden>
      <path d={`${line} L100 32 L0 32 Z`} fill="currentColor" opacity="0.12" />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}
