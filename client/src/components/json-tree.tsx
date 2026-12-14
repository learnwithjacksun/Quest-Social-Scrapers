import { useState } from 'react'

/**
 * Collapsible JSON viewer. Opens the first `openDepth` levels; long arrays
 * show their first items with a "show more".
 */
export function JsonTree({ value, openDepth = 2 }: { value: unknown; openDepth?: number }) {
  return (
    <div className="font-mono text-[13px] leading-6">
      <Node value={value} depth={0} openDepth={openDepth} />
    </div>
  )
}

const PAGE = 25

function Node({ name, value, depth, openDepth }: { name?: string; value: unknown; depth: number; openDepth: number }) {
  const [open, setOpen] = useState(depth < openDepth)
  const [shown, setShown] = useState(PAGE)
  const label = name !== undefined ? <span className="text-brand-text">{JSON.stringify(name)}: </span> : null

  if (value === null || typeof value !== 'object') {
    return (
      <div className="break-all pl-4">
        {label}
        <Scalar value={value} />
      </div>
    )
  }

  const isArray = Array.isArray(value)
  const entries = isArray ? (value as unknown[]).map((v, i) => [String(i), v] as const) : Object.entries(value)
  const [openCh, closeCh] = isArray ? ['[', ']'] : ['{', '}']
  if (entries.length === 0) {
    return (
      <div className="pl-4">
        {label}
        <span className="text-muted">{openCh + closeCh}</span>
      </div>
    )
  }

  return (
    <div className="pl-4">
      <button type="button" onClick={() => setOpen(!open)} className="-ml-4 inline-flex items-start text-left hover:bg-subtle">
        <span className="inline-block w-4 select-none text-muted">{open ? '▾' : '▸'}</span>
        <span>
          {label}
          <span className="text-muted">{openCh}</span>
          {!open && (
            <span className="text-muted">
              {' '}
              {isArray ? `${entries.length} items` : `${entries.length} keys`} {closeCh}
            </span>
          )}
        </span>
      </button>
      {open && (
        <>
          {entries.slice(0, shown).map(([k, v]) => (
            <Node key={k} name={isArray ? undefined : k} value={v} depth={depth + 1} openDepth={openDepth} />
          ))}
          {entries.length > shown && (
            <button type="button" className="pl-4 text-xs text-brand-text hover:underline" onClick={() => setShown(shown + PAGE * 4)}>
              show more ({entries.length - shown} left)
            </button>
          )}
          <div className="text-muted">{closeCh}</div>
        </>
      )}
    </div>
  )
}

function Scalar({ value }: { value: unknown }) {
  if (value === null) return <span className="text-muted">null</span>
  if (typeof value === 'number') return <span className="text-amber-700 dark:text-amber-300">{value}</span>
  if (typeof value === 'boolean') return <span className="text-purple-700 dark:text-purple-300">{String(value)}</span>
  const s = String(value)
  if (/^https?:\/\//.test(s)) {
    return (
      <a href={s} target="_blank" rel="noreferrer noopener" className="text-emerald-700 dark:text-emerald-300 underline decoration-emerald-500">
        {JSON.stringify(s.length > 140 ? `${s.slice(0, 137)}...` : s)}
      </a>
    )
  }
  return <span className="whitespace-pre-wrap text-emerald-700 dark:text-emerald-300">{JSON.stringify(s)}</span>
}
