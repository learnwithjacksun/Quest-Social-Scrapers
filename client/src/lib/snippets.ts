/**
 * The same request as copy-paste code. The key is shown as $API_KEY /
 * process.env / os.environ, never the real one, so snippets are safe to share.
 */
export type SnippetRequest = {
  baseUrl: string
  method: 'GET' | 'POST'
  path: string
  query?: Record<string, string>
  body?: unknown
}

export type SnippetLang = 'curl' | 'javascript' | 'python'

const qs = (query?: Record<string, string>) => {
  const s = new URLSearchParams(query ?? {}).toString()
  return s ? `?${s}` : ''
}

export function snippet(lang: SnippetLang, r: SnippetRequest): string {
  const url = `${r.baseUrl}${r.path}${qs(r.query)}`
  const body = r.body === undefined ? undefined : JSON.stringify(r.body, null, 2)

  if (lang === 'curl') {
    const lines = [`curl${r.method === 'POST' ? ' -X POST' : ''} "${url}"`, `  -H "X-API-Key: $API_KEY"`]
    if (body) lines.push(`  -H "Content-Type: application/json"`, `  -d '${JSON.stringify(r.body)}'`)
    return lines.join(' \\\n')
  }

  if (lang === 'javascript') {
    const opts = [`  method: '${r.method}',`, `  headers: {`, `    'X-API-Key': process.env.API_KEY,`]
    if (body) opts.push(`    'Content-Type': 'application/json',`)
    opts.push(`  },`)
    if (body) opts.push(`  body: JSON.stringify(${body.replace(/\n/g, '\n  ')}),`)
    return [
      `const res = await fetch('${url}', {`,
      ...opts,
      `})`,
      `const data = await res.json()`,
      `if (!res.ok) throw new Error(data.error.message)`,
      `console.log(data)`,
    ].join('\n')
  }

  const lines = ['import os, requests', '']
  if (r.method === 'GET') {
    const params = Object.entries(r.query ?? {})
    lines.push(`res = requests.get(`, `    "${r.baseUrl}${r.path}",`)
    if (params.length) {
      lines.push(`    params={`)
      for (const [k, v] of params) lines.push(`        "${k}": ${JSON.stringify(v)},`)
      lines.push(`    },`)
    }
  } else {
    lines.push(`res = requests.post(`, `    "${url}",`, `    json=${pyLiteral(r.body)},`)
  }
  lines.push(`    headers={"X-API-Key": os.environ["API_KEY"]},`, `    timeout=120,`, `)`)
  lines.push(`data = res.json()`, `if not res.ok:`, `    raise RuntimeError(data["error"]["message"])`, `print(data)`)
  return lines.join('\n')
}

/** A JSON value written as a Python literal (True / False / None outside strings). */
function pyLiteral(v: unknown): string {
  if (v === null || v === undefined) return 'None'
  if (v === true) return 'True'
  if (v === false) return 'False'
  if (Array.isArray(v)) return `[${v.map(pyLiteral).join(', ')}]`
  if (typeof v === 'object') {
    return `{${Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => `${JSON.stringify(k)}: ${pyLiteral(x)}`)
      .join(', ')}}`
  }
  return JSON.stringify(v)
}
