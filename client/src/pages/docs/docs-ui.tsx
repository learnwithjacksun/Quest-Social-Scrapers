import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CodeBlock } from '@/components/code-block'

export const P = ({ children }: { children: ReactNode }) => <p className="leading-7 text-muted">{children}</p>
export const H = ({ children }: { children: ReactNode }) => <h2 className="pt-4 text-lg font-bold">{children}</h2>
export const C = ({ children }: { children: ReactNode }) => <code className="rounded bg-subtle px-1.5 py-0.5 text-[0.9em] text-ink">{children}</code>
export const Response = ({ code }: { code: string }) => <CodeBlock title="Response" code={code} />

export const Try = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="inline-flex min-h-11 items-center font-semibold text-brand-text hover:underline">
    {children} →
  </Link>
)

export function Table({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <div className="overflow-x-auto rounded-2xl bg-surface">
      <table className="w-full text-left text-sm">
        <tbody>
          {rows.map(([a, b], i) => (
            <tr key={i} className="align-top even:bg-subtle/60">
              <th scope="row" className="px-4 py-3 font-semibold whitespace-nowrap">
                {a}
              </th>
              <td className="px-4 py-3 text-muted">{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
