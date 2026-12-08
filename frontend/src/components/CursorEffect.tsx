import { useEffect, useRef, useState } from 'react'

export type CursorMode = 'default' | 'interactive' | 'help' | 'text'

interface ClosestCapable {
  closest(selector: string): unknown
}

function hasClosest(target: unknown): target is ClosestCapable {
  return typeof target === 'object' && target !== null && 'closest' in target && typeof target.closest === 'function'
}

/** Classifies the hovered or touched element so the glow adapts to context. */
export function classifyCursorTarget(target: unknown): CursorMode {
  if (!hasClosest(target)) return 'default'
  if (target.closest('.btn-help')) return 'help'
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return 'text'
  if (target.closest('a, button, .tile, .chip-btn, label.check, [role="button"]')) return 'interactive'
  return 'default'
}

function canUseGlowEffect(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Smooth morning-light hovering & touch glow with surface spotlight for desktop and mobile. */
export function CursorEffect() {
  const [enabled, setEnabled] = useState(canUseGlowEffect)
  const auraRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setEnabled(!motionQuery.matches)

    sync()
    motionQuery.addEventListener('change', sync)
    return () => {
      motionQuery.removeEventListener('change', sync)
    }
  }, [])

  useEffect(() => {
    if (!enabled) return

    let targetX = -160
    let targetY = -160
    let auraX = -160
    let auraY = -160
    let visible = false
    let rafId = 0
    let touchHideTimer: number | null = null
    let touchedSpot: HTMLElement | null = null

    const clearTouchHideTimer = () => {
      if (touchHideTimer !== null) {
        window.clearTimeout(touchHideTimer)
        touchHideTimer = null
      }
    }

    const clearTouchedSpot = () => {
      if (touchedSpot) {
        touchedSpot.classList.remove('is-touched')
        touchedSpot = null
      }
    }

    const setAuraState = (mode: CursorMode, isVisible: boolean) => {
      if (!auraRef.current) return
      auraRef.current.dataset.mode = mode
      auraRef.current.dataset.visible = isVisible ? 'true' : 'false'
    }

    const updateSpotlight = (target: unknown, clientX: number, clientY: number, isTouch: boolean) => {
      if (!hasClosest(target)) return
      const spot = target.closest('.tile, .hope-banner, .card') as HTMLElement | null
      if (isTouch && spot !== touchedSpot) {
        clearTouchedSpot()
      }
      if (!spot) return
      const rect = spot.getBoundingClientRect()
      spot.style.setProperty('--spot-x', `${(clientX - rect.left).toFixed(1)}px`)
      spot.style.setProperty('--spot-y', `${(clientY - rect.top).toFixed(1)}px`)
      if (isTouch) {
        spot.classList.add('is-touched')
        touchedSpot = spot
      }
    }

    const tick = () => {
      auraX += (targetX - auraX) * 0.22
      auraY += (targetY - auraY) * 0.22

      if (auraRef.current) {
        auraRef.current.style.transform = `translate3d(${auraX.toFixed(1)}px, ${auraY.toFixed(1)}px, 0)`
      }

      const settled = Math.abs(targetX - auraX) < 0.25 && Math.abs(targetY - auraY) < 0.25
      if (visible && !settled) {
        rafId = window.requestAnimationFrame(tick)
      } else {
        rafId = 0
      }
    }

    const startLoop = () => {
      if (!rafId) rafId = window.requestAnimationFrame(tick)
    }

    const moveTo = (x: number, y: number, target: unknown, isTouch: boolean) => {
      clearTouchHideTimer()
      targetX = x
      targetY = y
      if (!visible || isTouch) {
        auraX = targetX
        auraY = targetY
        if (auraRef.current) {
          auraRef.current.style.transform = `translate3d(${auraX.toFixed(1)}px, ${auraY.toFixed(1)}px, 0)`
        }
      }
      visible = true
      setAuraState(classifyCursorTarget(target), true)
      updateSpotlight(target, x, y, isTouch)
      startLoop()
    }

    const onPointerMove = (e: PointerEvent) => {
      const isTouch = e.pointerType === 'touch'
      moveTo(e.clientX, e.clientY, e.target, isTouch)
    }

    const onPointerDown = (e: PointerEvent) => {
      const isTouch = e.pointerType === 'touch'
      if (!isTouch) return
      moveTo(e.clientX, e.clientY, e.target, true)
    }

    const onPointerUpOrCancel = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      clearTouchHideTimer()
      touchHideTimer = window.setTimeout(() => {
        visible = false
        setAuraState('default', false)
        clearTouchedSpot()
      }, 420)
    }

    const onLeave = () => {
      clearTouchHideTimer()
      visible = false
      setAuraState('default', false)
      clearTouchedSpot()
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('pointerup', onPointerUpOrCancel, { passive: true })
    window.addEventListener('pointercancel', onPointerUpOrCancel, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)

    return () => {
      clearTouchHideTimer()
      clearTouchedSpot()
      if (rafId) window.cancelAnimationFrame(rafId)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUpOrCancel)
      window.removeEventListener('pointercancel', onPointerUpOrCancel)
      document.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
    }
  }, [enabled])

  if (!enabled) return null

  return (
    <div className="cursor-layer" aria-hidden="true">
      <div ref={auraRef} className="cursor-aura" data-visible="false" data-mode="default" />
    </div>
  )
}
