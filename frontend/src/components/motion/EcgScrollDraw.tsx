"use client"
import { useEffect, useRef } from "react"
import { animate, onScroll, svg } from "animejs"
/** ECG draws on scroll via anime.js svg drawable + onScroll sync
 * (16 Dec 2026). Accent turquoise stroke (graphics only, 2.82:1)
 * over faint track. SSR/no-JS/reduced-motion: fully drawn.
 * Scroll-linked, not pinned; decorative. */
const TRACE_D = "M0,60 L180,60 L220,18 L260,96 L300,60 L560,60 L610,10 L660,104 L710,60 L950,60 L1010,32 L1070,60 L1260,60 L1310,14 L1360,92 L1440,60"
export function EcgScrollDraw() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  useEffect(() => {
    const wrap = wrapRef.current, path = pathRef.current
    if (!wrap || !path) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const drawable = svg.createDrawable(path)
    const animation = animate(drawable, {
      draw: ["0 0", "0 1"], duration: 1000, ease: "linear",
      autoplay: onScroll({ target: wrap, enter: "bottom top", leave: "top+=120 bottom", sync: 0.35 }),
    })
    return () => { animation.revert() }
  }, [])
  return (
    <div ref={wrapRef} aria-hidden="true" className="pointer-events-none relative mx-auto h-[clamp(64px,11vw,110px)] w-full max-w-[1400px] px-4 sm:px-5 lg:px-16">
      <svg viewBox="0 0 1440 120" preserveAspectRatio="none" className="h-full w-full">
        <path d={TRACE_D} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="stroke-primary/15" />
        <path ref={pathRef} d={TRACE_D} fill="none" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="stroke-brand" />
      </svg>
    </div>
  )
}
