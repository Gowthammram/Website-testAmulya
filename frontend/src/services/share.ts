const TRACK_KEY = 'amulya.liveTrackToken'

export function buildTrackUrl(token: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return `${origin}/#/track/${token}`
}

/** Builds a WhatsApp click-to-chat URL with pre-filled alert/location text. */
export function buildWhatsAppUrl(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '')
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

/** Builds a native SMS URL with pre-filled alert/location text. */
export function buildSmsUrl(phone: string, text: string): string {
  const cleaned = phone.replace(/[\s\-()]/g, '')
  return `sms:${cleaned}?body=${encodeURIComponent(text)}`
}

export function getActiveTrackToken(): string | null {
  try {
    return sessionStorage.getItem(TRACK_KEY)
  } catch {
    return null
  }
}

export function setActiveTrackToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(TRACK_KEY, token)
    else sessionStorage.removeItem(TRACK_KEY)
  } catch {
    /* ignore storage errors */
  }
}
