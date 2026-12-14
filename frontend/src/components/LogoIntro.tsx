import { useCallback, useEffect, useRef, useState } from 'react'
import type { Ref } from 'react'

export type IntroPhase = 'measuring' | 'entering' | 'spinning' | 'returning' | 'done'

export interface RectLike {
  left: number
  top: number
  width: number
  height: number
}

export interface ViewportSize {
  width: number
  height: number
}

export interface LogoTransform {
  dx: number
  dy: number
  scale: number
}

const ENTER_DURATION_MS = 950
const RETURN_DURATION_MS = 680

/** Computes the showcase logo size for the center of the viewport. */
export function getShowcaseSize(viewport: ViewportSize): number {
  const minSide = Math.min(viewport.width, viewport.height)
  return Math.max(156, Math.min(250, Math.round(minSide * 0.44)))
}

/** Computes the FLIP translate/scale needed to align a centered showcase box with a target rect. */
export function computeLogoTransform(
  targetRect: RectLike,
  viewport: ViewportSize,
  showcaseSize: number,
): LogoTransform {
  const safeSize = showcaseSize > 0 ? showcaseSize : 1
  const dx = targetRect.left + targetRect.width / 2 - viewport.width / 2
  const dy = targetRect.top + targetRect.height / 2 - viewport.height / 2
  const scale = targetRect.width / safeSize
  return { dx, dy, scale }
}

/** Extracts the current Y-axis flip angle in [0, 360) from a computed CSS transform string. */
export function readRotateYDegrees(transformValue: string): number {
  if (!transformValue || transformValue === 'none') return 0
  const match3d = transformValue.match(/^matrix3d\(([^)]+)\)$/)
  if (!match3d) return 0
  const parts = match3d[1].split(',').map((part) => Number.parseFloat(part.trim()))
  if (parts.length !== 16 || parts.some(Number.isNaN)) return 0
  // Column-major matrix3d: col1[0]=s*cos(theta), col3[0]=s*sin(theta)
  const angle = Math.atan2(parts[8], parts[0]) * (180 / Math.PI)
  return ((angle % 360) + 360) % 360
}

/** Picks the cleanest front-facing target angle (0 or 360) when settling back to origin. */
export function settleFlipAngle(currentDeg: number): number {
  const normalized = ((currentDeg % 360) + 360) % 360
  return normalized >= 120 ? 360 : 0
}

