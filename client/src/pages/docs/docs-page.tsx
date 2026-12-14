import { Link, Navigate, NavLink, useNavigate, useParams } from 'react-router-dom'
import { useTitle } from '@/lib/use-title'
import { TOPICS } from '@/pages/docs/topics'
import { Select } from '@/components/ui/select'

export default function DocsPage() {
  const { section = 'quickstart' } = useParams()
  const navigate = useNavigate()
  const index = TOPICS.findIndex((t) => t.id === section)
  const topic = TOPICS[index]
  useTitle(topic ? `${topic.title} · Docs` : 'Docs')

  if (!topic) return <Navigate to="/docs" replace />
  const next = TOPICS[index + 1]
  const Body = topic.body

  return (
    <div className="grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-10">
      <aside>
        <Select className="lg:hidden" aria-label="Docs topic" value={topic.id} onChange={(e) => navigate(`/docs/${e.target.value}`)}>
          {TOPICS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </Select>
        <nav aria-label="Docs" className="sticky top-24 hidden space-y-1 lg:block">
          {TOPICS.map((t) => (
            <NavLink
              key={t.id}
              to={`/docs/${t.id}`}
              className={`block rounded-lg px-3 py-2 text-sm font-semibold ${
                t.id === topic.id ? 'bg-brand-soft text-brand-text' : 'text-muted hover:bg-subtle hover:text-ink'
              }`}
            >
              {t.title}
            </NavLink>
          ))}
        </nav>
      </aside>
      <article className="max-w-3xl min-w-0 space-y-4">
        <header>
          <h1 className="text-3xl font-extrabold tracking-tight">{topic.title}</h1>
          <p className="mt-1 text-lg text-muted">{topic.intro}</p>
        </header>
        <Body key={topic.id} />
        {next && (
          <div className="pt-5">
            <Link to={`/docs/${next.id}`} className="inline-flex min-h-11 items-center font-semibold text-brand-text hover:underline">
              Next: {next.title} →
            </Link>
          </div>
        )}
      </article>
    </div>
  )
}
