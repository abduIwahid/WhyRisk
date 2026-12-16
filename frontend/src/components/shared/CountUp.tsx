"use client"
import { useEffect, useRef, useState } from "react"
import { animate } from "animejs"
import { useInView, useReducedMotion } from "framer-motion"
/** Count-up via anime.js JS-object tween (16 Dec 2026). Final value is
 * the SSR state; replay only after mount, never reduced-motion. */
export function CountUp({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, margin: "-40px" })
  const reduceMotion = useReducedMotion()
  const target = Number(text.replace(/,/g, ""))
  const decimals = text.includes(".") ? text.split(".")[1].length : 0
  const grouped = text.includes(",")
  const [display, setDisplay] = useState(text)
  useEffect(() => {
    if (!inView || reduceMotion || !Number.isFinite(target)) return
    const obj = { value: 0 }
    const animation = animate(obj, {
      value: target, duration: 1400, ease: "outExpo",
      onUpdate: () => {
        const fixed = obj.value.toFixed(decimals)
        setDisplay(grouped ? Number(fixed).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : fixed)
      },
      onComplete: () => setDisplay(text),
    })
    return () => { animation.cancel() }
  }, [inView, reduceMotion, target, decimals, grouped, text])
  return <span ref={ref}>{display}</span>
}
