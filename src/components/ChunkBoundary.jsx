import { Component, useSyncExternalStore } from 'react'
import { isChunkLoadError } from '../lib/chunkLoad'
import { subscribe, getState, reloadForUpdate, checkAfterLoadFailure } from '../lib/pwa'
import { Button, EmptyState, PageSkeleton } from './ui'

// What a person sees around a part of Cuna that is downloaded when it is
// opened (the page groups in src/routes/, the chat panel).
//
// - While it downloads: <RouteFallback />, the page skeleton, never a blank
//   screen.
// - If the download fails: <ChunkBoundary> shows a short message with one
//   button, never a white page. When the reason is a new version of Cuna
//   (an old tab asking for a file that is gone), lib/pwa.js is asked to look
//   at once, so the "New version available. Refresh" card shows too, and
//   the message here says the same. Cuna never reloads by itself; the
//   button is the person's own tap.
//
// Only a failed download is handled here. Any other error is passed on
// exactly as before, so this changes nothing else about how the app fails.

export function RouteFallback() {
  return <PageSkeleton />
}

function LoadFailed({ compact, className = 'page-body' }) {
  const { updateReady } = useSyncExternalStore(subscribe, getState, getState)
  return (
    <div role="alert" className={className}>
      <EmptyState
        compact={compact}
        title={updateReady ? 'New version available.' : 'This page did not load.'}
        text={updateReady ? 'Refresh to keep going. It takes a moment.' : 'Check your connection, then try again.'}
      >
        <Button variant="secondary" onClick={reloadForUpdate}>{updateReady ? 'Refresh' : 'Try again'}</Button>
      </EmptyState>
    </div>
  )
}

// `compact` and `className` are for a small place such as the chat panel;
// a whole page needs neither.
// `resetKey`: pass the page address. Moving to another page clears the
// message, so the tab bar and the sidebar keep working after a failure.
export default class ChunkBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    if (isChunkLoadError(error)) checkAfterLoadFailure()
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    if (!isChunkLoadError(error)) throw error
    return <LoadFailed compact={this.props.compact} className={this.props.className} />
  }
}
