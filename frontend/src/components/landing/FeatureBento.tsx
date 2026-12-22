"use client"

import { useEffect, useRef, type ReactNode } from "react"
import { BrainCircuit, Database, LayoutDashboard, ShieldCheck } from "lucide-react"
import { AnimatedFactorBars } from "@/components/shared/AnimatedFactorBars"
import { Section, SectionHead } from "@/components/landing/chrome"
import { SEVERITY_HEX } from "@/lib/status"

/**
 * Features as sticky stacking cards (Wadi final, 22 Dec 2026):
 * each feature is a full-width card that sticks near the top of the
 * viewport while the next card scrolls up and stacks over it; the
 * covered card scales down slightly and dims. Content = WhyRisk's
 * four standing claims, unchanged, mini visuals kept inline.
 * Reduced-motion users keep the sticky stack without scale/dim.
 */

const CARD_BG = ["bg-secondary", "bg-card", "bg-muted", "bg-secondary"]

function FeatureCard({
  index,
  icon: Icon,
  title,
  description,
  cardRef,
  children,
}: {
  index: number
  icon: React.ElementType
  title: string
  description: ReactNode
  cardRef: (el: HTMLElement | null) => void
  children?: ReactNode
}) {
  return (
    <article
      ref={cardRef}
      style={{ top: 84 + index * 20 }}
      className={`group sticky mb-[9vh] flex min-h-[min(60vh,500px)] origin-top flex-col justify-center border border-border p-[clamp(26px,4.5vw,52px)] shadow-[0_-12px_34px_rgba(3,57,79,0.10),0_22px_44px_rgba(3,57,79,0.10)] will-change-transform max-md:mb-[7vh] max-md:min-h-[74vh] max-md:p-[26px_22px] ${CARD_BG[index]}`}
    >
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-[110px_1fr_1.15fr] md:items-start">
        <span
          aria-hidden="true"
          className="font-sans text-[clamp(42px,6vw,60px)] font-extrabold leading-none text-transparent transition-transform duration-300 group-hover:-translate-y-1 [-webkit-text-stroke:2px_rgb(var(--brand))]"
        >
          {String(index + 1).padStart(2, "0")}
        </span>
        <div>
          <div className="mb-4 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3">
            <Icon className="h-8 w-8 text-primary" />
          </div>
          <h3 className="font-mono text-xl font-bold uppercase tracking-widest text-foreground">
            {title}
          </h3>
        </div>
        <div>
          <div className="font-mono text-[13px] uppercase leading-relaxed tracking-widest text-muted-foreground">
            {description}
          </div>
          {children}
        </div>
      </div>
    </article>
  )
}

const MINI_FACTORS = [
  { label: "BMI 29.4", width: "62%", color: SEVERITY_HEX.Moderate, value: "+0.14" },
  { label: "High cholesterol", width: "38%", color: "#00A896", value: "+0.08" },
  { label: "Physically active", width: "30%", color: SEVERITY_HEX.Low, value: "−0.06" },
]

export function FeatureBento() {
  const cardsRef = useRef<Array<HTMLElement | null>>([])

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    let ticking = false
    const update = () => {
      ticking = false
      const cards = cardsRef.current.filter(Boolean) as HTMLElement[]
      const vh = window.innerHeight
      cards.forEach((card, i) => {
        const next = cards[i + 1]
        if (!next) {
          card.style.transform = ""
          card.style.filter = ""
          return
        }
        const nextTop = next.getBoundingClientRect().top
        const cardTop = card.getBoundingClientRect().top
        const start = vh * 0.92
        const end = cardTop + 90
        const p = Math.max(0, Math.min(1, (start - nextTop) / Math.max(1, start - end)))
        card.style.transform = `scale(${(1 - p * 0.04).toFixed(4)})`
        card.style.filter = `brightness(${(1 - p * 0.1).toFixed(3)}) saturate(${(1 - p * 0.25).toFixed(3)})`
      })
    }
    const onScroll = () => {
      if (!ticking) {
        ticking = true
        requestAnimationFrame(update)
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onScroll)
    update()
    return () => {
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onScroll)
      cardsRef.current.forEach((card) => {
        if (card) {
          card.style.transform = ""
          card.style.filter = ""
        }
      })
    }
  }, [])

  const setCardRef = (index: number) => (el: HTMLElement | null) => {
    cardsRef.current[index] = el
  }

  return (
    <Section dots id="features" overflowVisible>
      <SectionHead
        eyebrow="What it does"
        title={
          <>
            Why <span className="text-brand-text">WhyRisk?</span>
          </>
        }
      />

      <div>
        <FeatureCard
          index={0}
          cardRef={setCardRef(0)}
          icon={BrainCircuit}
          title="Explainable by default"
          description="Every score ships with its reasons: the factors that pushed it up or down, with weights."
        >
          <div className="mt-6 w-full max-w-sm">
            <AnimatedFactorBars factors={MINI_FACTORS} />
          </div>
        </FeatureCard>

        <FeatureCard
          index={1}
          cardRef={setCardRef(1)}
          icon={Database}
          title="Trained on real survey data"
          description="A LightGBM model trained on the CDC BRFSS 2015 dataset: balanced training file, held-out test split, one honest accuracy figure."
        >
          <dl className="mt-6 grid w-full max-w-md grid-cols-2 gap-x-7 gap-y-2.5 font-mono text-xs text-muted-foreground">
            {[
              ["Dataset", "BRFSS 2015"],
              ["Records", "70,692"],
              ["Algorithm", "LightGBM"],
              ["AUC-ROC", "0.8222"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-3">
                <dt className="uppercase tracking-widest">{k}</dt>
                <dd className="font-bold text-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        </FeatureCard>

        <FeatureCard
          index={2}
          cardRef={setCardRef(2)}
          icon={ShieldCheck}
          title="Honest by design"
          description="One trained model today. Everything else is labelled roadmap. This site never dresses up a guess as a prediction."
        >
          <ul className="mt-6 space-y-2.5 font-mono text-[13px] text-foreground/80">
            <li className="flex items-center gap-3">
              <span className="flex h-[18px] w-[18px] items-center justify-center bg-primary text-[11px] font-bold text-primary-foreground">✓</span>
              Diabetes model: trained &amp; live
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-[18px] w-[18px] items-center justify-center bg-primary text-[11px] font-bold text-primary-foreground">✓</span>
              SHAP explanation stored per prediction
            </li>
            <li className="flex items-center gap-3">
              <span className="h-[18px] w-[18px] border border-foreground/40" />
              Heart disease: roadmap, labelled
            </li>
            <li className="flex items-center gap-3">
              <span className="h-[18px] w-[18px] border border-foreground/40" />
              Stroke: roadmap, labelled
            </li>
          </ul>
        </FeatureCard>

        <FeatureCard
          index={3}
          cardRef={setCardRef(3)}
          icon={LayoutDashboard}
          title="Portals for every role"
          description="Patient and doctor portals with appointments and an admin overview, protected by row-level security."
        >
          <p className="mt-6 font-mono text-xs font-bold uppercase tracking-wider text-foreground/75">
            Patient <span aria-hidden="true" className="mx-1 text-brand">·</span> Doctor{" "}
            <span aria-hidden="true" className="mx-1 text-brand">·</span> Admin
          </p>
        </FeatureCard>
      </div>
    </Section>
  )
}
