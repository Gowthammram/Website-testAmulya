import { useEffect, useRef, useState } from 'react'
import { api } from '../services/api'
import {
  getSeenThoughts,
  pickUnseenLocalThought,
  popPrefetchedThought,
  recordSeenThought,
  savePrefetchedThought,
} from '../services/thoughts'
import { loadVideo } from '../services/videoStore'

interface Tile {
  href: string
  icon: string
  title: string
  text: string
  status?: string
}

export function Dashboard() {
  const [hasVideo, setHasVideo] = useState<boolean | null>(null)
  const [hasContact, setHasContact] = useState<boolean | null>(null)
  const [thought, setThought] = useState<string>(() => {
    const prefetched = popPrefetchedThought()
    if (prefetched) {
      recordSeenThought(prefetched)
      return prefetched
    }
    return pickUnseenLocalThought()
  })
  const [thoughtKey, setThoughtKey] = useState(0)
  const [loadingThought, setLoadingThought] = useState(false)
  const [showBreathing, setShowBreathing] = useState(false)
  const prefetchedNextRef = useRef<string | null>(null)
  const prefetchingRef = useRef(false)

  function prefetchNext(excludeExtra: string[] = []) {
    if (prefetchingRef.current) return
    prefetchingRef.current = true
    const exclude = Array.from(new Set([...getSeenThoughts(), ...excludeExtra]))
    api
      .nextThought(exclude)
      .then((res) => {
        const fresh = res.thought.trim()
        if (fresh && !exclude.some((t) => t.toLowerCase() === fresh.toLowerCase())) {
          prefetchedNextRef.current = fresh
          savePrefetchedThought(fresh)
        }
      })
      .catch(() => {
        /* offline or rate-limited; local pool handles fallback */
      })
      .finally(() => {
        prefetchingRef.current = false
      })
  }

  useEffect(() => {
    loadVideo().then((b) => setHasVideo(b !== null)).catch(() => setHasVideo(false))
    api.getContact().then((c) => setHasContact(c !== null)).catch(() => setHasContact(null))
    prefetchNext([thought])
  }, [])

  async function nextAffirmation() {
    if (loadingThought) return

    const ready = prefetchedNextRef.current
    if (ready && ready.toLowerCase() !== thought.toLowerCase()) {
      prefetchedNextRef.current = null
      popPrefetchedThought()
      recordSeenThought(ready)
      setThought(ready)
      setThoughtKey((k) => k + 1)
      prefetchNext([ready])
      return
    }

    setLoadingThought(true)
    const exclude = Array.from(new Set([...getSeenThoughts(), thought]))
    try {
      const res = await api.nextThought(exclude)
      const fresh = res.thought.trim()
      if (fresh && !exclude.some((t) => t.toLowerCase() === fresh.toLowerCase())) {
        recordSeenThought(fresh)
        setThought(fresh)
        setThoughtKey((k) => k + 1)
        prefetchNext([fresh])
        return
      }
    } catch {
      /* fallback to unseen local pool below */
    } finally {
      setLoadingThought(false)
    }

    const fallback = pickUnseenLocalThought([thought])
    setThought(fallback)
    setThoughtKey((k) => k + 1)
  }

  const tiles: Tile[] = [
    {
      href: '#/chat',
      icon: '💬',
      title: 'Talk it through',
      text: 'A kind, private space to express whatever is on your mind without judgment.',
    },
    {
      href: '#/video',
      icon: '🎥',
      title: 'Personal video',
      text: 'A message from you, to you—your goals, reasons to hold on, and future dreams.',
      status: hasVideo === null ? undefined : hasVideo ? 'Saved on device' : 'Not recorded yet',
    },
    {
      href: '#/contacts',
      icon: '🤝',
      title: 'Trusted contact',
      text: 'Someone in your corner. They are only contacted if you explicitly choose.',
      status: hasContact === null ? undefined : hasContact ? 'Ready' : 'Not added yet',
    },
    {
      href: '#/plan',
      icon: '🌱',
      title: 'Safety plan',
      text: 'Your personal toolkit of comforting activities, safe places, and steps.',
    },
    {
      href: '#/emergency',
      icon: '🛡️',
      title: 'Emergency support',
      text: 'Immediate human help: call 112 or Tele-MANAS (14416) right away.',
    },
    {
      href: '#/settings',
      icon: '🔒',
      title: 'Privacy & control',
      text: 'Check your stored data, camera permissions, and manage everything safely.',
    },
  ]

  return (
    <section>
      {/* Radiant Hope Banner */}
      <div className="hope-banner">
        <span className="hope-pill">☀️ A Gentle Reminder of Hope</span>
        <h2 key={thoughtKey} className="thought-reveal">"{thought}"</h2>
        <p>Take things one breath, one minute, one day at a time. What would feel most supportive right now?</p>
        <div className="row">
          <button
            className="btn btn-ghost"
            onClick={nextAffirmation}
            disabled={loadingThought}
            style={{ background: 'rgba(255,255,255,0.95)' }}
          >
            {loadingThought ? '✨ Finding a new thought…' : '✨ Another thought'}
          </button>
          <button
            className="btn"
            onClick={() => setShowBreathing(!showBreathing)}
            style={{ background: 'rgba(255,255,255,0.95)', borderColor: 'transparent' }}
          >
            {showBreathing ? 'Close breathing exercise' : '🌬️ Take a 30s breathing pause'}
          </button>
          <a
            className="btn btn-ghost"
            href="#/welcome"
            style={{ background: 'rgba(255,255,255,0.95)', textDecoration: 'none' }}
            title="Replay the introductory welcome guide"
          >
            👋 Welcome Tour
          </a>
        </div>
      </div>

      {/* Interactive Calming Breathing Widget */}
      {showBreathing && (
        <div className="breathing-box card panel-reveal" aria-live="polite">
          <h3>Box Breathing for Calm</h3>
          <p className="muted">Follow the circle: Inhale gently for 4, hold for 4, exhale slowly for 6.</p>
          <div className="breathing-circle">
            <span>Breathe</span>
          </div>
          <p className="small muted">Feel your feet on the ground and release the tension in your shoulders.</p>
        </div>
      )}

      {/* Navigation Grid */}
      <div className="grid">
        {tiles.map((t) => (
          <a key={t.href} className="tile" href={t.href}>
            <span className="tile-icon" aria-hidden="true">{t.icon}</span>
            <span className="tile-title">{t.title}</span>
            <span className="tile-text">{t.text}</span>
            {t.status && <span className="badge">{t.status}</span>}
          </a>
        ))}
      </div>
    </section>
  )
}
