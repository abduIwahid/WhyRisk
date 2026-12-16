"use client"
import { useEffect, useRef, type ReactNode } from "react"
import { animate, onScroll } from "animejs"
/** Scroll reveal via anime.js onScroll (16 Dec 2026). Caller delay =
 * stagger. Visible-first: offset applied in JS only, only below fold;
 * SSR/no-JS/reduced-motion get the finished state. */
export function SlideIn({ children, delay = 0, className, direction = "left" }: {
  children: ReactNode; delay?: number; className?: string; direction?: "left" | "up"
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return
    const fromLeft = direction === "left"
    el.style.transform = fromLeft ? "translateX(-24px)" : "translateY(14px)"
    let played = false
    const observer = onScroll({
      target: el, enter: "bottom-=40 top", repeat: false,
      onEnter: () => {
        if (played) return
        played = true
        animate(el, { x: 0, y: 0, duration: fromLeft ? 800 : 700, delay: delay * 1000, ease: "outExpo",
          onComplete: () => { el.style.transform = "" } })
      },
    })
    return () => { observer.revert(); el.style.transform = "" }
  }, [delay, direction])
  return <div ref={ref} className={className}>{children}</div>
}
