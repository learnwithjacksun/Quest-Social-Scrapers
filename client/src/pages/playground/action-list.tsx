import { useState } from 'react'
import { Link } from 'react-router-dom'
import { inputClass } from '@/components/ui/field'
import type { PlatformCatalog } from '@/lib/gateway'

export function ActionList({ platform, selected }: { platform: PlatformCatalog; selected?: string }) {
  const [filter, setFilter] = useState('')
  const f = filter.trim().toLowerCase()
  const categories = platform.categories
    .map((c) => ({
      ...c,
      actions: c.actions.filter((a) => !f || `${a.id} ${a.title} ${a.description}`.toLowerCase().includes(f)),
    }))
    .filter((c) => c.actions.length > 0)

  return (
    <div className="space-y-3">
      <input
        type="search"
        placeholder={`Filter ${platform.action_count} actions…`}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        className={inputClass}
      />
      <div className="space-y-4 lg:max-h-[70vh] overflow-y-auto pr-1">
        {categories.length === 0 && <p className="text-sm text-muted">No action matches "{filter}".</p>}
        {categories.map((c) => (
          <div key={c.id}>
            <h3 className="mb-1 text-xs font-medium text-muted">{c.label}</h3>
            <ul className="space-y-0.5">
              {c.actions.map((a) => (
                <li key={a.id}>
                  <Link
                    to={`/play/${platform.id}/${a.id}`}
                    className={`block min-h-11 rounded-lg px-2 py-1.5 text-sm ${
                      selected === a.id ? 'bg-brand text-white' : 'hover:bg-subtle'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{a.title}</span>
                      {a.unified && <Badge on={selected === a.id} title="Also in the unified format">U</Badge>}
                      {a.paginated && <Badge on={selected === a.id} title="Pages with cursor">⇣</Badge>}
                    </span>
                    <code className={`block truncate text-[11px] ${selected === a.id ? 'text-white/70' : 'text-muted'}`}>{a.id}</code>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

function Badge({ children, title, on }: { children: React.ReactNode; title: string; on: boolean }) {
  return (
    <span title={title} className={`rounded px-1 text-[10px] font-semibold ${on ? 'bg-white/20 text-white' : 'bg-subtle text-muted'}`}>
      {children}
    </span>
  )
}
