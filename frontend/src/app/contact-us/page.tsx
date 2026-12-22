import type { Metadata } from "next"
import { Mail } from "lucide-react"
import { PublicBackdrop, PublicFooter, PublicHeader } from "@/components/shared/PublicChrome"
import { PublicContactForm } from "@/components/shared/PublicContactForm"

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Contact the WhyRisk maintainer about the platform, the diabetes risk model, or an account. Messages are emailed directly to the maintainer.",
  alternates: { canonical: "/contact-us" },
  openGraph: {
    type: "website",
    siteName: "WhyRisk",
    url: "/contact-us",
    title: "Contact: WhyRisk",
    description:
      "Contact the WhyRisk maintainer about the platform, the diabetes risk model, or an account.",
    images: [{ url: "/og-card.png", width: 2400, height: 1260, alt: "WhyRisk: Know your risk. See exactly why." }],
  },
}

/**
 * Public contact page (features round, 2026-10-30). The signed-in
 * dashboard has its own /contact; this one serves visitors who have
 * no account yet. The form posts to /api/contact's rate-limited
 * anonymous path — the same Resend delivery to the maintainer.
 * Chrome mirrors the public model-card page.
 */
export default function PublicContactPage() {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-foreground">
      <PublicBackdrop photo="https://images.unsplash.com/photo-1655913197692-012897652d13?fm=jpg&q=80&w=1600&auto=format&fit=crop" alt="A stethoscope resting on a light blue surface" />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-none focus:bg-brand-text focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <PublicHeader />

      <main id="main-content" className="relative mx-auto max-w-4xl px-5 py-10">
        <p className="text-center text-xs font-medium uppercase tracking-widest text-brand-text">Contact</p>
        <h1 className="mt-2 text-center font-heading text-3xl font-bold tracking-tight">Talk to the maintainer</h1>
        <p className="mx-auto mt-3 max-w-[640px] text-center leading-relaxed text-muted-foreground">
          WhyRisk is an experimental research tool maintained by its developer. Questions about the platform,
          the model, or getting access, send a message here and it lands in the maintainer&apos;s inbox.
        </p>

        <div className="mt-8 flex items-start gap-3 border-y border-foreground/10 py-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center bg-secondary text-brand-text">
            <Mail className="h-5 w-5" />
          </div>
          <div className="text-sm leading-relaxed">
            <p className="font-semibold">Prefer email?</p>
            <p className="text-muted-foreground">
              Write to{" "}
              <a href="mailto:contact@abdulwahid.me" className="font-medium text-brand-text hover:underline">
                contact@abdulwahid.me
              </a>{" "}
              , the same inbox this form delivers to.
            </p>
          </div>
        </div>

        <section className="mt-8" aria-label="Contact form">
          <PublicContactForm />
        </section>

        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          Please do not send patient health information through this form, it is for questions about the
          platform itself. If you are a patient, clinical questions belong with your care team.
        </p>
      </main>

      <PublicFooter />
    </div>
  )
}
