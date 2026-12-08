const SEEN_KEY = 'amulya.seenThoughts'
const NEXT_KEY = 'amulya.nextThought'
const MAX_SEEN = 35

export const LOCAL_THOUGHTS = [
  'The world is brighter and richer with you in it.',
  'You have survived 100% of your hardest days so far. Tomorrow needs you.',
  'There are people you have not met yet and moments of joy you have not lived yet.',
  'You do not have to carry the whole future right now—just this single gentle breath.',
  'Your life has quiet, immense worth, exactly as you are right now.',
  'Even the darkest night always ends, and the morning sun always rises.',
  'Resting is not giving up; it is how your mind and body gather strength again.',
  'You are allowed to take today one small, steady hour at a time.',
  'A heavy feeling is a weather pattern passing through, not a permanent home.',
  'Someone out there is glad you exist, even on days you feel invisible.',
  'Small kindnesses to yourself—a sip of water, a deep breath—count more than you think.',
  'You do not need all the answers tonight; staying here until morning is enough.',
  'Healing rarely moves in a straight line, and every quiet pause still counts.',
  'Your story still has chapters waiting that your current pain cannot imagine yet.',
  'Letting someone else hold a corner of your burden makes you brave, not weak.',
  'The weight you feel right now is real, and so is your ability to outlast it.',
  'Not every thought that hurts is telling you the truth about your worth.',
  'Even a tiny step—opening a curtain, stretching your shoulders—changes the moment.',
  'You deserve the same gentleness you would offer a tired friend.',
  'Just being here right now is already something worth honoring.',
  'Tomorrow can bring a gentler conversation, a softer light, a little more room to breathe.',
  'You do not have to fix everything today to deserve peace tonight.',
  'There is quiet courage in asking for company when things feel too loud.',
  'Notice the ground beneath your feet; right here, right now, you are safe to pause.',
  'Good things often grow quietly long before we can see them above the surface.',
  'Your feelings are asking for care, not judgment.',
  'One honest message to someone you trust can turn an overwhelming night around.',
  'May you meet yourself with patience today—you are doing the best you can with what you have.',
  'Light does not have to fill the whole sky to show you the next step.',
  'You matter far beyond what you produce, achieve, or explain to anyone.',
]

export function getSeenThoughts(): string[] {
  try {
    const raw = localStorage.getItem(SEEN_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function recordSeenThought(thought: string): string[] {
  const clean = thought.trim()
  if (!clean) return getSeenThoughts()
  const existing = getSeenThoughts().filter((item) => item.toLowerCase() !== clean.toLowerCase())
  const updated = [...existing, clean].slice(-MAX_SEEN)
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(updated))
  } catch {
    /* ignore storage errors */
  }
  return updated
}

export function popPrefetchedThought(): string | null {
  try {
    const value = localStorage.getItem(NEXT_KEY)
    if (value) {
      localStorage.removeItem(NEXT_KEY)
      return value.trim() || null
    }
  } catch {
    /* ignore */
  }
  return null
}

export function savePrefetchedThought(thought: string): void {
  const clean = thought.trim()
  if (!clean) return
  try {
    localStorage.setItem(NEXT_KEY, clean)
  } catch {
    /* ignore */
  }
}

/**
 * Picks a thought from the local pool that hasn't been shown recently,
 * avoiding immediate repeats even after the full pool cycles.
 */
export function pickUnseenLocalThought(extraExclude: string[] = []): string {
  const seen = getSeenThoughts()
  const excluded = new Set([...seen, ...extraExclude].map((t) => t.trim().toLowerCase()))
  let pool = LOCAL_THOUGHTS.filter((t) => !excluded.has(t.toLowerCase()))

  if (pool.length === 0) {
    const recent = new Set([...seen.slice(-3), ...extraExclude].map((t) => t.trim().toLowerCase()))
    pool = LOCAL_THOUGHTS.filter((t) => !recent.has(t.toLowerCase()))
  }
  if (pool.length === 0) pool = LOCAL_THOUGHTS

  const choice = pool[Math.floor(Math.random() * pool.length)]
  recordSeenThought(choice)
  return choice
}
