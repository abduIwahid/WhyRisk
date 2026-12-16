"use client"

import { useEffect, useRef } from "react"

/**
 * Background dot grid that answers the mouse (Wadi, 16 Dec 2026):
 * dots near the cursor are pushed away and glow brighter/bigger,
 * then spring back with a smooth lerp — the Soda/Laocoon dust
 * force-field, kept light. Replaces the static CSS .dot-drift layer
 * on landing surfaces.
 *
 * Guardrails: desktop fine-pointer only for the physics; touch and
 * prefers-reduced-motion get one static draw (same look as the old
 * CSS grid). Canvas is pointer-events-none, DPR capped, rAF runs
 * only while the pointer is near or dots are still settling, and
 * an IntersectionObserver pauses it off-screen.
 */

const SPACING = 24
const RADIUS = 150
const MAX_PUSH = 14
const LERP = 0.12

type Dot = { x: number; y: number; ox: number; oy: number }

export function MouseDots({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const finePointer = window.matchMedia("(pointer: fine)").matches
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const interactive = finePointer && !reduced

    let dots: Dot[] = []
    let width = 0
    let height = 0
    let pointerX = -9999
    let pointerY = -9999
    let raf = 0
    let running = false
    let visible = true

    const build = () => {
      const rect = canvas.getBoundingClientRect()
      width = rect.width
      height = rect.height
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      dots = []
      for (let y = SPACING / 2; y < height; y += SPACING) {
        for (let x = SPACING / 2; x < width; x += SPACING) {
          dots.push({ x, y, ox: 0, oy: 0 })
        }
      }
    }

    const draw = () => {
      ctx.clearRect(0, 0, width, height)
      let settling = false
      for (const dot of dots) {
        let targetX = 0
        let targetY = 0
        let glow = 0
        if (interactive) {
          const dx = dot.x - pointerX
          const dy = dot.y - pointerY
          const dist = Math.hypot(dx, dy)
          if (dist < RADIUS && dist > 0.001) {
            const force = 1 - dist / RADIUS
            const push = force * force * MAX_PUSH
            targetX = (dx / dist) * push
            targetY = (dy / dist) * push
            glow = force
          }
        }
        dot.ox += (targetX - dot.ox) * LERP
        dot.oy += (targetY - dot.oy) * LERP
        if (Math.abs(targetX - dot.ox) > 0.05 || Math.abs(targetY - dot.oy) > 0.05) {
          settling = true
        }
        const r = 1 + glow * 1.6
        const alpha = 0.1 + glow * 0.55
        // Brand blue at rest, accent teal at full glow.
        const cr = Math.round(5 + (0 - 5) * glow)
        const cg = Math.round(102 + (168 - 102) * glow)
        const cb = Math.round(141 + (150 - 141) * glow)
        ctx.beginPath()
        ctx.arc(dot.x + dot.ox, dot.y + dot.oy, r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`
        ctx.fill()
      }
      return settling
    }

    const tick = () => {
      const settling = draw()
      const pointerNear =
        pointerX > -RADIUS && pointerX < width + RADIUS &&
        pointerY > -RADIUS && pointerY < height + RADIUS
      if (visible && (settling || pointerNear)) {
        raf = requestAnimationFrame(tick)
      } else {
        running = false
      }
    }

    const start = () => {
      if (!running && visible) {
        running = true
        raf = requestAnimationFrame(tick)
      }
    }

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      pointerX = event.clientX - rect.left
      pointerY = event.clientY - rect.top
      start()
    }
    const onPointerLeave = () => {
      pointerX = -9999
      pointerY = -9999
      start()
    }

    build()
    draw()

    const resizeObserver = new ResizeObserver(() => {
      build()
      draw()
    })
    resizeObserver.observe(canvas)

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true
        if (visible) start()
      },
      { rootMargin: "80px" },
    )
    intersectionObserver.observe(canvas)

    if (interactive) {
      window.addEventListener("pointermove", onPointerMove, { passive: true })
      document.documentElement.addEventListener("pointerleave", onPointerLeave)
    }

    return () => {
      cancelAnimationFrame(raf)
      resizeObserver.disconnect()
      intersectionObserver.disconnect()
      window.removeEventListener("pointermove", onPointerMove)
      document.documentElement.removeEventListener("pointerleave", onPointerLeave)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  )
}
