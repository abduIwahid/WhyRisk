"use client"
import { useEffect, useRef } from "react"

/**
 * Infinite heartbeat trace, scroll-driven phase (bridge above MODEL FACTS).
 * Wadi, 16 Dec 2026: the curve keeps running infinite along its path,
 * left corner to right corner continuously, no fixed length/end —
 * AND scrolling down advances it forward while scrolling back up
 * reverses it. So: idle = constant infinite flow; scroll velocity /
 * direction adds to the phase (down = faster forward, up = backward).
 *
 * How it works:
 * - Track is 200% wide with two identical 100vw segments; translating
 *   by phase modulo one segment width loops seamlessly at any
 *   viewport/zoom (full-bleed, stretches edge to edge).
 * - rAF loop: phase += baseSpeed*dt + scrollDelta*factor each frame.
 *   Scroll delta is consumed per frame, so direction reversal is
 *   immediate and smooth; when idle the base flow keeps it infinite.
 * - Faint track under bright track, same phase.
 * - SSR / no-JS / prefers-reduced-motion: static full-width trace.
 * Decorative only.
 */

// Four beats across a 1440-unit segment, baseline y=60 at both ends so
// segment joins are continuous.
const SEGMENT_D =
  "M0,60 L150,60 L185,22 L220,96 L255,60 L510,60 L550,12 L590,104 L630,60 L870,60 L905,30 L940,88 L975,60 L1230,60 L1265,18 L1300,98 L1335,60 L1440,60"

const BASE_SPEED = 55 // px per second, idle infinite flow (left -> right)
const SCROLL_FACTOR = 1.6 // px of phase per px scrolled

function Segment({ faint }: { faint?: boolean }) {
  return (
    <svg
      viewBox="0 0 1440 120"
      preserveAspectRatio="none"
      className="block h-full w-1/2 flex-none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={SEGMENT_D}
        fill="none"
        strokeWidth={faint ? 2 : 3}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        className={faint ? "stroke-primary/15" : "stroke-brand"}
      />
    </svg>
  )
}

export function EcgScrollDraw() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const faintRef = useRef<HTMLDivElement>(null)
  const brightRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const wrap = wrapRef.current
    const tracks = [faintRef.current, brightRef.current].filter(
      (el): el is HTMLDivElement => el !== null,
    )
    if (!wrap || tracks.length === 0) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    let phase = 0 // px, wrapped into [0, segmentWidth)
    let lastScrollY = window.scrollY
    let lastTime = performance.now()
    let raf = 0
    let running = true
    let visible = true

    const apply = () => {
      const segmentWidth = wrap.clientWidth || window.innerWidth
      // Track holds two segments; offset in [-segmentWidth, 0] keeps
      // the strip covered while the pattern flows left -> right.
      const offset = -segmentWidth + (phase % segmentWidth)
      for (const track of tracks) {
        track.style.transform = `translateX(${offset}px)`
      }
    }

    const tick = (now: number) => {
      if (!running) return
      const dt = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now
      const scrollY = window.scrollY
      const scrollDelta = scrollY - lastScrollY
      lastScrollY = scrollY
      if (visible) {
        const segmentWidth = wrap.clientWidth || window.innerWidth
        phase =
          (((phase + BASE_SPEED * dt + scrollDelta * SCROLL_FACTOR) %
            segmentWidth) +
            segmentWidth) %
          segmentWidth
        apply()
      }
      raf = requestAnimationFrame(tick)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true
        lastTime = performance.now()
        lastScrollY = window.scrollY
      },
      { rootMargin: "120px" },
    )
    observer.observe(wrap)
    raf = requestAnimationFrame(tick)

    return () => {
      running = false
      cancelAnimationFrame(raf)
      observer.disconnect()
      for (const track of tracks) track.style.transform = ""
    }
  }, [])

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className="pointer-events-none relative left-1/2 h-[clamp(64px,11vw,110px)] w-[100vw] max-w-none -translate-x-1/2 overflow-hidden"
    >
      <div ref={faintRef} className="absolute inset-0 flex w-[200%] will-change-transform">
        <Segment faint />
        <Segment faint />
      </div>
      <div ref={brightRef} className="absolute inset-0 flex w-[200%] will-change-transform">
        <Segment />
        <Segment />
      </div>
    </div>
  )
}
