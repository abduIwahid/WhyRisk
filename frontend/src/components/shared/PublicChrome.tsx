import Image from "next/image"
import Link from "next/link"
import BrandMark from "@/components/shared/BrandMark"
import PublicFooterLinks from "@/components/shared/PublicFooterLinks"

/**
 * Shared chrome for the public reading pages (/model-card,
 * /contact-us, /privacy, /terms): one header and one footer, so the
 * public surface cannot drift into per-page variants again (audit
 * E3/E6: the contact/legal header clipped "Create account" at 390px
 * while model-card fit, because each page hand-rolled its own).
 *
 * Mobile rule: below `sm` the header keeps logo + Sign in + Create
 * account only; "The model" stays reachable from the footer links.
 * Every target is at least 44px tall, square edges, primary CTA
 * (white on #05668D is 4.88:1; the accent #00A896 is graphics-only).
 */
export function PublicHeader() {
  return (
    <header className="relative border-b border-border bg-background/80">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3 sm:gap-3 sm:px-5">
        <Link href="/welcome" className="flex min-h-11 items-center gap-2.5">
          <BrandMark className="h-9 w-9 shrink-0" />
          <span className="text-lg font-bold tracking-tight">WhyRisk</span>
        </Link>
        <nav
          aria-label="Public"
          className="flex items-center gap-1 whitespace-nowrap text-[13px] font-medium sm:gap-2 sm:text-sm"
        >
          <Link
            href="/model-card"
            className="link-grow hidden min-h-11 items-center px-2 text-foreground/75 transition hover:text-brand-text sm:flex"
          >
            The model
          </Link>
          <Link
            href="/login"
            className="link-grow flex min-h-11 items-center px-2 text-foreground/75 transition hover:text-brand-text"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="flex min-h-11 shrink-0 items-center bg-primary px-3 font-semibold text-white transition hover:bg-brand-text sm:px-4"
          >
            Create account
          </Link>
        </nav>
      </div>
    </header>
  )
}

export function PublicFooter() {
  return (
    <footer className="relative bg-foreground py-8 text-[#F0F3BD]">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3.5 px-5">
        <span className="flex items-center gap-2.5">
          <BrandMark className="h-9 w-9 shrink-0" />
          <span className="text-lg font-bold tracking-tight text-white">WhyRisk</span>
        </span>
        <PublicFooterLinks
          className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-medium"
          linkClassName="flex min-h-11 items-center text-white underline decoration-[#00A896] decoration-2 underline-offset-4 hover:opacity-80"
        />
        <p className="max-w-[640px] text-xs leading-relaxed opacity-75">
          WhyRisk is an experimental clinical decision-support and research tool. It is not a certified medical
          device and does not replace professional diagnosis. Built during a machine-learning internship at Ezitech
          Institute, Islamabad.
        </p>
      </div>
    </footer>
  )
}

/**
 * One faceless background photograph per public page, background-only
 * under a uniform paper scrim (imagery rule: real photo, no faces,
 * never a framed picture). The animated dot grid runs over it.
 */
export function PublicBackdrop({ photo, alt }: { photo?: string; alt?: string }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {photo ? (
        <Image
          src={photo}
          alt={alt ?? ""}
        fill
        sizes="100vw"
          className="scale-[1.04] object-cover opacity-[0.10] blur-[2px]"
        />
      ) : null}
      <div className="absolute inset-0 bg-background/55" />
      <div className="dot-drift absolute inset-0" />
    </div>
  )
}
