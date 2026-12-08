import { useEffect, useRef, useState } from 'react'

export type CursorMode = 'default' | 'interactive' | 'help' | 'text'

interface ClosestCapable {
  closest(selector: string): unknown
}

function hasClosest(target: unknown): target is ClosestCapable {
  return typeof target === 'object' && target !== null && 'closest' in target && typeof target.closest === 'function'
}

/** Classifies the hovered element so the hovering glow adapts to context. */
export function classifyCursorTarget(target: unknown): CursorMode {
  if (!hasClosest(target)) return 'default'
  if (target.closest('.btn-help')) return 'help'
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return 'text'
  if (target.closest('a, button, .tile, .chip-btn, label.check, [role="button"]')) return 'interactive'
  return 'default'
}

function canUseHoverCursor(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return (
    window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/** Smooth morning-light hovering glow and surface spotlight for fine-pointer devices. */
export function CursorEffect() {
  const [enabled, setEnabled] = useState(canUseHoverCursor)
  const auraRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const pointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)')
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setEnabled(pointerQuery.matches && !motionQuery.matches)

    sync()
    pointerQuery.addEventListener('change', sync)
    motionQuery.addEventListener('change', sync)
    return () => {
      pointerQuery.removeEventListener('change', sync)
      motionQuery.removeEventListener('change', sync)
    }
  }, [])

  useEffect(() => {
    if (!enabled) return

    let targetX = -150
    let targetY = -150
    let auraX = -150
    let auraY = -150
    let visible = false
    let rafId = 0

    const setAuraState = (mode: CursorMode, isVisible: boolean) => {
      if (!auraRef.current) return
      auraRef.current.dataset.mode = mode
      auraRef.current.dataset.visible = isVisible ? 'true' : 'false'
    }

    const tick = () => {
      auraX += (targetX - auraX) * 0.14
      auraY += (targetY - auraY) * 0.14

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

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return

      targetX = e.clientX
      targetY = e.clientY
      if (!visible) {
        auraX = targetX
        auraY = targetY
        visible = true
      }

      setAuraState(classifyCursorTarget(e.target), true)

      if (hasClosest(e.target)) {
        const spot = e.target.closest('.tile, .hope-banner, .card') as HTMLElement | null
        if (spot) {
          const rect = spot.getBoundingClientRect()
          spot.style.setProperty('--spot-x', `${(e.clientX - rect.left).toFixed(1)}px`)
          spot.style.setProperty('--spot-y', `${(e.clientY - rect.top).toFixed(1)}px`)
        }
      }

      startLoop()
    }

    const onLeave = () => {
      visible = false
      setAuraState('default', false)
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') onLeave()
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerdown', onPointerDown)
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
