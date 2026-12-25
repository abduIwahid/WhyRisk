"use client"

import type { ReactNode } from "react"
import { BrainCircuit, Database, LayoutDashboard, ShieldCheck } from "lucide-react"
import { AnimatedFactorBars } from "@/components/shared/AnimatedFactorBars"
import { SlideIn } from "@/components/shared/SlideIn"
import { Section, SectionHead } from "@/components/landing/chrome"
import { SEVERITY_HEX } from "@/lib/status"

/**
 * Features as flowing editorial rows (Wadi motion round,
 * 16 Dec 2026): the card grid is gone. Each feature is a full-width
 * row on the background, big outlined numeral + heading + text,
 * separated by hairlines, revealing one by one with staggered
 * delays. Content = WhyRisk's four standing claims, unchanged,
 * mini visuals kept inline in their rows.
 */

function FeatureRow({
  index,
  icon: Icon,
  title,
  description,
  children,
}: {
  index: number
  icon: React.ElementType
  title: string
  description: ReactNode
  children?: ReactNode
}) {
  return (
    <SlideIn direction="up" delay={index * 0.09}>
      <div className="row-flow group grid gap-x-8 gap-y-4 border-t border-border px-2 py-9 last:border-b md:grid-cols-[110px_1fr_1.15fr] md:items-start md:py-11">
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
    </SlideIn>
  )
}

const MINI_FACTORS = [
  { label: "BMI 29.4", width: "62%", color: SEVERITY_HEX.Moderate, value: "+0.14" },
  { label: "High cholesterol", width: "38%", color: "#00A896", value: "+0.08" },
  { label: "Physically active", width: "30%", color: SEVERITY_HEX.Low, value: "−0.06" },
]

export function FeatureBento() {
  return (
    <Section dots id="features">
      <SectionHead
        eyebrow="What it does"
        title={
          <>
            Why <span className="text-brand-text">WhyRisk?</span>
          </>
        }
      />

      <div>
        <FeatureRow
          index={0}
          icon={BrainCircuit}
          title="Explainable by default"
          description="Every score ships with its reasons: the factors that pushed it up or down, with weights."
        >
          <div className="mt-6 w-full max-w-sm">
            <AnimatedFactorBars factors={MINI_FACTORS} />
          </div>
        </FeatureRow>

        <FeatureRow
          index={1}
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
        </FeatureRow>

        <FeatureRow
          index={2}
          icon={ShieldCheck}
          title="Honest by design"
          description="Three trained models today: diabetes, heart disease and kidney. Everything else is labelled roadmap. This site never dresses up a guess as a prediction."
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
              <span className="flex h-[18px] w-[18px] items-center justify-center bg-primary text-[11px] font-bold text-primary-foreground">✓</span>
              Heart disease model: trained &amp; live
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-[18px] w-[18px] items-center justify-center bg-primary text-[11px] font-bold text-primary-foreground">✓</span>
              Kidney model: trained &amp; live, small dataset
            </li>
            <li className="flex items-center gap-3">
              <span className="h-[18px] w-[18px] border border-foreground/40" />
              Stroke: roadmap, labelled
            </li>
          </ul>
        </FeatureRow>

        <FeatureRow
          index={3}
          icon={LayoutDashboard}
          title="Portals for every role"
          description="Patient and doctor portals with appointments and an admin overview, protected by row-level security."
        >
          <p className="mt-6 font-mono text-xs font-bold uppercase tracking-wider text-foreground/75">
            Patient <span aria-hidden="true" className="mx-1 text-brand">·</span> Doctor{" "}
            <span aria-hidden="true" className="mx-1 text-brand">·</span> Admin
          </p>
        </FeatureRow>
      </div>
    </Section>
  )
}
