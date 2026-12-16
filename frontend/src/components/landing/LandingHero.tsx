"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { createSpring, createTimeline, stagger } from "animejs"
import { ArrowUpRight } from "lucide-react"
import dynamic from "next/dynamic"
import { Crosshair } from "@/components/landing/chrome"
import { EcgInfinite } from "@/components/motion/EcgInfinite"
import { Magnetic } from "@/components/motion/Magnetic"
import { StatOrbs } from "@/components/motion/StatOrbs"

// 3D hero layer, lazy and client-only: SSR content and first paint
// never wait for the scene (audit E1 pattern, not repeated).
const HeroScene = dynamic(() => import("@/components/landing/HeroScene"), {
  ssr: false,
})

/**
 * Landing hero in the Watermelon template's composition (22 Nov
 * 2026), skinned to Turquoise Harmony: centred badge, two-line
 * display heading with a rotating final word (template timings:
 * 2.8s cycle, blur/y swap), mono subheading, magnetic solid +
 * outline CTAs, spring-physics stat orbs (16 Dec 2026 motion round,
 * replacing the proof chips), and the fanned screenshot collage in browser
 * frames (template IMAGE_POSITIONS) — the frames hold captures of WhyRisk's own
 * pages, self-hosted under /public/landing.
 */

const ROTATING_WORDS = ["why.", "the reasons.", "the factors.", "the evidence."] as const

const SHOTS: Record<string, string> = {
  "https://whyrisk.vercel.app/login": "/landing/shot-login.png",
  "https://whyrisk.vercel.app/model-card": "/landing/shot-modelcard.png",
  "https://whyrisk.vercel.app/signup": "/landing/shot-signup.png",
  "https://whyrisk.vercel.app/welcome": "/landing/shot-welcome.png",
}

function shot(url: string) {
  return SHOTS[url] ?? url
}

const FRAME_IMGS: { img: string; alt: string }[] = [
  { img: shot("https://whyrisk.vercel.app/login"), alt: "WhyRisk sign-in page" },
  { img: shot("https://whyrisk.vercel.app/model-card"), alt: "WhyRisk model card page" },
  { img: shot("https://whyrisk.vercel.app/signup"), alt: "WhyRisk create-account page" },
  { img: shot("https://whyrisk.vercel.app/welcome"), alt: "WhyRisk landing page" },
]

/** Collage slots (normalised to left/top so frames can glide between them). */
const SLOTS: { left: string; top: string; width: string; rotate: number; zIndex: number }[] = [
  { left: "-4%", top: "-6%", width: "27%", rotate: -10, zIndex: 2 },
  { left: "77%", top: "-6%", width: "27%", rotate: 10, zIndex: 2 },
  { left: "6%", top: "12%", width: "36%", rotate: -5, zIndex: 3 },
  { left: "58%", top: "12%", width: "36%", rotate: 5, zIndex: 3 },
  { left: "38%", top: "15%", width: "24%", rotate: 0, zIndex: 0 },
  { left: "24%", top: "34%", width: "52%", rotate: 0, zIndex: 10 },
]


