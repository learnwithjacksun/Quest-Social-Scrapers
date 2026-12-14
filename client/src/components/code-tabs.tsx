import { useState } from 'react'
import { CodeBlock } from '@/components/code-block'
import { env } from '@/lib/env'
import { snippet, type SnippetLang, type SnippetRequest } from '@/lib/snippets'

const LANGS: [SnippetLang, string][] = [
  ['curl', 'curl'],
  ['javascript', 'JavaScript'],
  ['python', 'Python'],
]

/** One request as curl / JavaScript / Python. */
export function CodeTabs({ request }: { request: Omit<SnippetRequest, 'baseUrl'> }) {
  const [lang, setLang] = useState<SnippetLang>('curl')
  return (
    <CodeBlock
      code={snippet(lang, { ...request, baseUrl: env.API_URL })}
      title={
        <div className="flex gap-1" role="tablist" aria-label="Language">
          {LANGS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={lang === id}
              onClick={() => setLang(id)}
              className={`min-h-9 rounded-lg px-2.5 ${lang === id ? 'bg-white/15 text-white' : 'hover:text-white'}`}
            >
              {label}
            </button>
          ))}
        </div>
      }
    />
  )
}
