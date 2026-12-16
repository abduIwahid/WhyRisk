import type { ReactNode } from "react"
import { PublicBackdrop, PublicFooter, PublicHeader } from "@/components/shared/PublicChrome"

/**
 * Shared chrome for the public legal pages (/privacy, /terms) —
 * header and footer mirror the other public pages (/contact-us,
 * /model-card) so the public surface stays one consistent system.
 */
export default function LegalPage({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string
  title: string
  children: ReactNode
}) {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-foreground">
      <PublicBackdrop />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-none focus:bg-brand-text focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <PublicHeader />

      <main id="main-content" className="relative mx-auto max-w-4xl px-5 py-10">
        <p className="text-center text-xs font-medium uppercase tracking-widest text-brand-text">{eyebrow}</p>
        <h1 className="mt-2 text-center font-heading text-3xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-center text-sm text-muted-foreground">Last updated: 30 October 2026</p>
        {children}
      </main>

      <PublicFooter />
    </div>
  )
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="font-heading text-xl font-bold tracking-tight">{title}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-muted-foreground">{children}</div>
    </section>
  )
}

export function LegalList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  )
}
