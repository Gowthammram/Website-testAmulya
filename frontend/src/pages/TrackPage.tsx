import { useEffect, useState } from 'react'
import { Notice } from '../components/Notice'
import { parseTrackToken } from '../hooks/useRoute'
import { api } from '../services/api'
import type { LiveTrackState } from '../types'

/** Public read-only view for a trusted contact opening a shared live location link. */
export function TrackPage() {
  const token = parseTrackToken(window.location.hash)
  const [state, setState] = useState<LiveTrackState | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setError('This live location link is not valid.')
      return
    }
    let cancelled = false
    const load = () => {
      api
        .liveShareRead(token)
        .then((next) => {
          if (!cancelled) {
            setState(next)
            setError(null)
          }
        })
        .catch((e: Error) => {
          if (!cancelled) setError(e.message)
        })
    }

    load()
    const timer = window.setInterval(load, 10_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [token])

  return (
    <div className="app">
      <header className="header">
        <a className="brand" href="#/home">
          <span className="brand-name">
            <img src="/logo.png" alt="Amulya logo" className="brand-logo" /> AMULYA
          </span>
          <span className="brand-tag">Live Location Check-In</span>
        </a>
      </header>

      <main className="main page-enter">
        <h1>Shared location</h1>
        {error && <Notice kind="error">{error}</Notice>}
        {!error && !state && <p className="muted">Loading latest location…</p>}

        {state && (
          <div className="card">
            <div className="live-location-title" style={{ marginBottom: '10px' }}>
              <span className={state.active ? 'live-dot is-active' : 'live-dot'} aria-hidden="true" />
              <strong>
                {state.active ? 'Live sharing is active' : 'Live sharing has stopped'}
              </strong>
            </div>
            <p>
              {state.sender_name ? `${state.sender_name} shared this live location link with you.` : 'Someone who listed you as a trusted contact shared this location link with you.'}
            </p>
            <dl className="details">
              <dt>Last updated</dt>
              <dd>{new Date(state.updated_at).toLocaleString()}</dd>
              {state.latitude !== null && state.longitude !== null ? (
                <>
                  <dt>Coordinates</dt>
                  <dd>
                    {state.latitude.toFixed(5)}, {state.longitude.toFixed(5)}
                    {state.accuracy_m !== null ? ` (about ${Math.round(state.accuracy_m)} m accuracy)` : ''}
                  </dd>
                </>
              ) : (
                <>
                  <dt>Location status</dt>
                  <dd>Waiting for GPS coordinates from their browser…</dd>
                </>
              )}
            </dl>
            {state.maps_link && (
              <div className="row" style={{ marginTop: '14px' }}>
                <a className="btn btn-primary" href={state.maps_link} target="_blank" rel="noreferrer">
                  🗺️ Open in Google Maps
                </a>
              </div>
            )}
            <p className="small muted" style={{ marginTop: '14px', marginBottom: 0 }}>
              This page refreshes automatically every 10 seconds while sharing is active.
            </p>
          </div>
        )}
      </main>
    </div>
  )
}
