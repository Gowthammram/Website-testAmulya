import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ChatLiveLocation } from '../components/ChatLiveLocation'
import { go } from '../hooks/useRoute'
import { api } from '../services/api'
import { buildSmsUrl, buildTrackUrl, buildWhatsAppUrl, getActiveTrackToken } from '../services/share'
import { getDisplayName } from '../services/storage'
import { buildLocalSupportReply } from '../services/support'
import { loadVideo } from '../services/videoStore'
import type { ChatMessage, Contact, GeoPosition, SafetyPlan } from '../types'

const GREETING =
  "Hi, I'm here to listen. You can tell me how you're feeling, with no pressure. I'm an AI, not a therapist, and I can't replace people who can help in person."

const CLIENT_CRISIS_RE =
  /\b(i\s+)?(want|wanna|need)\s+to\s+die\b|\b(kill|end)\s+(myself|my\s+own\s+life|my\s+life)\b|\b(commit|committing)\s+suicide\b|\bsuicidal\b|\bdon['’]?t\s+want\s+to\s+live\b|\bnot\s+want\s+to\s+be\s+alive\b|\b(hurt|harm)\s+myself\b|\boverdose\b|\bthis\s+is\s+goodbye\b|\bmar\s*jaana\b|\bmarna\s+chah/i

export function ChatPage() {
  // Conversation lives only in memory. Refreshing the page clears it.
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [autoplayBlocked, setAutoplayBlocked] = useState(false)
  const [livePos, setLivePos] = useState<GeoPosition | null>(null)
  const [contact, setContact] = useState<Contact | null>(null)
  const [plan, setPlan] = useState<SafetyPlan | null>(null)

  const bottomRef = useRef<HTMLDivElement>(null)
  const crisisRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const videoUrlRef = useRef<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  function replaceVideoUrl(next: string | null) {
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current)
    videoUrlRef.current = next
    setVideoUrl(next)
  }

  async function ensureVideoLoaded() {
    if (videoUrlRef.current) return
    try {
      const blob = await loadVideo()
      if (blob) {
        replaceVideoUrl(URL.createObjectURL(blob))
      }
    } catch {
      /* ignore IndexedDB read errors */
    }
  }

  useEffect(() => {
    if (showHelp && crisisRef.current) {
      crisisRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else if (messages.length > 0 || loading) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [messages, loading, showHelp])

  useEffect(() => {
    if (!showHelp || !videoUrl || !videoRef.current) return
    setAutoplayBlocked(false)
    const el = videoRef.current
    const playPromise = el.play()
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setAutoplayBlocked(true)
      })
    }
  }, [showHelp, videoUrl])

  useEffect(() => {
    void ensureVideoLoaded()
    api.getContact().then(setContact).catch(() => setContact(null))
    api.getPlan().then(setPlan).catch(() => setPlan(null))
    return () => {
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current)
        videoUrlRef.current = null
      }
    }
  }, [])

  function triggerCrisisSupport() {
    setShowHelp(true)
    void ensureVideoLoaded()
    api.getContact().then(setContact).catch(() => undefined)
    api.getPlan().then(setPlan).catch(() => undefined)
  }

  async function sendMessage(textToSend: string) {
    const text = textToSend.trim()
    if (!text || loading) return
    const history = messages.slice(-10)
    setMessages((m) => [...m, { role: 'user', content: text }])
    setInput('')
    setLoading(true)

    const isCrisis = CLIENT_CRISIS_RE.test(text)
    if (isCrisis) {
      triggerCrisisSupport()
    }

    try {
      const response = await api.chat(text, history)
      setMessages((m) => [...m, { role: 'assistant', content: response.reply }])
      if (!isCrisis && (response.emergency_suggested || response.risk_level === 'urgent')) {
        triggerCrisisSupport()
      }
    } catch {
      // Server unreachable: respond warmly locally.
      setMessages((m) => [...m, { role: 'assistant', content: buildLocalSupportReply(text) }])
    } finally {
      setLoading(false)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void sendMessage(input)
  }

  const crisisShareText = (() => {
    const who = getDisplayName().trim() || 'Someone who trusts you'
    const base = `Hi${contact ? ` ${contact.name}` : ''}, ${who} is having a hard moment right now and could really use your company.`
    const activeToken = getActiveTrackToken()
    if (activeToken) return `${base} Live location updates: ${buildTrackUrl(activeToken)}`
    if (livePos) {
      return `${base} Current location: https://www.google.com/maps?q=${livePos.latitude.toFixed(5)},${livePos.longitude.toFixed(5)}`
    }
    return base
  })()

  return (
    <section className="chat">
      <h1>Talk it through</h1>
      <ChatLiveLocation onPositionChange={setLivePos} />

      <div className="messages" role="log" aria-live="polite" aria-label="Conversation">
        <div className="bubble bubble-assistant">{GREETING}</div>
        {messages.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'bubble bubble-user' : 'bubble bubble-assistant'}>
            {m.content}
          </div>
        ))}
        {loading && <div className="bubble bubble-assistant muted">Listening with care…</div>}

        {/* Immediate Crisis Support, Personal Video, Safety Plan & Trusted Contact in the chat flow */}
        {showHelp && (
          <div
            ref={crisisRef}
            className="card card-strong crisis-card"
            aria-live="assertive"
          >
            <h3 style={{ color: 'var(--coral)', display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 8px' }}>
              <span>💛</span> You don't have to carry this alone
            </h3>
            <p style={{ margin: '0 0 12px' }}>
              It sounds like things are deeply painful right now. Your life is priceless, and real human support is right here for you.
            </p>

            {videoUrl ? (
              <div style={{ marginTop: '12px', marginBottom: '14px' }}>
                <p style={{ fontWeight: 600, color: 'var(--navy)', marginBottom: '8px' }}>
                  🎥 <strong>A reminder from you, to you:</strong> Listen to your own voice and the reasons you saved to keep going:
                </p>
                <video
                  ref={videoRef}
                  className="video"
                  src={videoUrl}
                  controls
                  playsInline
                  preload="auto"
                  aria-label="Your personal reminder video"
                />
                {autoplayBlocked && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ width: '100%', marginTop: '6px' }}
                    onClick={() => {
                      setAutoplayBlocked(false)
                      void videoRef.current?.play().catch(() => undefined)
                    }}
                  >
                    ▶ Tap to play your personal video
                  </button>
                )}
              </div>
            ) : (
              <div
                className="notice notice-info"
                style={{ marginTop: '10px', marginBottom: '12px', padding: '12px 14px' }}
              >
                <p style={{ fontWeight: 600, marginBottom: '4px' }}>
                  🎥 Personal Video Reminder: Not recorded yet
                </p>
                <p className="small" style={{ marginBottom: '8px' }}>
                  You haven't recorded a personal video reminder yet. Having a message of your reasons to stay can be a grounding anchor.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => go('video')}
                  style={{ minHeight: '40px', padding: '6px 16px', fontSize: '0.88rem' }}
                >
                  📹 Record or upload my video now
                </button>
              </div>
            )}

            {plan && (plan.activities.length > 0 || plan.people.length > 0) && (
              <div className="notice notice-warn" style={{ marginTop: '8px', marginBottom: '12px', padding: '12px 14px' }}>
                <p style={{ fontWeight: 700, marginBottom: '6px' }}>🌱 From your Safety Plan:</p>
                {plan.activities.length > 0 && (
                  <p className="small" style={{ marginBottom: '4px' }}>
                    <strong>Things that help you settle:</strong> {plan.activities.join(' • ')}
                  </p>
                )}
                {plan.people.length > 0 && (
                  <p className="small" style={{ marginBottom: 0 }}>
                    <strong>Safe people & places:</strong> {plan.people.join(' • ')}
                  </p>
                )}
              </div>
            )}

            {livePos && (
              <div className="notice notice-info" style={{ marginTop: '8px', marginBottom: '10px', padding: '10px 14px' }}>
                <p className="small" style={{ margin: 0 }}>
                  📍 <strong>Live location active:</strong> {livePos.latitude.toFixed(5)}, {livePos.longitude.toFixed(5)} (±
                  {Math.round(livePos.accuracy)} m) — ready if you choose to notify a trusted contact.
                </p>
              </div>
            )}

            {contact && (
              <div style={{ marginTop: '10px', marginBottom: '12px' }}>
                <p className="small" style={{ fontWeight: 700, color: 'var(--navy)', marginBottom: '6px' }}>
                  🤝 Reach out to your trusted contact ({contact.name}):
                </p>
                <div className="row" style={{ marginTop: '4px' }}>
                  <a className="btn btn-primary" href={`tel:${contact.phone}`}>📞 Call {contact.name}</a>
                  <a
                    className="btn"
                    href={buildWhatsAppUrl(contact.phone, crisisShareText)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    💬 WhatsApp {contact.name}
                  </a>
                  <a className="btn" href={buildSmsUrl(contact.phone, crisisShareText)}>
                    📱 SMS {contact.name}
                  </a>
                </div>
              </div>
            )}

            <div className="row" style={{ marginTop: '8px' }}>
              <a className="btn btn-help" href="tel:112">📞 Call 112 (Emergency)</a>
              <a className="btn btn-primary" href="tel:14416">📞 Call Tele-MANAS (14416)</a>
              <button type="button" className="btn btn-ghost" onClick={() => go('emergency')}>
                More help & trusted contact
              </button>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {messages.length === 0 && (
        <div style={{ marginBottom: '14px' }}>
          <p className="small muted" style={{ marginBottom: '6px' }}>Not sure where to begin? Tap a starter:</p>
          <div className="chips-container">
            <button
              type="button"
              className="chip-btn"
              onClick={() => sendMessage("I'm feeling very overwhelmed today")}
            >
              🌿 I'm feeling overwhelmed today
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={() => sendMessage("Can we do a gentle breathing exercise together?")}
            >
              🌬️ Breathe with me
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={() => sendMessage("I need a reminder of hope and why life matters")}
            >
              💛 I need a reminder of hope
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={() => sendMessage("I just need a kind listening ear right now")}
            >
              ☕ Just need someone to listen
            </button>
          </div>
        </div>
      )}

      <div className="composer-dock">
        <form ref={formRef} className="composer" onSubmit={handleSubmit}>
          <label htmlFor="chat-input" className="sr-only">Your message</label>
          <textarea
            id="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Write whatever is on your mind…"
            rows={2}
            maxLength={2000}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                if (formRef.current && typeof formRef.current.requestSubmit === 'function') {
                  formRef.current.requestSubmit()
                } else {
                  void sendMessage(input)
                }
              }
            }}
          />
          <button className="btn btn-primary composer-send" type="submit" disabled={loading || !input.trim()}>
            Send
          </button>
        </form>
        <p className="muted small composer-note">
          Your messages are not saved by Amulya. They are sent to an AI service to write a reply.
        </p>
      </div>
    </section>
  )
}
