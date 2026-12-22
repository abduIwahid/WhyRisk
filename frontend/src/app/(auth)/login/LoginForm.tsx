"use client"
import { useState, type FormEvent } from "react"
import { CornerAccents } from "@/components/shared/CornerAccents"
import { createClient } from "@/lib/supabase/client"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import Link from "next/link"
import { AtSign, Lock, Eye, EyeOff } from "lucide-react"
import BrandMark from "@/components/shared/BrandMark"
import { AuthPhotoBackdrop } from "@/components/shared/AuthPhotoBackdrop"
import { SlideIn } from "@/components/shared/SlideIn"

// Google sign-in is NOT enabled in the Supabase project yet — rendering
// the button sends users to a raw provider error page. The OAuth code
// path below stays intact; flip this to true once the provider is
// configured in Supabase Auth.
const GOOGLE_OAUTH_ENABLED = false

/**
 * Client sign-in form. The page (server component) passes the
 * `next` / `error` query values in as props, so this form is part
 * of the SSR HTML instead of a Suspense loading splash: a visitor
 * on a slow phone, or with JS still loading, sees the real form
 * immediately (audit E2). Auth behaviour is unchanged.
 */
export function LoginForm({
  nextParam,
  rawUrlError,
}: {
  nextParam: string | null
  rawUrlError: string | null
}) {
  const [portal, setPortal] = useState<"patient" | "doctor">("patient")
  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Resend-confirmation flow: shown when sign-in fails because the
  // email was never confirmed (or the callback link expired). Without
  // it, a lost/expired confirmation email was a permanent lockout —
  // there was no resend path anywhere in the product (QA Round 2,
  // new-signup F1).
  const [showResend, setShowResend] = useState(false)
  const [resendBusy, setResendBusy] = useState(false)
  const [resendMsg, setResendMsg] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [oauthLoading, setOauthLoading] = useState<"google" | null>(null)
  const router = useRouter()
  // The ?error= param is user-editable text in a URL — only ever render
  // the exact messages this app itself produces (middleware portal
  // guards, the auth callback). Anything else is treated as no message,
  // so a crafted link can't put arbitrary "official" text on the
  // sign-in page.
  const ALLOWED_URL_ERRORS = new Set([
    "This area is for doctors only.",
    "This area is for patients only.",
    "Could not confirm your account. Please try again.",
  ])
  const callbackError = rawUrlError && ALLOWED_URL_ERRORS.has(rawUrlError) ? rawUrlError : null

  const supabase = createClient()

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setShowResend(false)
    setResendMsg(null)

    // Email only. A phone-credential branch lived here for two rounds
    // while phone sign-in was never enabled for email-signed-up
    // accounts (the number is profile metadata, not a credential) —
    // it only ever produced a raw provider error (QA Round 2, F2).
    const { data, error } = await supabase.auth.signInWithPassword({ email: identifier, password })

    if (error) {
      // Provider messages are mapped to the app's own sentences; the
      // not-confirmed case additionally offers the resend action.
      if (/email not confirmed/i.test(error.message)) {
        setError("Your email address hasn't been confirmed yet. Use the link in the confirmation email we sent you, or resend it below.")
        setShowResend(true)
      } else if (/invalid login credentials/i.test(error.message)) {
        setError("That email and password don't match our records. Please check them and try again.")
      } else {
        console.error("Sign-in failed:", error.message)
        setError("Sign-in failed. Please try again.")
      }
      setLoading(false)
      return
    }

    // Enforced again server-side by middleware — this just gives a fast,
    // portal-specific error instead of a silent redirect after the fact.
    // Profile + doctor-status in ONE parallel batch: serial awaits
    // here added a full Supabase round trip to every doctor login.
    const [{ data: profile }, { data: doctor }] = await Promise.all([
      supabase.from("profiles").select("role").eq("id", data.user.id).single(),
      supabase.from("doctors").select("status").eq("user_id", data.user.id).maybeSingle(),
    ])

    const staffRoles = ["doctor", "super_admin", "hospital_admin", "nurse", "data_scientist"]
    const actualRole = profile?.role

    if (!actualRole) {
      // Signed in, but no profile row resolved (e.g. a first-time OAuth
      // signup whose setup isn't finished) — onboarding is where the
      // profile gets completed, not a portal-mismatch error.
      router.push("/onboarding")
      setLoading(false)
      return
    }

    // scope: 'local' (QA Round 3, auth M2): the default signOut scope is
    // 'global', which revoked the user's sessions on EVERY device as a
    // side effect of picking the wrong portal tab in this browser.
    if (portal === "doctor" && !staffRoles.includes(actualRole)) {
      await supabase.auth.signOut({ scope: "local" })
      setError("This account is registered as a Patient. Please sign in through the Patient Portal.")
      setLoading(false)
      return
    }

    if (portal === "patient" && actualRole !== "patient") {
      await supabase.auth.signOut({ scope: "local" })
      setError("This account is registered as a staff account. Use the Doctor Portal to sign in.")
      setLoading(false)
      return
    }

    if (actualRole === "doctor") {
      // One policy at every door (QA Round 3, auth M4 / onboarding O-9):
      // middleware and the auth callback KEEP the session and route an
      // unapproved doctor to /pending-approval, whose page needs the
      // session to show the status. Signing out here made that page
      // unreachable via the primary sign-in flow. Any status other than
      // "approved" — including a missing doctors row — routes the same
      // way, matching middleware.
      if (doctor?.status !== "approved") {
        router.push("/pending-approval")
        setLoading(false)
        return
      }
    }

    // Honour the deep link the middleware bounce preserved (QA Round 3,
    // auth L1) — but only inside the signed-in role's own area, and only
    // as a clean same-site path.
    let destination = actualRole === "patient" ? "/patient/dashboard" : "/dashboard"
    if (
      nextParam &&
      nextParam.startsWith("/") &&
      !nextParam.startsWith("//") &&
      !/[\u0000-\u0020\\]/.test(nextParam) &&
      (actualRole === "patient" ? nextParam.startsWith("/patient") : !nextParam.startsWith("/patient"))
    ) {
      destination = nextParam
    }
    // No router.refresh() here: push already fetches the destination
    // server render; refresh forced a second full render of it.
    router.push(destination)
    setLoading(false)
  }

  const handleResendConfirmation = async () => {
    if (!identifier.includes("@")) {
      setResendMsg("Enter your account email above first, then resend the confirmation.")
      return
    }
    setResendBusy(true)
    setResendMsg(null)
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: identifier,
      options: { emailRedirectTo: `${siteUrl}/auth/callback` },
    })
    if (error) {
      console.error("Resend confirmation failed:", error.message)
      setResendMsg("The confirmation email could not be resent. Please wait a minute and try again.")
    } else {
      setResendMsg("Confirmation email sent. Check your inbox (and spam folder) for a fresh link.")
    }
    setResendBusy(false)
  }

  const handleOAuth = async (provider: "google") => {
    setOauthLoading(provider)
    setError(null)
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin
    // No explicit `next` here — /auth/callback resolves the right home by
    // the user's actual role/status, whether they're a patient, a returning
    // approved doctor, or (for a first-time Google doctor signup)
    // gets routed into the doctor verification form automatically.
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${siteUrl}/auth/callback` },
    })
    if (error) {
      // Never render the raw provider message (QA Round 2, security
      // L1) — the detail goes to the console, the user gets a sentence.
      console.error("Google sign-in failed:", error.message)
      setError("Google sign-in could not be started. Please try again, or sign in with your email and password.")
      setOauthLoading(null)
    }
  }

  return (
    <SlideIn direction="up" className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-background px-4 py-10">
      <div aria-hidden="true" className="dot-drift pointer-events-none absolute inset-0" />
      <div className="relative z-10 grid w-full max-w-5xl grid-cols-1 overflow-hidden rounded-none border border-border shadow-premium md:grid-cols-2">
        <CornerAccents flush className="z-20 border-primary/60" />
        {/* Brand / marketing panel */}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-[#026B78] p-10 text-white md:flex">
          {/* Step B: stethoscope photo as the panel's blurred backdrop
              under a deep-blue tint — background only, the feature list
              above it stays crisp. */}
          <AuthPhotoBackdrop tintClassName="bg-[#026B78]/[0.92]" />
          <BrandMark variant="glyph" className="pointer-events-none absolute -bottom-14 -right-10 h-72 w-72 opacity-[0.06]" />
          <SlideIn direction="left" className="relative z-10">
            <div className="flex items-center gap-2.5">
              <BrandMark variant="glyph" className="h-10 w-10 shrink-0" />
              <span className="text-xl font-bold tracking-tight">WhyRisk</span>
            </div>
          </SlideIn>
          <SlideIn direction="left" delay={0.1} className="relative z-10">
          <div className="space-y-5">
            <h2 className="font-heading text-3xl font-bold leading-tight">
              Clinical intelligence, delivered with confidence.
            </h2>
            <p className="max-w-sm text-sm leading-6 text-white/80">
              A trained diabetes risk model with explainable AI, every score shows the factors behind it, in one secure workspace for care teams.
            </p>
            <ul className="space-y-3 text-sm text-white/85">
              <li className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-brand" /> Diabetes risk prediction</li>
              <li className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-brand" /> SHAP-powered explainability</li>
              <li className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-brand" /> Role-based access for patients, doctors and admins</li>
            </ul>
          </div>
          </SlideIn>
          <SlideIn direction="left" delay={0.2} className="relative z-10">
            <p className="text-xs text-white/85">One workspace for patients, doctors and admins.</p>
          </SlideIn>
        </div>

        {/* Form panel */}
        <div className="flex flex-col justify-center bg-card px-8 py-10 md:px-12 md:py-12">
          <SlideIn direction="up" delay={0.05}>
          <div className="space-y-6">
            {/* Brand lockup for small screens — the brand panel is hidden there */}
            <div className="flex items-center gap-2.5 md:hidden">
              <BrandMark className="h-10 w-10 shrink-0" />
              <span className="text-xl font-bold tracking-tight">WhyRisk</span>
            </div>
            <div className="space-y-2">
              <p className="eyebrow">Welcome back</p>
              <h1 className="font-heading text-3xl font-bold text-foreground">Sign in to your workspace</h1>
              <p className="max-w-xl text-sm leading-6 text-muted-foreground">
                Securely access your AI healthcare workspace and resume your patient insights in one place.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-none border border-border bg-muted/40 p-1">
              <button
                type="button"
                aria-pressed={portal === "patient"}
                onClick={() => { setPortal("patient"); setError(null) }}
                className={`rounded-none px-4 py-2.5 text-sm font-semibold transition-all duration-200 active:scale-[0.98] ${
                  portal === "patient" ? "bg-brand-text text-white shadow-md" : "text-muted-foreground hover:bg-background/60 hover:text-foreground"
                }`}
              >
                Patient Portal
              </button>
              <button
                type="button"
                aria-pressed={portal === "doctor"}
                onClick={() => { setPortal("doctor"); setError(null) }}
                className={`rounded-none px-4 py-2.5 text-sm font-semibold transition-all duration-200 active:scale-[0.98] ${
                  portal === "doctor" ? "bg-brand-text text-white shadow-md" : "text-muted-foreground hover:bg-background/60 hover:text-foreground"
                }`}
              >
                Doctor Portal
              </button>
            </div>

            <form onSubmit={handleLogin} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="identifier">Email</Label>
                <div className="flex items-center gap-3 rounded-none border border-border bg-muted/40 px-3 py-3 transition-all duration-200 hover:border-primary/40 hover:bg-muted/60 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring">
                  <AtSign className="h-5 w-5 shrink-0 text-muted-foreground" />
                  <Input
                    id="identifier"
                    type="email"
                    aria-invalid={!!error}
                    aria-describedby={error ? "login-error" : undefined}
                    autoComplete="email"
                    value={identifier}
                    onChange={e => setIdentifier(e.target.value)}
                    placeholder="Enter your email"
                    required
                    className="border-0 bg-transparent px-0 text-base sm:text-sm placeholder:text-muted-foreground focus-visible:ring-0 [&::-ms-clear]:hidden [&::-ms-reveal]:hidden"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <Label htmlFor="password">Password</Label>
                  <Link href="/forgot-password" className="flex min-h-11 items-center text-sm text-brand-text hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <div className="flex items-center gap-3 rounded-none border border-border bg-muted/40 px-3 py-3 transition-all duration-200 hover:border-primary/40 hover:bg-muted/60 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring">
                  <Lock className="h-5 w-5 shrink-0 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    aria-invalid={!!error}
                    aria-describedby={error ? "login-error" : undefined}
                    autoComplete="current-password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    className="border-0 bg-transparent px-0 text-base sm:text-sm placeholder:text-muted-foreground focus-visible:ring-0 [&::-ms-clear]:hidden [&::-ms-reveal]:hidden"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(prev => !prev)}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-none text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              {callbackError && <div role="alert" className="rounded-none border border-[#D97706]/30 bg-[#FDF0DC] px-4 py-3 text-sm text-[#A85008]">{callbackError}</div>}
              {error && (
                <div id="login-error" role="alert" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-none bg-destructive/10 px-4 py-3 text-sm text-destructive-text">
                  <span>{error}</span>
                  <Link href="/forgot-password" className="shrink-0 font-medium underline underline-offset-2">
                    Forgot password?
                  </Link>
                </div>
              )}
              {(showResend || callbackError === "Could not confirm your account. Please try again.") && (
                <div className="rounded-none border border-border bg-muted/40 px-4 py-3 text-sm">
                  <p className="text-muted-foreground">Didn&apos;t get the confirmation email, or has the link expired?</p>
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={resendBusy}
                    className="mt-1 flex min-h-11 items-center font-medium text-brand-text hover:underline disabled:opacity-60"
                  >
                    {resendBusy ? "Sending…" : "Resend confirmation email"}
                  </button>
                  {resendMsg && <p role="status" className="mt-1 text-muted-foreground">{resendMsg}</p>}
                </div>
              )}

              <Button type="submit" className="w-full py-3" disabled={loading}>
                {loading ? "Signing in…" : portal === "doctor" ? "Sign In as Doctor" : "Sign In"}
              </Button>
            </form>

            {GOOGLE_OAUTH_ENABLED && (
              <>
                <div className="flex items-center gap-3 text-xs font-medium text-muted-foreground">
                  <span className="h-px flex-1 bg-border" /> or continue with <span className="h-px flex-1 bg-border" />
                </div>
                <div className="grid grid-cols-1 gap-3">
                  <button
                    type="button"
                    onClick={() => handleOAuth("google")}
                    disabled={oauthLoading !== null}
                    className="flex items-center justify-center gap-2 rounded-none border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-all duration-200 hover:-translate-y-px hover:bg-muted hover:shadow-md active:scale-[0.98] disabled:opacity-60"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.25 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.85A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.05H2.18a11 11 0 0 0 0 9.9z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1a11 11 0 0 0-9.82 6.05l3.66 2.85C6.71 7.31 9.14 5.38 12 5.38z"/></svg>
                    Google
                  </button>
                </div>
                {portal === "doctor" && (
                  <p className="text-center text-xs text-muted-foreground">
                    Signing in as a doctor for the first time via Google? You&apos;ll be asked to complete a short verification form.
                  </p>
                )}
              </>
            )}

            <div className="text-center text-sm text-muted-foreground">
              Don&apos;t have an account?{' '}
              <Link href="/signup" className="font-medium text-brand-text hover:underline">
                Sign up
              </Link>
            </div>
          </div>
          </SlideIn>
        </div>
      </div>
    </SlideIn>
  )
}
