"use client"

import { useEffect, useRef } from "react"

/**
 * HeroScene: the landing hero's 3D layer (16 Dec 2026 round).
 *
 * A field of health-indicator points in 3D space with an ECG pulse
 * ribbon flowing through it, projected onto a 2D canvas. This is a
 * deliberate lightweight scene instead of a Three.js bundle: the
 * landing already ships ~710KB of JS, and the audit budget for 3D
 * was <120KB gzip added. This component adds a few KB, lazy-loaded
 * with next/dynamic (ssr: false) from LandingHero, so first paint
 * and SSR content never wait for it. The static dot grid behind it
 * is the fallback surface and stays visible if the canvas never runs.
 *
 * Guardrails (audit 02, section 3):
 * - devicePixelRatio capped at 1.5 (1.25 under 768px)
 * - IntersectionObserver pauses the loop when the hero is off-screen
 * - visibilitychange pauses it when the tab is hidden
 * - prefers-reduced-motion, save-data, or <=2 hardware threads:
 *   one static frame, no animation loop
 * - no WebGL/canvas context: renders nothing, dot grid remains
 * - decorative only: aria-hidden, pointer-events-none, and a uniform
 *   scrim sits between the scene and the hero text (worst-crop rule)
 */

type Point = { x: number; y: number; z: number; s: number }

function ecg(t: number): number {
  // One heartbeat period: flat, small bump, sharp QRS spike, recovery.
  const p = ((t % 1) + 1) % 1
  if (p < 0.12) return Math.sin((p / 0.12) * Math.PI) * 0.08
  if (p < 0.2) return 0
  if (p < 0.24) return -0.14 * ((p - 0.2) / 0.04)
  if (p < 0.3) return -0.14 + 1.14 * ((p - 0.24) / 0.06)
  if (p < 0.36) return 1 - 1.22 * ((p - 0.3) / 0.06)
  if (p < 0.44) return -0.22 + 0.22 * ((p - 0.36) / 0.08)
  if (p < 0.62) return Math.sin(((p - 0.44) / 0.18) * Math.PI) * 0.16
  return 0
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

export default function HeroScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const saveData = Boolean(
      (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
    )
    const lowPower = (navigator.hardwareConcurrency || 4) <= 2
    const staticOnly = reduced || saveData || lowPower

    const mobile = window.innerWidth < 768
    const count = mobile ? 200 : 420
    const points: Point[] = Array.from({ length: count }, (_, i) => {
      // Deterministic pseudo-random field: same scene every load.
      const seed = Math.sin(i * 127.1 + 311.7) * 43758.5453
      const r = (n: number) => {
        const v = Math.sin(seed + n * 74.7) * 24634.6345
        return v - Math.floor(v)
      }
      return {
        x: r(1) * 3 - 1.5,
        y: r(2) * 1.5 - 0.75,
        z: r(3) * 2 - 1,
        s: 0.7 + r(4) * 1.6,
      }
    })

    let width = 0
    let height = 0
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, rect.width < 768 ? 1.25 : 1.5)
      width = rect.width
      height = rect.height
      canvas.width = Math.max(1, Math.round(rect.width * dpr))
      canvas.height = Math.max(1, Math.round(rect.height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()

    const project = (x: number, y: number, z: number, rotY: number, rotX: number) => {
      const cy = Math.cos(rotY)
      const sy = Math.sin(rotY)
      const cx = Math.cos(rotX)
      const sx = Math.sin(rotX)
      const x1 = x * cy - z * sy
      const z1 = x * sy + z * cy
      const y1 = y * cx - z1 * sx
      const z2 = y * sx + z1 * cx
      const scale = Math.min(width, height * 1.6) * 0.42
      const persp = 2.6 / (2.6 + z2)
      return {
        px: width / 2 + x1 * scale * persp,
        py: height * 0.46 - y1 * scale * persp,
        persp,
        z: z2,
      }
    }

    const draw = (time: number) => {
      if (!width || !height) return
      ctx.clearRect(0, 0, width, height)
      const scrollT = Math.min(1, Math.max(0, window.scrollY / Math.max(1, height)))
      const rotY = time * 0.00004 + scrollT * 0.55
      const rotX = 0.18 + scrollT * 0.22
      // Ribbon colour shifts accent turquoise -> primary teal as the visitor scrolls.
      const cr = Math.round(lerp(0, 5, scrollT))
      const cg = Math.round(lerp(168, 102, scrollT))
      const cb = Math.round(lerp(150, 141, scrollT))

      // Indicator points, far to near.
      const projected = points
        .map((p) => ({ ...project(p.x, p.y, p.z, rotY, rotX), s: p.s }))
        .sort((a, b) => b.z - a.z)
      for (const p of projected) {
        const alpha = 0.1 + p.persp * 0.22
        ctx.fillStyle = `rgba(${cr},${cg},${cb},${alpha.toFixed(3)})`
        const size = p.s * p.persp
        // Square points keep the square-edge system.
        ctx.fillRect(p.px - size / 2, p.py - size / 2, size, size)
      }

      // ECG ribbon: layered strokes for a soft glow, square caps.
      const phase = time * 0.00012
      for (const [lineWidth, alpha] of [
        [7, 0.07],
        [3.5, 0.16],
        [1.8, 0.55],
      ] as const) {
        ctx.beginPath()
        ctx.strokeStyle = `rgba(${cr},${cg},${cb},${alpha})`
        ctx.lineWidth = lineWidth
        ctx.lineCap = "square"
        ctx.lineJoin = "miter"
        const steps = 140
        for (let i = 0; i <= steps; i++) {
          const u = i / steps
          const x = -1.55 + u * 3.1
          const y = ecg(u * 3 - phase) * 0.34 - 0.12
          const z = Math.sin(u * Math.PI * 2 + time * 0.0003) * 0.35
          const p = project(x, y, z, rotY, rotX)
          if (i === 0) ctx.moveTo(p.px, p.py)
          else ctx.lineTo(p.px, p.py)
        }
        ctx.stroke()
      }
    }

    if (staticOnly) {
      draw(0)
      const onResize = () => {
        resize()
        draw(0)
      }
      window.addEventListener("resize", onResize)
      return () => window.removeEventListener("resize", onResize)
    }

    let raf = 0
    let running = false
    let last = 0
    const loop = (time: number) => {
      if (!running) return
      // Delta clamp: cap at ~30fps of scene work, smoothness over churn.
      if (time - last >= 33) {
        last = time
        draw(time)
      }
      raf = requestAnimationFrame(loop)
    }
    const start = () => {
      if (running || document.hidden) return
      running = true
      raf = requestAnimationFrame(loop)
    }
    const stop = () => {
      running = false
      cancelAnimationFrame(raf)
    }

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) start()
        else stop()
      },
      { threshold: 0.02 },
    )
    io.observe(canvas)
    const onVisibility = () => {
      if (document.hidden) stop()
      else start()
    }
    const onResize = () => resize()
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("resize", onResize)
    draw(0)

    return () => {
      stop()
      io.disconnect()
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("resize", onResize)
    }
  }, [])

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      {/* Uniform scrim between scene and text: contrast holds at the
          worst (mobile portrait) crop, not just on desktop. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-background/35" />
    </>
  )
}
