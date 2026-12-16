"use client"
import { useRef, type MouseEvent, type ReactNode } from "react"
import { animate, createSpring } from "animejs"
import { usePointerFine } from "./usePointerFine"
/** Magnetic pull, anime.js spring snap-back (16 Dec 2026). Marketing
 * primaries only; same DOM active or not; pointer-only, layout-safe. */
export function Magnetic({ children, className, strength = 0.25, max = 6 }: {
  children: ReactNode; className?: string; strength?: number; max?: number
}) {
  const pointerFine = usePointerFine()
  const ref = useRef<HTMLDivElement>(null)
  const clamp = (v: number) => Math.max(-max, Math.min(max, v))
  const moveTo = (x: number, y: number) => {
    if (!ref.current) return
    animate(ref.current, { x, y, duration: 600, ease: createSpring({ stiffness: 170, damping: 14 }) })
  }
  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const r = e.currentTarget.getBoundingClientRect()
    moveTo(clamp((e.clientX - (r.left + r.width / 2)) * strength), clamp((e.clientY - (r.top + r.height / 2)) * strength))
  }
  return (
    <div ref={ref} className={className}
      onMouseMove={pointerFine ? handleMove : undefined}
      onMouseLeave={pointerFine ? () => moveTo(0, 0) : undefined}
      style={{ display: "inline-block", willChange: "transform" }}>
      {children}
    </div>
  )
}
