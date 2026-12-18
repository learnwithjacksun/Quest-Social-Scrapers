'use client'

/**
 * A script that runs while the browser parses the HTML, before the first paint.
 * (The pattern from Next's "Preventing flash before hydration" guide.)
 *
 * React warns when a component renders a <script> in the browser, where it would never run. So it is a real
 * script on the server and plain text in the browser; suppressHydrationWarning covers the type difference.
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
