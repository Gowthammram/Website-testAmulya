import { beforeEach, describe, expect, it } from 'vitest'
import { LOCAL_THOUGHTS, getSeenThoughts, pickUnseenLocalThought } from './thoughts'

function createMemoryStorage() {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
  }
}

describe('non-repeating thoughts selector', () => {
  beforeEach(() => {
    ;(globalThis as { localStorage?: unknown }).localStorage = createMemoryStorage()
  })

  it('cycles through the entire pool before repeating any thought', () => {
    const picked: string[] = []
    for (let i = 0; i < LOCAL_THOUGHTS.length; i++) {
      picked.push(pickUnseenLocalThought())
    }
    expect(new Set(picked).size).toBe(LOCAL_THOUGHTS.length)
    expect(getSeenThoughts().length).toBe(LOCAL_THOUGHTS.length)
  })

  it('does not repeat the most recent thoughts when pool wraps around', () => {
    const picked: string[] = []
    for (let i = 0; i < LOCAL_THOUGHTS.length + 5; i++) {
      const next = pickUnseenLocalThought()
      if (picked.length > 0) {
        expect(next).not.toBe(picked[picked.length - 1])
      }
      picked.push(next)
    }
  })
})
