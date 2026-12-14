import { Component, type ReactNode } from 'react'
import { buttonClass } from '@/components/ui/button-styles'

/** A crash in one page shows a way back instead of a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <h1 className="text-2xl font-bold">Something broke on this page</h1>
        <p className="mt-2 text-muted">Reload to try again.</p>
        <button type="button" className={buttonClass('primary', 'md', 'mt-6')} onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
