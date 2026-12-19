/** A line at the top of a page saying what just happened (or didn't), from a short code in the address, never free text. */

export const PROBLEM_MESSAGES: Record<string, string> = {
  'not-linked': 'Link your Zernio account first.',
  expired: 'Your Zernio link has ended. Link Zernio again.',
  scope: 'Rello wasn’t allowed to do that. Link Zernio again and approve everything it asks for.',
  addon: 'That needs an add-on on your Zernio plan, or your Zernio billing needs attention.',
  rate: 'Zernio is busy right now. Try again in a minute.',
  invalid: 'Zernio didn’t accept that. It may have changed or been removed.',
  denied: 'The sign-in was cancelled, so nothing was connected.',
  failed: 'That didn’t work. Try again in a minute.',
}

export function Notice({ tone, children }: { tone: 'good' | 'bad'; children: React.ReactNode }) {
  return (
    <p role={tone === 'bad' ? 'alert' : 'status'} className={`rounded-md p-3 text-sm ${tone === 'good' ? 'bg-brand-soft text-brand-text' : 'bg-red-500/10 text-red-700 dark:text-red-300'}`}>
      {children}
    </p>
  )
}

/** The first value of a query parameter (Next gives an array when it is repeated). */
export const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?problem=code` as a red notice, `?done=code` (looked up in `done`) as a green one, otherwise nothing. */
export function QueryNotice({ query, done }: { query: Record<string, string | string[] | undefined>; done: Record<string, string> }) {
  const problem = first(query.problem)
  if (problem && PROBLEM_MESSAGES[problem]) return <Notice tone="bad">{PROBLEM_MESSAGES[problem]}</Notice>
  const ok = first(query.done)
  if (ok && done[ok]) return <Notice tone="good">{done[ok]}</Notice>
  return null
}
