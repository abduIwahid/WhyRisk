"use client"
import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import Link from "next/link"
import { CheckCircle2, ArrowLeft } from "lucide-react"
import BrandMark from "@/components/shared/BrandMark"
import { AuthPhotoBackdrop } from "@/components/shared/AuthPhotoBackdrop"
import { SlideIn } from "@/components/shared/SlideIn"

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  // Seconds until "Resend" unlocks — Supabase rate-limits reset
  // emails, so an instant resend button only earns an error.
  const [cooldown, setCooldown] = useState(0)

  const supabase = createClient()

  useEffect(() => {
    // The auth callback sends failed/expired recovery links back here
    // as ?error=link-expired so the user sees what happened and can
    // request a fresh link in one step (22 Dec 2026).
    if (new URLSearchParams(window.location.search).get("error") === "link-expired") {
      setError("That reset link has expired or was already used. Enter your email to get a fresh one.")
    }
  }, [])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const sendReset = async () => {
    setLoading(true)
    setError(null)

    // Route the recovery link through the server callback (QA Round 3,
    // auth H1): pointing it straight at /update-password made the flow
    // depend on the requesting browser's PKCE verifier cookie, so a
    // fresh link opened on another device/browser failed and was
    // falsely reported as "expired". The callback exchanges the code /
    // verifies the token server-side and routes to /update-password.
    // The explicit next=/update-password is load-bearing (22 Dec
    // 2026): the PKCE recovery link carries only ?code=..., no
    // type=recovery, so without this the callback could not tell a
    // reset click from a signup confirmation and landed the user on
    // their dashboard with the password unchanged.
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/$/, "")
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${siteUrl}/auth/callback?next=${encodeURIComponent("/update-password")}`,
    })

    if (error) {
      // Never render the raw provider message (QA Round 2, security
      // L1). Rate-limit is the one case worth naming; the rest get one
      // honest sentence and the detail goes to the console.
      const err = error as { message: string; code?: string; status?: number }
      if (
        err.status === 429 ||
        err.code === "over_email_send_rate_limit" ||
        err.code === "over_request_rate_limit" ||
        /rate|too many|only request this after/i.test(err.message)
      ) {
        setError(
          "Reset emails are rate-limited right now (the email service allows only a few per hour). Please wait about an hour, then request one fresh link — repeated tries will not speed it up."
        )
      } else {
        console.error("Password reset failed:", error.message)
        setError("The reset email could not be sent. Please check the address and try again.")
      }
    } else {
      setSent(true)
      setCooldown(60)
    }
    setLoading(false)
  }

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    await sendReset()
  }

  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center gap-6 bg-muted/30 px-4 py-10">
      {/* Step B: same blurred stethoscope backdrop as the login panel,
          behind the card (applied at the page root — the auth pages
          share no panel shell). */}
      <AuthPhotoBackdrop />
      <SlideIn direction="left" className="relative z-10">
        <div className="flex items-center gap-2.5">
          <BrandMark className="h-10 w-10 shrink-0" />
          <span className="text-xl font-bold tracking-tight">WhyRisk</span>
        </div>
      </SlideIn>
      <SlideIn direction="up" delay={0.05} className="relative z-10 w-full max-w-md">
      <div className="w-full max-w-md p-8 space-y-6 bg-card rounded-none border shadow-card">
        {sent ? (
          <div role="status" className="flex flex-col items-center text-center space-y-4 py-4">
            <CheckCircle2 className="h-14 w-14 text-[#1E7A46]" />
            <div>
              <h1 className="text-2xl font-bold">Check your email</h1>
              <p className="text-sm text-muted-foreground mt-2">
                We&apos;ve sent a password reset link to <strong>{email.trim().toLowerCase()}</strong>.
                Follow the link to set a new password. It can only be used once,
                so use the newest email if you request more than one — and check
                your spam folder if it does not arrive in a few minutes.
              </p>
            </div>
            {error && <div role="alert" className="text-destructive text-sm">{error}</div>}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                variant="outline"
                className="mt-2"
                disabled={loading || cooldown > 0}
                onClick={sendReset}
              >
                {loading
                  ? "Sending…"
                  : cooldown > 0
                    ? `Resend link (${cooldown}s)`
                    : "Resend link"}
              </Button>
              <Link href="/login">
                <Button variant="outline" className="mt-2">
                  <ArrowLeft className="h-4 w-4 mr-2" /> Back to Sign In
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="text-center">
              <h1 className="text-2xl font-bold">Reset your password</h1>
              <p className="text-sm text-muted-foreground mt-2">
                Enter your email and we&apos;ll send you a link to reset your password.
              </p>
            </div>

            <form onSubmit={handleReset} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              {error && <div role="alert" className="text-destructive text-sm">{error}</div>}

              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Sending…" : "Send Reset Link"}
              </Button>
            </form>

            <div className="text-center text-sm">
              <Link href="/login" className="inline-flex items-center gap-1 text-primary hover:underline">
                <ArrowLeft className="h-3 w-3" /> Back to Sign In
              </Link>
            </div>
          </>
        )}
      </div>
      </SlideIn>
    </div>
  )
}
