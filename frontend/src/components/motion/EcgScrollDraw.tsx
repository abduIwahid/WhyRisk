"use client"
import { useEffect, useRef } from "react"

/**
 * Heartbeat bridge (above MODEL FACTS): a bright pulse segment travels
 * INSIDE a static faint ECG path.
 * Wadi, 16 Dec 2026: "is ke ander ki bar move kry" — the bar inside
 * moves along the line, the whole track does NOT slide.
 *
 * How it works:
 * - One full-width (100vw) SVG, preserveAspectRatio="none", so the
 *   path stretches edge to edge at any viewport/zoom.
 * - Faint ECG path is completely static.
 * - Bright segment = same path with strokeDasharray on a normalised
 *   pathLength (1000): a 160-unit glowing dash + a softer 280-unit
 *   trail behind it. Animating strokeDashoffset moves the segment
 *   along the path itself, left corner to right corner, wrapping
 *   seamlessly (infinite, no end).
 * - rAF phase: idle base flow keeps it moving; scroll down adds
 *   forward phase, scroll back up subtracts (reverses the segment).
 * - SSR / no-JS / prefers-reduced-motion: faint path + segment shown
 *   static. Decorative only.
 */

// Four beats across 1440 units, baseline y=60 at both ends.
const PATH_D =
  "M0,60 L150,60 L185,22 L220,96 L255,60 L510,60 L550,12 L590,104 L630,60 L870,60 L905,30 L940,88 L975,60 L1230,60 L1265,18 L1300,98 L1335,60 L1440,60"

const PATH_LEN = 1000 // normalised via pathLength
const SEGMENT = 160 // bright bar length along the path
const TRAIL = 300 // softer glow trail behind the bar
const BASE_SPEED = 130 // path units per second, idle infinite flow
const SCROLL_FACTOR = 0.9 // path units per px scrolled

export function EcgScrollDraw() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<SVGPathElement>(null)
  const trailRef = useRef<SVGPathElement>(null)

  useEffect(() => {
    const wrap = wrapRef.current
    const bar = barRef.current
    const trail = trailRef.current
    if (!wrap || !bar || !trail) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    let phase = 0 // path units, wrapped into [0, PATH_LEN)
    let lastScrollY = window.scrollY
    let lastTime = performance.now()
    let raf = 0
    let running = true
    let visible = true

    const apply = () => {
      // Negative dashoffset shifts the dash forward along the path.
      bar.style.strokeDashoffset = `${-phase}`
      trail.style.strokeDashoffset = `${-phase + (TRAIL - SEGMENT)}`
    }

    const tick = (now: number) => {
      if (!running) return
      const dt = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now
      const scrollY = window.scrollY
      const scrollDelta = scrollY - lastScrollY
      lastScrollY = scrollY
      if (visible) {
        phase =
          (((phase + BASE_SPEED * dt + scrollDelta * SCROLL_FACTOR) %
            PATH_LEN) +
            PATH_LEN) %
          PATH_LEN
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
    apply()
    raf = requestAnimationFrame(tick)

    return () => {
      running = false
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [])

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className="pointer-events-none relative left-1/2 h-[clamp(64px,11vw,110px)] w-[100vw] max-w-none -translate-x-1/2 overflow-hidden"
    >
      <svg
        viewBox="0 0 1440 120"
        preserveAspectRatio="none"
        className="block h-full w-full"
        aria-hidden="true"
        focusable="false"
      >
        {/* Static faint path — never moves */}
        <path
          d={PATH_D}
          fill="none"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          className="stroke-primary/20"
        />
        {/* Soft trail behind the bar */}
        <path
          ref={trailRef}
          d={PATH_D}
          pathLength={PATH_LEN}
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          strokeDasharray={`${TRAIL} ${PATH_LEN - TRAIL}`}
          strokeDashoffset={TRAIL - SEGMENT}
          className="stroke-brand/35"
        />
        {/* Bright bar travelling inside the path */}
        <path
          ref={barRef}
          d={PATH_D}
          pathLength={PATH_LEN}
          fill="none"
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          strokeDasharray={`${SEGMENT} ${PATH_LEN - SEGMENT}`}
          strokeDashoffset={0}
          className="stroke-brand"
          style={{ filter: "drop-shadow(0 0 6px rgb(0 168 150 / 0.65))" }}
        />
      </svg>
    </div>
  )
}
