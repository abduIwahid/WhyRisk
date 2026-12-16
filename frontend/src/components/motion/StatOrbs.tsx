"use client"

import { useEffect, useRef } from "react"

/**
 * Floating stat orbs with spring physics (Wadi motion round,
 * 16 Dec 2026): the three verified facts stop being proof chips in
 * boxes and become circles of different sizes floating on the hero
 * background. Ported from the approved mockup's spring integrator:
 * each orb chases a target (pointer parallax at its own depth plus a
 * gentle idle bob) through a stiffness/damping spring, smaller orb =
 * looser spring, slight rotation from spring velocity.
 *
 * Guardrails: transform only; pointer parallax only on fine pointers
 * (touch keeps the bob); prefers-reduced-motion renders the orbs
 * static at their rest positions; the rAF loop pauses off-screen
 * (IntersectionObserver) and when the tab is hidden; SSR/no-JS shows
 * the finished orbs with no transform gate. Circles are shapes, not
 * rounded cards, so the square-edge system is untouched.
 */

type Orb = {
  value: string
  label: string
  className: string
  valueClassName: string
  labelClassName: string
  stiffness: number
  damping: number
  depth: number
  phase: number
}

const ORBS: Orb[] = [
  {
    value: "0.8222",
    label: "AUC-ROC",
    // Primary surface, white label (4.88:1). Layered shadow for depth.
    className:
      "left-[2%] top-[2%] z-10 h-[clamp(118px,26vw,168px)] w-[clamp(118px,26vw,168px)] bg-primary text-white shadow-[0_24px_50px_-18px_rgba(24,90,173,0.55),0_4px_14px_rgba(24,90,173,0.25)]",
    valueClassName: "text-[clamp(26px,5vw,38px)]",
    labelClassName: "text-white",
    stiffness: 0.045,
    damping: 0.82,
    depth: 14,
    phase: 0,
  },
  {
    value: "70,692",
    label: "Records",
    // Soft surface, deep-blue text (5.76:1 on #E3EEFA).
    className:
      "right-[3%] top-[30%] h-[clamp(98px,21vw,134px)] w-[clamp(98px,21vw,134px)] border border-primary/30 bg-secondary text-brand-text shadow-[0_18px_40px_-16px_rgba(24,90,173,0.4)]",
    valueClassName: "text-[clamp(21px,4vw,30px)]",
    labelClassName: "text-brand-text",
    stiffness: 0.06,
    damping: 0.78,
    depth: 22,
    phase: 2.1,
  },
  {
    value: "SHAP",
    label: "Explained",
    // White surface, deep-blue text (6.76:1), accent ring.
    className:
      "bottom-0 left-[37%] z-20 h-[clamp(86px,18vw,114px)] w-[clamp(86px,18vw,114px)] border-2 border-brand bg-white text-brand-text shadow-[0_16px_36px_-14px_rgba(24,90,173,0.45)]",
    valueClassName: "text-[clamp(19px,3.4vw,26px)]",
    labelClassName: "text-brand-text",
    stiffness: 0.075,
    damping: 0.74,
    depth: 30,
    phase: 4.2,
  },
]

export function StatOrbs() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const orbRefs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    const pointerFine = window.matchMedia("(pointer: fine)").matches
    const state = ORBS.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 }))
    let mx = 0
    let my = 0
    let raf = 0
    let running = false

    const onPointer = (event: PointerEvent) => {
      mx = event.clientX / window.innerWidth - 0.5
      my = event.clientY / window.innerHeight - 0.5
    }

    const tick = (time: number) => {
      if (!running) return
      ORBS.forEach((orb, i) => {
        const s = state[i]
        const tx = pointerFine ? mx * orb.depth : 0
        const ty = (pointerFine ? my * orb.depth : 0) + Math.sin(time / 900 + orb.phase) * 8
        s.vx = (s.vx + (tx - s.x) * orb.stiffness) * orb.damping
        s.vy = (s.vy + (ty - s.y) * orb.stiffness) * orb.damping
        s.x += s.vx
        s.y += s.vy
        const el = orbRefs.current[i]
        if (el) {
          el.style.transform = `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, 0) rotate(${(s.vx * 0.35).toFixed(2)}deg)`
        }
      })
      raf = requestAnimationFrame(tick)
    }
    const start = () => {
      if (running || document.hidden) return
      running = true
      raf = requestAnimationFrame(tick)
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
      { threshold: 0.05 },
    )
    io.observe(wrap)
    const onVisibility = () => {
      if (document.hidden) stop()
      else start()
    }
    document.addEventListener("visibilitychange", onVisibility)
    if (pointerFine) window.addEventListener("pointermove", onPointer, { passive: true })

    return () => {
      stop()
      io.disconnect()
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("pointermove", onPointer)
    }
  }, [])

  return (
    <div
      ref={wrapRef}
      className="relative mx-auto h-[clamp(196px,36vw,264px)] w-full max-w-[560px]"
      aria-label="Verified model facts"
    >
      {ORBS.map((orb, i) => (
        <div
          key={orb.label}
          ref={(el) => {
            orbRefs.current[i] = el
          }}
          className={`absolute grid place-items-center rounded-full text-center will-change-transform ${orb.className}`}
        >
          <div>
            <span className={`block font-sans font-bold leading-none tracking-tight ${orb.valueClassName}`}>
              {orb.value}
            </span>
            <span
              className={`mt-1.5 block font-mono text-[10px] font-bold uppercase tracking-[0.18em] ${orb.labelClassName}`}
            >
              {orb.label}
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}