function formatStageTransform({ dx, dy, scale }: LogoTransform): string {
  return `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function findTargetLogo(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.hero-logo, .brand-logo')
}

interface AmulyaLogoCardProps {
  className?: string
  cardRef?: Ref<HTMLDivElement>
  compact?: boolean
}

/** Two-sided 3D logo card so front-and-back flips stay readable on both faces. */
export function AmulyaLogoCard({ className = '', cardRef, compact = false }: AmulyaLogoCardProps) {
  return (
    <div ref={cardRef} className={`logo-intro-card${className ? ` ${className}` : ''}`}>
      <div className="logo-intro-face logo-intro-face-front">
        <img
          src="/logo.png"
          alt="Amulya logo"
          decoding="sync"
          className="logo-intro-img"
        />
      </div>
      <div
        className={`logo-intro-face logo-intro-face-back${compact ? ' is-compact' : ''}`}
        aria-hidden="true"
      >
        <div className="logo-intro-back-sun" />
        <span className="logo-intro-back-title">AMULYA</span>
        <span className="logo-intro-back-tag">Every Life Is Priceless</span>
      </div>
    </div>
  )
}

interface LogoIntroProps {
  enabled?: boolean
}

/** Plays an opening logo entrance toward the screen, flips front-and-back, and returns to place on click. */
export function LogoIntro({ enabled = true }: LogoIntroProps) {
  const [phase, setPhase] = useState<IntroPhase>(() => {
    if (!enabled || typeof window === 'undefined' || prefersReducedMotion()) return 'done'
    return 'measuring'
  })
  const [showcaseSize, setShowcaseSize] = useState<number>(() => {
    if (typeof window === 'undefined') return 210
    return getShowcaseSize({ width: window.innerWidth, height: window.innerHeight })
  })

  const stageRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const targetRef = useRef<HTMLElement | null>(null)
  const phaseRef = useRef<IntroPhase>(phase)
  const enterTimerRef = useRef<number | undefined>(undefined)
  const returnTimerRef = useRef<number | undefined>(undefined)

  phaseRef.current = phase

  const restoreTargetVisibility = useCallback(() => {
    if (targetRef.current) {
      targetRef.current.classList.remove('logo-intro-target-hidden')
      targetRef.current = null
    }
    document.querySelectorAll('.logo-intro-target-hidden').forEach((el) => {
      el.classList.remove('logo-intro-target-hidden')
    })
  }, [])

  useEffect(() => {
    if (phase !== 'measuring') return

    const target = findTargetLogo()
    const stage = stageRef.current
    if (!target || !stage) {
      setPhase('done')
      return
    }

    targetRef.current = target
    target.classList.add('logo-intro-target-hidden')

    const viewport = { width: window.innerWidth, height: window.innerHeight }
    const size = getShowcaseSize(viewport)
    setShowcaseSize(size)

    const origin = computeLogoTransform(target.getBoundingClientRect(), viewport, size)
    stage.style.transition = 'none'
    stage.style.transform = formatStageTransform(origin)
    void stage.offsetWidth

    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        if (!stageRef.current) return
        stageRef.current.style.transition = `transform ${ENTER_DURATION_MS}ms cubic-bezier(0.16, 1.12, 0.3, 1)`
        stageRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)'
        setPhase('entering')

        enterTimerRef.current = window.setTimeout(() => {
          setPhase((current) => (current === 'entering' ? 'spinning' : current))
        }, ENTER_DURATION_MS)
      })
    })

    return () => {
      window.cancelAnimationFrame(raf1)
      window.cancelAnimationFrame(raf2)
    }
  }, [phase])

  const triggerReturn = useCallback(() => {
    const current = phaseRef.current
    if (current !== 'entering' && current !== 'spinning') return

    window.clearTimeout(enterTimerRef.current)
    setPhase('returning')

    const stage = stageRef.current
    const card = cardRef.current
    const latestTarget = findTargetLogo() ?? targetRef.current
    if (latestTarget && latestTarget !== targetRef.current) {
      targetRef.current?.classList.remove('logo-intro-target-hidden')
      targetRef.current = latestTarget
      latestTarget.classList.add('logo-intro-target-hidden')
    }

    if (!stage || !card || !latestTarget) {
      restoreTargetVisibility()
      setPhase('done')
      return
    }

    const currentDeg = readRotateYDegrees(window.getComputedStyle(card).transform)
    const currentStageTransform = window.getComputedStyle(stage).transform

    stage.style.transition = 'none'
    stage.style.transform = currentStageTransform === 'none' ? 'translate3d(0, 0, 0) scale(1)' : currentStageTransform

    card.classList.remove('is-flipping', 'is-arriving')
    card.style.transition = 'none'
    card.style.transform = `rotateY(${currentDeg.toFixed(2)}deg)`
    void stage.offsetWidth

    const viewport = { width: window.innerWidth, height: window.innerHeight }
    const dest = computeLogoTransform(latestTarget.getBoundingClientRect(), viewport, showcaseSize)
    const targetDeg = settleFlipAngle(currentDeg)

    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        if (!stageRef.current || !cardRef.current) return
        const easing = `${RETURN_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
        stageRef.current.style.transition = `transform ${easing}`
        stageRef.current.style.transform = formatStageTransform(dest)

        cardRef.current.style.transition = `transform ${easing}`
        cardRef.current.style.transform = `rotateY(${targetDeg}deg)`

        returnTimerRef.current = window.setTimeout(() => {
          restoreTargetVisibility()
          setPhase('done')
        }, RETURN_DURATION_MS)
      })
    })
    void raf1
    void raf2
  }, [restoreTargetVisibility, showcaseSize])

  useEffect(() => {
    if (phase !== 'entering' && phase !== 'spinning') return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        triggerReturn()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, triggerReturn])

  useEffect(() => {
    return () => {
      window.clearTimeout(enterTimerRef.current)
      window.clearTimeout(returnTimerRef.current)
      restoreTargetVisibility()
    }
  }, [restoreTargetVisibility])

  if (phase === 'done') return null

  return (
    <div
      className={`logo-intro-overlay is-${phase}`}
      onClick={triggerReturn}
      role="presentation"
    >
      <div className="logo-intro-ring logo-intro-ring-a" aria-hidden="true" />
      <div className="logo-intro-ring logo-intro-ring-b" aria-hidden="true" />

      <div
        ref={stageRef}
        className="logo-intro-stage"
        style={{ width: `${showcaseSize}px`, height: `${showcaseSize}px` }}
      >
        <div className="logo-intro-glow" aria-hidden="true" />
        <AmulyaLogoCard
          cardRef={cardRef}
          className={`${phase === 'entering' ? 'is-arriving' : ''}${phase === 'spinning' ? ' is-flipping' : ''}`.trim()}
        />
      </div>

      <p className="logo-intro-hint">Click anywhere to enter</p>
    </div>
  )
}
