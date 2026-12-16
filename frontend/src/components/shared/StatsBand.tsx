"use client"

import { CountUp } from "@/components/shared/CountUp"
import { SlideIn } from "@/components/shared/SlideIn"

/**
 * The landing page's honest-facts band: bare numbers flowing on the
 * paper background between hairlines, no fixed panel (Wadi motion
 * round, 16 Dec 2026, replacing the filled stats box). Purely
 * numeric values (0.8222, 1, 21) count up once when the band first
 * scrolls into view; "SHAP" stays static text. The final value is
 * the initial render state, so SSR and no-JS visitors see the real
 * figures, and reduced-motion users get them immediately. (The
 * count-up itself lives in the shared CountUp component.)
 */
export function StatsBand({ facts }: { facts: { value: string; text: string }[] }) {
  return (
    <div className="border-y border-border py-10 lg:py-12">
      <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {facts.map((f, i) => (
          <SlideIn
            key={f.value}
            direction="up"
            delay={i * 0.09}
            className={[
              "row-flow px-4 py-2",
              // 2-up on sm: left hairline on the right-hand column.
              i % 2 === 1 ? "sm:border-l sm:border-border sm:pl-8" : "",
              // 4-up on lg: left hairline on every column but the first.
              i > 0 ? "lg:border-l lg:border-border lg:pl-8" : "lg:pl-4",
              i === 2 ? "sm:border-l-0 sm:pl-4 lg:border-l lg:pl-8" : "",
            ].join(" ")}
          >
            <span className="block font-display text-[clamp(32px,4.5vw,46px)] font-bold leading-none tracking-tight text-brand-text">
              {/^[\d.]+$/.test(f.value) ? <CountUp text={f.value} /> : f.value}
            </span>
            <span className="mt-2.5 block text-[13.5px] leading-relaxed text-muted-foreground">
              {f.text}
            </span>
          </SlideIn>
        ))}
      </div>
    </div>
  )
}
