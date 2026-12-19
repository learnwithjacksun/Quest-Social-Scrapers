'use client'

import { useRef, useState } from 'react'
import { formatCompact, formatDay, formatInt } from '@/components/overview/format'
import { Card } from '@/components/ui/card'

/** One day of the window. `date` is YYYY-MM-DD (UTC). */
export type DailyPoint = { date: string; impressions: number; reach: number; engagement: number }

const METRICS = [
  { key: 'impressions', label: 'Impressions', color: 'text-brand' },
  { key: 'reach', label: 'Reach', color: 'text-violet-500' },
  { key: 'engagement', label: 'Engagement', color: 'text-amber-600 dark:text-amber-400' },
] as const
type Key = (typeof METRICS)[number]['key']

// the drawing area; the SVG stretches to fit, so shapes are in these units and text lives outside it
const W = 600
const H = 200
const PAD = 8
const GRID = [0, 1, 2, 3, 4] // five lines: the top, three between, and the baseline

/** Daily numbers over the window as an area chart, with a switch between metrics and a hover read-out. */
export function PerformanceChart({ daily, days, className = '' }: { daily: DailyPoint[]; days: number; className?: string }) {
  const [key, setKey] = useState<Key>('impressions')
  const [hover, setHover] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)

  const metric = METRICS.find((m) => m.key === key)!
  const values = daily.map((d) => d[key])
  const n = values.length
  const total = values.reduce((s, v) => s + v, 0)
  const top = niceCeiling(Math.max(1, ...values))

  const x = (i: number) => (n < 2 ? W / 2 : (i / (n - 1)) * W)
  const y = (v: number) => H - PAD - (v / top) * (H - PAD * 2)
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')

  const at = hover === null ? null : { i: hover, left: (x(hover) / W) * 100, topPct: (y(values[hover]!) / H) * 100 }

  return (
    <Card className={`flex min-w-0 flex-col p-4 sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Performance</h2>
          <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{formatCompact(total)}</p>
          <p className="text-xs text-muted">
            {metric.label.toLowerCase()} in the last {days} days
          </p>
        </div>
        <div role="group" aria-label="Metric" className="flex rounded-md bg-subtle p-0.5">
          {METRICS.map((m) => (
            <button
              key={m.key}
              type="button"
              aria-pressed={m.key === key}
              onClick={() => setKey(m.key)}
              className={`min-h-11 rounded-md px-2.5 sm:min-h-8 text-sm font-medium transition-colors ${
                m.key === key ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {n < 2 ? (
        <p className="flex-1 py-16 text-center text-sm text-muted">No data for this period yet.</p>
      ) : (
        <div className="mt-4 flex flex-1 flex-col">
          <div
            ref={box}
            className={`relative min-h-52 flex-1 touch-pan-y select-none ${metric.color}`}
            onPointerMove={(e) => {
              const r = box.current!.getBoundingClientRect()
              setHover(Math.min(n - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))))
            }}
            onPointerLeave={() => setHover(null)}
          >
            <svg
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full"
              role="img"
              aria-label={`${metric.label} per day over the last ${days} days: ${formatInt(total)} in total`}
            >
              <defs>
                <linearGradient id={`fill-${key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                </linearGradient>
              </defs>
              {GRID.map((g) => (
                <line key={g} x1="0" x2={W} y1={PAD + (g / 4) * (H - PAD * 2)} y2={PAD + (g / 4) * (H - PAD * 2)} stroke="var(--strong)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              ))}
              <path d={`${line} L${W} ${H} L0 ${H} Z`} fill={`url(#fill-${key})`} />
              <path d={line} fill="none" stroke="currentColor" strokeWidth="2.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
            </svg>

            {/* the scale, in HTML so the text isn't stretched with the drawing */}
            {GRID.map((g) => (
              <span
                key={g}
                aria-hidden
                className="pointer-events-none absolute left-0 -translate-y-full pl-0.5 text-[11px] leading-none text-muted tabular-nums"
                style={{ top: `${((PAD + (g / 4) * (H - PAD * 2)) / H) * 100}%` }}
              >
                {g === 4 ? '' : formatCompact(top * (1 - g / 4))}
              </span>
            ))}

            {at && (
              <>
                <span aria-hidden className="pointer-events-none absolute top-0 bottom-0 w-px bg-ink/20" style={{ left: `${at.left}%` }} />
                <span
                  aria-hidden
                  className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current ring-2 ring-surface"
                  style={{ left: `${at.left}%`, top: `${at.topPct}%` }}
                />
                <div
                  aria-hidden
                  className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-md bg-ink px-2.5 py-1.5 text-xs whitespace-nowrap text-canvas shadow-md"
                  style={{ left: `${Math.min(88, Math.max(12, at.left))}%`, top: 0 }}
                >
                  <p className="opacity-70">{formatDay(daily[at.i]!.date)}</p>
                  <p className="font-semibold tabular-nums">{formatInt(values[at.i]!)}</p>
                </div>
              </>
            )}
          </div>

          <div className="mt-2 flex justify-between text-xs text-muted" aria-hidden>
            <span>{formatDay(daily[0]!.date)}</span>
            <span>{formatDay(daily[Math.floor((n - 1) / 2)]!.date)}</span>
            <span>{formatDay(daily[n - 1]!.date)}</span>
          </div>
        </div>
      )}
    </Card>
  )
}

/** Rounds a maximum up to a tidy number (1, 2, 3, 4, 6, 8 or 10 times a power of ten), so the four steps of the scale are round too. */
function niceCeiling(max: number): number {
  const pow = 10 ** Math.floor(Math.log10(max))
  const f = max / pow
  const step = [1, 2, 3, 4, 6, 8, 10].find((s) => f <= s)!
  return step * pow
}
