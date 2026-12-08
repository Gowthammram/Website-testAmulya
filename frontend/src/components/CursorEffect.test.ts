import { describe, expect, it } from 'vitest'
import { classifyCursorTarget } from './CursorEffect'

function fakeTarget(matchedSelectors: string[]) {
  return {
    closest(selector: string) {
      return selector
        .split(',')
        .map((s) => s.trim())
        .some((s) => matchedSelectors.includes(s))
        ? {}
        : null
    },
  }
}

describe('classifyCursorTarget', () => {
  it('detects emergency help button before generic interactive elements', () => {
    expect(classifyCursorTarget(fakeTarget(['.btn-help', 'button']))).toBe('help')
  })

  it('detects text inputs, interactive controls, and neutral surfaces', () => {
    expect(classifyCursorTarget(fakeTarget(['textarea']))).toBe('text')
    expect(classifyCursorTarget(fakeTarget(['.tile']))).toBe('interactive')
    expect(classifyCursorTarget(fakeTarget(['a']))).toBe('interactive')
    expect(classifyCursorTarget(fakeTarget(['div']))).toBe('default')
    expect(classifyCursorTarget(null)).toBe('default')
  })
})
