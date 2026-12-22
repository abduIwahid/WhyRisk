"use client"

// Floating AI Assistant button (Wadi, 2026-12-22): a favicon-style
// circular button that floats on every user screen so the agent is
// one tap away without leaving the page. Clicking opens the existing
// chat panel as an overlay (streaming replies included); the panel
// chosen follows the area the user is in (patient portal vs the rest).
// Hidden on the assistant pages themselves (duplicate) and on auth /
// onboarding screens where a chat overlay would be awkward.

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { MessageCircle, Sparkles, X } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import dynamic from "next/dynamic"

// Chat panels (and their markdown/streaming code) load only when the
// user actually opens the overlay — they were in every page's bundle
// via the root layout, including login and the landing page.
const AIChatPanel = dynamic(
  () => import("@/components/shared/AIChatPanel").then((m) => m.AIChatPanel),
  { ssr: false }
)
const PatientChatPanel = dynamic(
  () => import("@/components/shared/PatientChatPanel").then((m) => m.PatientChatPanel),
  { ssr: false }
)

const HIDDEN_PREFIXES = [
  "/assistant",
  "/patient/assistant",
  "/login",
  "/signup",
  "/forgot-password",
  "/update-password",
  "/auth",
  "/onboarding",
  "/pending-approval",
]

export function FloatingAssistant() {
  const pathname = usePathname() || "/"
  const [open, setOpen] = useState(false)
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [isPatient, setIsPatient] = useState(false)
  const [isDoctor, setIsDoctor] = useState(false)

  useEffect(() => {
    let cancelled = false
    const supabase = createClient()
    // getSession reads the local cookie — no network round trip on
    // every page mount just to decide the overlay's sign-in prompt.
    // (The chat API still validates the user server-side.)
    supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return
      setSignedIn(Boolean(data.session?.user))
      // Patient role gets the patient panel (with in-agent booking)
      // on every screen, not only inside /patient (Wadi, 2026-12-22).
      if (data.session?.user) {
        const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.session.user.id).single()
        if (!cancelled) { setIsPatient(profile?.role === "patient"); setIsDoctor(profile?.role === "doctor") }
      }
    }).catch(() => {
      if (!cancelled) setSignedIn(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session?.user))
    })
    return () => {
      cancelled = true
      listener.subscription.unsubscribe()
    }
  }, [])

  // Close the overlay on navigation so it never follows the user
  // into a page where it does not belong.
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  if (HIDDEN_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return null
  }

  const isPatientArea = pathname.startsWith("/patient")

  return (
    <>
      <style>{`
        @keyframes whyrisk-fab-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }
        @keyframes whyrisk-fab-pulse {
          0% { transform: scale(0.92); opacity: 0.75; }
          100% { transform: scale(1.28); opacity: 0; }
        }
        .whyrisk-fab { animation: whyrisk-fab-float 3.2s ease-in-out infinite; }
        .whyrisk-fab-ring { animation: whyrisk-fab-pulse 2.4s ease-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .whyrisk-fab, .whyrisk-fab-ring { animation: none; }
        }
      `}</style>

      {open && (
        <div
          role="dialog"
          aria-label="AI Assistant chat"
          className="fixed z-50 flex flex-col overflow-hidden border bg-background shadow-2xl"
          style={{
            right: "max(1rem, env(safe-area-inset-right))",
            bottom: "calc(5.75rem + env(safe-area-inset-bottom))",
            width: "min(400px, calc(100vw - 2rem))",
            height: "min(560px, calc(100dvh - 8.5rem))",
          }}
        >
          {signedIn ? (
            (isPatientArea || isPatient) ? <PatientChatPanel compact /> : <AIChatPanel compact canUsePatientContext={isDoctor} />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <Sparkles className="h-8 w-8 text-primary" />
              <p className="text-sm leading-relaxed text-muted-foreground">
                Sign in to talk to the WhyRisk AI Assistant. Ask in English or
                Roman Urdu and it replies in the same language.
              </p>
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center bg-primary px-5 text-sm font-semibold text-primary-foreground"
              >
                Sign In
              </Link>
            </div>
          )}
        </div>
      )}

      <div
        className="group fixed z-50"
        style={{
          right: "max(1.25rem, env(safe-area-inset-right))",
          bottom: "calc(1.25rem + env(safe-area-inset-bottom))",
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-[4.25rem] top-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#03394F] px-3 py-1.5 text-[13px] font-semibold text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        >
          AI Assistant
        </span>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-label={open ? "Close AI Assistant" : "Open AI Assistant"}
          aria-expanded={open}
          title="AI Assistant"
          className="whyrisk-fab relative grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_14px_34px_rgba(3,57,79,0.35)] transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A896] focus-visible:ring-offset-2"
        >
          <span
            aria-hidden="true"
            className="whyrisk-fab-ring pointer-events-none absolute inset-0 rounded-full border-2 border-[#00A896]/60"
          />
          {open ? (
            <X className="h-6 w-6" />
          ) : (
            <span className="relative">
              <MessageCircle className="h-7 w-7" />
              <Sparkles className="absolute -right-1.5 -top-1.5 h-3.5 w-3.5 text-[#F0F3BD]" />
            </span>
          )}
        </button>
      </div>
    </>
  )
}
