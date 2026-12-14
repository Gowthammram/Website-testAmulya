import { describe, expect, it } from 'vitest'
import {
  computeLogoTransform,
  getShowcaseSize,
  readRotateYDegrees,
  settleFlipAngle,
} from './LogoIntro'

describe('LogoIntro geometry helpers', () => {
  it('clamps showcase size cleanly across small and large viewports', () => {
    expect(getShowcaseSize({ width: 320, height: 568 })).toBe(156)
    expect(getShowcaseSize({ width: 500, height: 800 })).toBe(220)
    expect(getShowcaseSize({ width: 1440, height: 900 })).toBe(250)
  })

  it('computes FLIP offset and scale from centered showcase to target logo rect', () => {
    const result = computeLogoTransform(
      { left: 20, top: 20, width: 28, height: 28 },
      { width: 1000, height: 800 },
      200,
    )
    expect(result.dx).toBe(34 - 500)
    expect(result.dy).toBe(34 - 400)
    expect(result.scale).toBeCloseTo(0.14)
  })

  it('extracts Y-axis flip degrees from matrix3d and chooses front-facing settle angle', () => {
    expect(readRotateYDegrees('none')).toBe(0)
    expect(readRotateYDegrees('matrix(1, 0, 0, 1, 0, 0)')).toBe(0)
    // rotateY(90deg) -> col1[0]=0, col3[0]=1
    expect(readRotateYDegrees('matrix3d(0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)')).toBeCloseTo(90)
    // rotateY(180deg) -> col1[0]=-1, col3[0]=0
    expect(readRotateYDegrees('matrix3d(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1)')).toBeCloseTo(180)
    // rotateY(270deg) -> col1[0]=0, col3[0]=-1
    expect(readRotateYDegrees('matrix3d(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1)')).toBeCloseTo(270)

    expect(settleFlipAngle(40)).toBe(0)
    expect(settleFlipAngle(180)).toBe(360)
    expect(settleFlipAngle(290)).toBe(360)
  })
})
