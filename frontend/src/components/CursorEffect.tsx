import { useEffect, useRef, useState } from 'react'

export type CursorMode = 'default' | 'interactive' | 'help' | 'text'

interface ClosestCapable {
  closest(selector: string): unknown
}

function hasClosest(target: unknown): target is ClosestCapable {
  return typeof target === 'object' && target !== null && 'closest' in target && typeof target.closest === 'function'
}

/** Classifies the hovered element so the cursor circle adapts to context. */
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

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

interface ParticleNode {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  useGold: boolean
}

/** Portfolio-inspired fluid backdrop, interactive particles, scroll reveals, and small crisp cursor circle in Amulya's original colors. */
export function CursorEffect() {
  const [enabled, setEnabled] = useState(canUseHoverCursor)
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion)
  const auraRef = useRef<HTMLDivElement>(null)
  const backdropGlowRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const pointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)')
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => {
      setEnabled(pointerQuery.matches && !motionQuery.matches)
      setReducedMotion(motionQuery.matches)
    }

    sync()
    pointerQuery.addEventListener('change', sync)
    motionQuery.addEventListener('change', sync)
    return () => {
      pointerQuery.removeEventListener('change', sync)
      motionQuery.removeEventListener('change', sync)
    }
  }, [])

  // Portfolio-style ScrollReveal for cards & tiles as you scroll down
  useEffect(() => {
    if (reducedMotion || typeof IntersectionObserver === 'undefined') return

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed')
            io.unobserve(entry.target)
          }
        }
      },
      { rootMargin: '0px 0px -40px 0px', threshold: 0.05 }
    )

    const registerElements = () => {
      const items = document.querySelectorAll<HTMLElement>('.card:not(.crisis-card), .tile')
      items.forEach((el) => {
        if (el.dataset.revealBound === 'true') return
        el.dataset.revealBound = 'true'
        const rect = el.getBoundingClientRect()
        if (rect.top < window.innerHeight * 0.95) {
          el.classList.add('is-revealed')
        } else {
          el.classList.add('reveal-pending')
          io.observe(el)
        }
      })
    }

    registerElements()
    const mo = new MutationObserver(() => registerElements())
    mo.observe(document.body, { childList: true, subtree: true })

    return () => {
      io.disconnect()
      mo.disconnect()
    }
  }, [reducedMotion])

  // Lightweight 2D ambient particle field (Amulya teal & warm gold)
  useEffect(() => {
    if (reducedMotion) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    let width = window.innerWidth
    let height = window.innerHeight
    let nodes: ParticleNode[] = []
    const pointer = { x: -9999, y: -9999, active: false }

    const setup = () => {
      width = window.innerWidth
      height = window.innerHeight
      const isMobile = width < 768
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)

      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const count = isMobile ? 20 : 40
      const speedScale = isMobile ? 0.25 : 0.36

      nodes = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * speedScale,
        vy: (Math.random() - 0.5) * speedScale,
        radius: 1.2 + Math.random() * 1.4,
        useGold: idx % 3 === 0,
      }))
    }

    const maxLinkDist = 115

    const tick = () => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(tick)
        return
      }

      ctx.clearRect(0, 0, width, height)

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i]
        a.x += a.vx
        a.y += a.vy

        if (a.x < 0 || a.x > width) a.vx *= -1
        if (a.y < 0 || a.y > height) a.vy *= -1

        if (pointer.active) {
          const dx = a.x - pointer.x
          const dy = a.y - pointer.y
          const dist = Math.hypot(dx, dy)
          if (dist < 125 && dist > 1) {
            const push = (1 - dist / 125) * 0.42
            a.x += (dx / dist) * push
            a.y += (dy / dist) * push
          }
        }

        ctx.beginPath()
        ctx.arc(a.x, a.y, a.radius, 0, Math.PI * 2)
        ctx.fillStyle = a.useGold ? 'rgba(217, 119, 6, 0.28)' : 'rgba(13, 123, 119, 0.30)'
        ctx.fill()

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j]
          const dist = Math.hypot(a.x - b.x, a.y - b.y)
          if (dist < maxLinkDist) {
            const alpha = (1 - dist / maxLinkDist) * 0.13
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.strokeStyle = `rgba(20, 184, 166, ${alpha.toFixed(3)})`
            ctx.lineWidth = 0.75
            ctx.stroke()
          }
        }
      }

      rafId = window.requestAnimationFrame(tick)
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      pointer.x = e.clientX
      pointer.y = e.clientY
      pointer.active = true
    }

    const onPointerLeave = () => {
      pointer.active = false
    }

    let resizeTimer: number | undefined
    const onResize = () => {
      if (Math.abs(window.innerWidth - width) < 16 && Math.abs(window.innerHeight - height) < 120) return
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(setup, 200)
    }

    setup()
    rafId = window.requestAnimationFrame(tick)

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('mouseleave', onPointerLeave)
    window.addEventListener('resize', onResize)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.clearTimeout(resizeTimer)
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('mouseleave', onPointerLeave)
      window.removeEventListener('resize', onResize)
    }
  }, [reducedMotion])

  // Fine-pointer cursor circle + subtle surface & backdrop spotlight
  useEffect(() => {
    if (!enabled) return

    let targetX = -14
    let targetY = -14
    let auraX = -14
    let auraY = -14
    let visible = false
    let rafId = 0

    const setAuraState = (mode: CursorMode, isVisible: boolean) => {
      if (auraRef.current) {
        auraRef.current.dataset.mode = mode
        auraRef.current.dataset.visible = isVisible ? 'true' : 'false'
      }
      if (backdropGlowRef.current) {
        backdropGlowRef.current.style.opacity = isVisible ? '1' : '0'
      }
    }

    const tick = () => {
      auraX += (targetX - auraX) * 0.2
      auraY += (targetY - auraY) * 0.2

      if (auraRef.current) {
        auraRef.current.style.transform = `translate3d(${auraX.toFixed(1)}px, ${auraY.toFixed(1)}px, 0)`
      }
      if (backdropGlowRef.current) {
        backdropGlowRef.current.style.setProperty('--cursor-x', `${auraX.toFixed(1)}px`)
        backdropGlowRef.current.style.setProperty('--cursor-y', `${auraY.toFixed(1)}px`)
      }

      const settled = Math.abs(targetX - auraX) < 0.2 && Math.abs(targetY - auraY) < 0.2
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

  return (
    <>
      <div className="ambient-backdrop" aria-hidden="true">
        <div className="matrix-grid-surface" />
        <div className="ambient-radial" />
        <div className="fluid-orb fluid-orb-a" />
        <div className="fluid-orb fluid-orb-b" />
        {enabled && <div ref={backdropGlowRef} className="backdrop-cursor-glow" />}
      </div>
      {!reducedMotion && <canvas ref={canvasRef} className="particle-canvas" aria-hidden="true" />}
      {enabled && (
        <div className="cursor-layer" aria-hidden="true">
          <div ref={auraRef} className="cursor-aura" data-visible="false" data-mode="default" />
        </div>
      )}
    </>
  )
}
