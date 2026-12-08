import { useEffect, useRef, useState } from 'react'
import { go } from '../hooks/useRoute'
import { api } from '../services/api'
import { shouldSyncLocation, startLocationWatch } from '../services/geo'
import { buildSmsUrl, buildTrackUrl, buildWhatsAppUrl, setActiveTrackToken } from '../services/share'
import { getDisplayName } from '../services/storage'
import type { Contact, GeoPosition } from '../types'
import { Notice } from './Notice'

interface ChatLiveLocationProps {
  onPositionChange?: (pos: GeoPosition | null) => void
}

/**
 * Opt-in live location bar that tracks coordinates quietly while the chat page is open,
 * updates a shareable live tracking link, and lets the user send it via WhatsApp or SMS.
 */
export function ChatLiveLocation({ onPositionChange }: ChatLiveLocationProps) {
  const [active, setActive] = useState(false)
  const [position, setPosition] = useState<GeoPosition | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [syncLabel, setSyncLabel] = useState<'idle' | 'synced' | 'offline'>('idle')
  const [trackToken, setTrackToken] = useState<string | null>(null)
  const [contact, setContact] = useState<Contact | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const stopWatchRef = useRef<(() => void) | null>(null)
  const tokenRef = useRef<string | null>(null)
  const latestPosRef = useRef<GeoPosition | null>(null)
  const lastSyncRef = useRef<number | null>(null)
  const sequenceRef = useRef(0)

  useEffect(() => {
    api.getContact().then(setContact).catch(() => setContact(null))
    return () => {
      stopWatchRef.current?.()
      stopWatchRef.current = null
      if (tokenRef.current) {
        void api.liveShareStop(tokenRef.current).catch(() => undefined)
        setActiveTrackToken(null)
      }
    }
  }, [])

  function stopSharing() {
    stopWatchRef.current?.()
    stopWatchRef.current = null
    if (tokenRef.current) {
      void api.liveShareStop(tokenRef.current).catch(() => undefined)
    }
    tokenRef.current = null
    latestPosRef.current = null
    setActiveTrackToken(null)
    setTrackToken(null)
    setActive(false)
    setPosition(null)
    setUpdatedAt(null)
    setSyncLabel('idle')
    setCopied(false)
    onPositionChange?.(null)
  }

  function startSharing() {
    if (active) return
    setError(null)
    setActive(true)
    lastSyncRef.current = null
    sequenceRef.current = 0

    api
      .liveShareStart({ sender_name: getDisplayName() || undefined })
      .then((res) => {
        tokenRef.current = res.token
        setTrackToken(res.token)
        setActiveTrackToken(res.token)
        const p = latestPosRef.current
        if (p) {
          void api.liveShareUpdate(res.token, p.latitude, p.longitude, p.accuracy).catch(() => undefined)
        }
      })
      .catch(() => undefined)

    stopWatchRef.current = startLocationWatch(
      (pos) => {
        latestPosRef.current = pos
        setPosition(pos)
        setUpdatedAt(new Date().toLocaleTimeString())
        onPositionChange?.(pos)

        const now = Date.now()
        if (!shouldSyncLocation(lastSyncRef.current, now)) return
        lastSyncRef.current = now
        sequenceRef.current += 1

        const token = tokenRef.current
        const syncLive = token
          ? api.liveShareUpdate(token, pos.latitude, pos.longitude, pos.accuracy)
          : Promise.resolve()

        Promise.all([
          api.locationDemoUpdate(pos.latitude, pos.longitude, sequenceRef.current),
          syncLive,
        ])
          .then(() => setSyncLabel('synced'))
          .catch(() => setSyncLabel('offline'))
      },
      (message) => {
        setError(message)
        stopSharing()
      },
    )
  }

  const shareText = (() => {
    const who = getDisplayName().trim() || 'Someone who trusts you'
    const base = `Hi${contact ? ` ${contact.name}` : ''}, ${who} is sharing their live location with you via Amulya.`
    if (trackToken) return `${base} Open live updates here: ${buildTrackUrl(trackToken)}`
    if (position) return `${base} Current location: https://www.google.com/maps?q=${position.latitude.toFixed(5)},${position.longitude.toFixed(5)}`
    return base
  })()

  async function copyLink() {
    if (!trackToken) return
    try {
      await navigator.clipboard.writeText(buildTrackUrl(trackToken))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard blocked */
    }
  }

  return (
    <div className={`live-location-bar ${active ? 'is-active' : ''}`} aria-live="polite">
      <div className="live-location-info">
        <div className="live-location-title">
          <span className={active ? 'live-dot is-active' : 'live-dot'} aria-hidden="true" />
          <strong>{active ? 'Live location active' : 'Live location while chatting'}</strong>
        </div>
        {!active && (
          <p className="small muted" style={{ margin: 0 }}>
            Optional • Tracks while chat is open so you can send a live link to your trusted contact.
          </p>
        )}
        {active && !position && (
          <p className="small muted" style={{ margin: 0 }}>
            Waiting for GPS fix from your browser…
          </p>
        )}
        {active && position && (
          <p className="small muted" style={{ margin: 0 }}>
            {position.latitude.toFixed(5)}, {position.longitude.toFixed(5)} (±{Math.round(position.accuracy)} m)
            {updatedAt ? ` · Updated ${updatedAt}` : ''}
            {syncLabel === 'offline' ? ' · Local browser preview' : syncLabel === 'synced' ? ' · Live link updated' : ''}
          </p>
        )}
      </div>

      <div className="live-location-actions">
        {!active ? (
          <button type="button" className="btn btn-ghost live-location-btn" onClick={startSharing}>
            📍 Turn on live location
          </button>
        ) : (
          <button type="button" className="btn btn-ghost live-location-btn" onClick={stopSharing}>
            Stop sharing
          </button>
        )}
      </div>

      {active && (trackToken || position) && (
        <div className="row" style={{ width: '100%', marginTop: '4px' }}>
          {contact ? (
            <>
              <a
                className="btn btn-primary live-location-btn"
                href={buildWhatsAppUrl(contact.phone, shareText)}
                target="_blank"
                rel="noreferrer"
              >
                💬 WhatsApp {contact.name}
              </a>
              <a className="btn live-location-btn" href={buildSmsUrl(contact.phone, shareText)}>
                📱 SMS {contact.name}
              </a>
            </>
          ) : (
            <button type="button" className="btn btn-ghost live-location-btn" onClick={() => go('contacts')}>
              + Add trusted contact to send
            </button>
          )}
          {trackToken && (
            <button type="button" className="btn btn-ghost live-location-btn" onClick={copyLink}>
              {copied ? '✓ Link copied' : '🔗 Copy live link'}
            </button>
          )}
        </div>
      )}

      {error && (
        <div style={{ width: '100%' }}>
          <Notice kind="warn">{error}</Notice>
        </div>
      )}
    </div>
  )
}