export function LandingHero() {
  const [wordIndex, setWordIndex] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setWordIndex((i) => (i + 1) % ROTATING_WORDS.length), 2800)
    return () => clearInterval(id)
  }, [])

  // Live collage: every 3.4s each frame glides one slot forward, so the
  // side pages take turns in the front-centre slot. Static (as before)
  // for reduced-motion users.
  const reduceMotion = useReducedMotion()
  const [fanStep, setFanStep] = useState(0)
  useEffect(() => {
    if (reduceMotion) return
    const id = setInterval(() => setFanStep((s) => (s + 1) % SLOTS.length), 3400)
    return () => clearInterval(id)
  }, [reduceMotion])

  // Hero entrance: one anime.js timeline choreographs badge -> headline
  // -> sub -> CTAs -> orbs (spring pop), the transitions flow Wadi asked
  // for (16 Dec 2026). Visible-first: initial states set in JS only,
  // reduced-motion keeps the SSR finished state.
  useEffect(() => {
    if (reduceMotion) return
    const items = document.querySelectorAll("[data-hero-item]")
    if (!items.length) return
    const tl = createTimeline({ defaults: { ease: "outExpo" } })
    tl.add(items, { y: [22, 0], opacity: [0.01, 1], duration: 800, delay: stagger(110) })
      .add("[data-hero-orbs]", { scale: [0.92, 1], opacity: [0.01, 1], duration: 900, ease: createSpring({ stiffness: 120, damping: 12 }) }, "-=420")
    return () => { tl.revert() }
  }, [reduceMotion])

  return (
    <section className="relative flex min-h-dvh w-full flex-col justify-center overflow-hidden pb-16 pt-28 font-mono">
      {/* Dot grid + blue ambient glow (template layers, re-skinned) */}
      <div aria-hidden="true" className="dot-drift absolute inset-0" />
      <HeroScene />
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[400px] w-[600px] max-w-[90vw] -translate-x-1/2 rounded-full"
        style={{
          translateY: "-60%",
          background:
            "radial-gradient(ellipse at center, rgba(0,168,150,0.10) 0%, rgba(0,168,150,0.04) 40%, transparent 70%)",
        }}
        initial={false}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1], delay: 0.3 }}
      />
      {/* Infinite heartbeat running left to right across the full
          screen in the hero background (16 Dec 2026): 100vw wide,
          stretches on zoom out, repeats forever behind the content. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[34%] opacity-45">
        <EcgInfinite heightClassName="h-[clamp(72px,12vw,140px)]" />
      </div>
      {/* Technical borders + crosshairs */}
      <div aria-hidden="true" className="absolute inset-x-0 top-24 hidden h-px bg-foreground/[0.06] lg:block" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-24 hidden h-px bg-foreground/[0.06] lg:block" />
      <div aria-hidden="true" className="absolute inset-y-0 left-16 hidden w-px bg-foreground/[0.06] lg:block" />
      <div aria-hidden="true" className="absolute inset-y-0 right-16 hidden w-px bg-foreground/[0.06] lg:block" />
      <Crosshair className="left-16 top-24 -translate-x-1/2 -translate-y-1/2" />
      <Crosshair className="right-16 top-24 -translate-y-1/2 translate-x-1/2" />
      <Crosshair className="bottom-24 left-16 -translate-x-1/2 translate-y-1/2" />
      <Crosshair className="bottom-24 right-16 translate-x-1/2 translate-y-1/2" />

      <div className="relative z-10 mx-auto flex w-full max-w-[1400px] flex-1 flex-col justify-center px-4 sm:px-5 lg:px-16">
        <div className="mx-auto flex max-w-4xl flex-col items-center text-center">
          <div data-hero-item>
            <span className="mb-10 inline-flex items-center gap-2 border border-border bg-white/60 px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-brand-text backdrop-blur-sm">
              Trained model: live today
            </span>
          </div>

          <div data-hero-item>
            <h1 className="mb-8 font-sans text-[clamp(40px,7vw,80px)] font-bold leading-[1.12] tracking-tight text-foreground">
              <span className="block">Know your risk.</span>
              <span className="block">
              See exactly{" "}
              <span className="relative inline-block text-brand-text">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={ROTATING_WORDS[wordIndex]}
                    className="inline-block"
                    initial={{ y: 8, opacity: 1 }}
                    animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
                    exit={{ y: -12, opacity: 0, filter: "blur(4px)", transition: { duration: 0.15, ease: "easeIn" } }}
                    transition={{ duration: 0.3, ease: "easeOut" }}
                  >
                    {ROTATING_WORDS[wordIndex]}
                  </motion.span>
                </AnimatePresence>
              </span>
              </span>
            </h1>
          </div>

          <div data-hero-item>
            <p className="mb-12 max-w-2xl text-pretty font-mono text-base leading-relaxed text-muted-foreground md:text-lg">
              A trained LightGBM model estimates a patient&rsquo;s diabetes risk from 21 health
              indicators, and shows the reasons behind every score. No black box. No invented
              numbers.
            </p>
          </div>

          <div data-hero-item className="flex flex-col items-center gap-4 sm:flex-row">
            <Magnetic strength={0.32} max={8}>
            <Link
              href="/signup"
              className="group inline-flex min-h-11 items-center justify-center gap-2 bg-primary px-8 py-3.5 shadow-[0_14px_30px_-12px_rgba(2,107,120,0.55)] text-sm font-bold text-primary-foreground transition hover:bg-brand-text active:scale-[0.97]"
            >
              Create your account
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
            </Magnetic>
            <a
              href="#how"
              className="inline-flex min-h-11 items-center justify-center border border-foreground/25 px-8 py-3.5 text-sm font-bold text-foreground transition hover:-translate-y-0.5 hover:border-primary hover:bg-white/70 hover:shadow-card active:scale-[0.97]"
            >
              How the model works
            </a>
          </div>

          <div data-hero-orbs className="mt-14 flex w-full flex-col items-center gap-2">
            <div className="flex items-center gap-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
              <span className="h-px w-8 bg-foreground/15" />
              Verified model facts
              <span className="h-px w-8 bg-foreground/15" />
            </div>
            <StatOrbs />
          </div>
        </div>

        {/* Screenshot collage — frames glide between slots (live fan) */}
        <motion.div
          className="pointer-events-none relative mx-auto mt-16 flex h-[340px] w-full max-w-6xl items-center justify-center sm:mt-20 sm:h-[480px] lg:h-[620px]"
          initial={false}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.8 }}
        >
          {FRAME_IMGS.map((f, i) => {
            const slot = SLOTS[(i + fanStep) % SLOTS.length]
            return (
              <motion.div
                key={i}
                className="pointer-events-auto absolute bg-white p-1.5 shadow-2xl ring-1 ring-border"
                initial={false}
                animate={{
                  left: slot.left,
                  top: slot.top,
                  width: slot.width,
                  rotate: slot.rotate,
                  zIndex: slot.zIndex,
                }}
                transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
                whileHover={{ scale: 1.05, zIndex: 50, transition: { duration: 0.4 } }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.img} alt={f.alt} width={1280} height={800} className="h-auto w-full object-cover" loading="lazy" />
              </motion.div>
            )
          })}
        </motion.div>
      </div>
    </section>
  )
}
