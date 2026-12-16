"use client"

import { useEffect, useRef } from "react"

/**
 * ECG line that draws itself on scroll, bridging hero -> stats
 * (Wadi motion round, 16 Dec 2026): scrolling literally draws the
 * heartbeat across the page. One SVG path, stroke-dashoffset tied to
 * the strip's travel through the viewport, accent stroke (graphics
 * only, 3.42:1 on paper) over a faint full-trace track.
 *
 * Visible-first: SSR/no-JS and prefers-reduced-motion get the fully
 * drawn trace (dashoffset 0 in markup); the effect only ever
 * rewinds it when motion is allowed. Scroll-linked, not pinned:
 * no sticky flow, no scroll-jacking. Decorative, aria-hidden.
 */

const TRACE_D =
  "M0,60 L180,60 L220,18 L260,96 L300,60 L560,60 L610,10 L660,104 L710,60 L950,60 L1010,32 L1070,60 L1260,60 L1310,14 L1360,92 L1440,60"

export function EcgScrollDraw() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const pathRef = useRef<SVGPathElement>(null)

  useEffect(() => {
    const wrap = wrapRef.current
    const path = pathRef.current
    if (!wrap || !path) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    let raf = 0
    let queued = false
    const update = () => {
      queued = false
      const rect = wrap.getBoundingClientRect()
      const vh = window.innerHeight || 1
      // 0 when the strip enters at the viewport bottom, 1 by the
      // time it reaches the upper third.
      const progress = Math.min(1, Math.max(0, (vh - rect.top) / (vh * 0.72)))
      path.style.strokeDashoffset = String(1 - progress)
    }
    const onScroll = () => {
      if (queued) return
      queued = true
      raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onScroll)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onScroll)
    }
  }, [])

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className="pointer-events-none relative mx-auto h-[clamp(64px,11vw,110px)] w-full max-w-[1400px] px-4 sm:px-5 lg:px-16"
    >
      <svg viewBox="0 0 1440 120" preserveAspectRatio="none" className="h-full w-full">
        <path
          d={TRACE_D}
          fill="none"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          className="stroke-primary/15"
        />
        <path
          ref={pathRef}
          d={TRACE_D}
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={0}
          className="stroke-brand"
        />
      </svg>
    </div>
  )
}
