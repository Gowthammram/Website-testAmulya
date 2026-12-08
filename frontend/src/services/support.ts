import type { Resource } from '../types'

/**
 * Used when the backend cannot be reached, so emergency numbers are ALWAYS on screen.
 * VERIFY these numbers before any real release.
 */
export const FALLBACK_RESOURCES: Resource[] = [
  {
    id: 'emergency-112',
    name: 'India emergency number',
    number: '112',
    description: 'For immediate danger to life. Connects to police, ambulance and fire services.',
    verified: false,
  },
  {
    id: 'tele-manas',
    name: 'Tele-MANAS',
    number: '14416',
    description: 'Free mental-health support line run by the Government of India.',
    verified: false,
  },
]

export const LOCAL_FALLBACK_REPLY =
  "I'm having trouble reaching the AI service right now, but I'm still here with you. " +
  "If you'd like to keep talking, tell me what's on your mind—or if you're in danger, please call 112 or Tele-MANAS (14416)."

/** Generates a warm, natural offline reply if the backend is temporarily unreachable. */
export function buildLocalSupportReply(message: string): string {
  const msg = message.trim().toLowerCase()
  if (/^(hi|hey|hello|good morning|good afternoon|good evening)\b/.test(msg)) {
    return "Hey! I'm glad you're here. How are you feeling today?"
  }
  if (/\b(how are you|how's it going|how do you do)\b/.test(msg)) {
    return "I'm doing well, thanks for asking! How are you holding up today?"
  }
  if (/\b(thank|thanks|better|doing well|i'm fine|i am fine)\b/.test(msg)) {
    return "I'm glad to hear that. I'm always here whenever you feel like talking."
  }
  if (/\b(stress|stressed|overwhelm|tired|exhausted|burnout|pressure|exam|work)\b/.test(msg)) {
    return "That sounds like a lot to carry at once. Take a beat—what part of it is weighing on you most right now?"
  }
  if (/\b(anxious|anxiety|panic|scared|worry|worried|nervous)\b/.test(msg)) {
    return "Anxiety can feel overwhelming. Let's pause together—breathe in slowly for 4 counts and out for 6. Want to tell me what's making you uneasy?"
  }
  if (/\b(sad|cry|crying|depressed|lonely|alone|hurt|pain|down)\b/.test(msg)) {
    return "I'm really sorry things feel heavy right now. You don't have to bottle it up here—what's been going on?"
  }
  if (/\b(breathe|breathing|ground|grounding|calm|relax)\b/.test(msg)) {
    return "Let's take one slow breath together: in for 4 counts, hold for 4, and a long gentle exhale for 6. How does your body feel right now?"
  }
  return LOCAL_FALLBACK_REPLY
}
