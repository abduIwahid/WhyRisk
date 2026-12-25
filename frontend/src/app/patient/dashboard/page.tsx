"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { createClient } from "@/lib/supabase/client"
import {
  Activity,
  ArrowRight,
  Bot,
  CalendarClock,
  CalendarPlus,
  Footprints,
  Gauge,
  HeartPulse,
  Sparkles,
  Stethoscope,
  UserRound,
} from "lucide-react"
import { PulseLoader } from "@/components/shared/PulseLoader"
import { EmptyState } from "@/components/shared/EmptyState"
import { SlideIn } from "@/components/shared/SlideIn"
import type { ShapFeature } from "@/components/shared/ShapFactorList"
import { appointmentStatusClass, availabilityInfo, severityPillClass, SEVERITY_HEX } from "@/lib/status"
import { APP_TIME_ZONE, fmtDate, fmtDateTime } from "@/lib/dates"
import { doctorDisplayName } from "@/lib/doctor-name"
import { formatShapFactorLabel } from "@/lib/feature-labels"

interface Appointment {
  id: string
  scheduled_at: string
  status: string
  reason: string | null
  created_at: string | null
  doctor: { full_name: string; specialty: string | null } | null
}

interface Doctor {
  id: string
  full_name: string
  specialty: string | null
  department: string | null
  avatar_url: string | null
}

interface Prediction {
  id: string
  disease: string | null
  probability: number | null
  severity: string | null
  created_at: string
}

interface ActivityItem {
  title: string
  detail: string
  at: string
}

function initials(name: string) {
  const clean = name.replace(/^dr\.?\s+/i, "").trim()
  return clean
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "D"
}

function dateParts(iso: string) {
  const d = new Date(iso)
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    weekday: "short",
    timeZone: APP_TIME_ZONE,
  }).formatToParts(d)
  const get = (type: string) => parts.find((p) => p.type === type)?.value || ""
  return { day: get("day"), label: `${get("month")} · ${get("weekday")}` }
}

function shortDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: APP_TIME_ZONE,
  })
}

export default function PatientDashboardPage() {
  const [fullName, setFullName] = useState("")
  const [accountCreatedAt, setAccountCreatedAt] = useState<string | null>(null)
  const [profileFields, setProfileFields] = useState<{ label: string; filled: boolean }[]>([])
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [latest, setLatest] = useState<Prediction | null>(null)
  const [factors, setFactors] = useState<ShapFeature[]>([])
  const [hasRecord, setHasRecord] = useState(false)
  const [loading, setLoading] = useState(true)
  const [sessionError, setSessionError] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setSessionError(true)
        setLoading(false)
        return
      }
      setAccountCreatedAt(user.created_at ?? null)

      const loadRisk = async () => {
        const { data: record, error: recordError } = await supabase
          .from("patients")
          .select("id")
          .eq("user_id", user.id)
          .maybeSingle()
        if (recordError) {
          console.error("Own patient record failed to load:", recordError)
          return
        }
        if (!record) return
        setHasRecord(true)
        const { data: predictions, error: predError } = await supabase
          .from("predictions")
          .select("id, disease, probability, severity, created_at")
          .eq("patient_id", record.id)
          .order("created_at", { ascending: false })
          .limit(1)
        if (predError) {
          console.error("Own predictions failed to load:", predError)
          return
        }
        const first = ((predictions as Prediction[]) || [])[0] ?? null
        setLatest(first)
        if (first) {
          const { data: explanation, error: explError } = await supabase
            .from("explanations")
            .select("shap_payload")
            .eq("prediction_id", first.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle()
          if (explError) console.error("Own explanation failed to load:", explError)
          if (explanation && Array.isArray(explanation.shap_payload)) {
            setFactors(explanation.shap_payload as ShapFeature[])
          }
        }
      }

      const [profileRes, patientProfileRes, apptsRes, doctorsRes] = await Promise.all([
        supabase.from("profiles").select("full_name").eq("id", user.id).single(),
        supabase
          .from("patient_profiles")
          .select("phone, gender, date_of_birth")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("appointments")
          .select("id, scheduled_at, status, reason, created_at, doctor:doctor_id(full_name, specialty)")
          .eq("patient_id", user.id)
          // Latest booked first, matching the appointments list.
          .order("created_at", { ascending: false })
          .order("scheduled_at", { ascending: false })
          .limit(10),
        supabase
          .from("profiles")
          .select("id, full_name, specialty, department, avatar_url, doctors!doctors_user_id_fkey!inner(status)")
          .eq("role", "doctor")
          .eq("doctors.status", "approved")
          .eq("availability_status", "available")
          .order("full_name"),
        loadRisk(),
      ])

      if (profileRes.data) setFullName(profileRes.data.full_name)
      const pp = patientProfileRes.data
      setProfileFields([
        { label: "full name", filled: Boolean(profileRes.data?.full_name) },
        { label: "phone number", filled: Boolean(pp?.phone) },
        { label: "gender", filled: Boolean(pp?.gender) },
        { label: "date of birth", filled: Boolean(pp?.date_of_birth) },
      ])
      if (apptsRes.error) {
        console.error("Appointments failed to load:", apptsRes.error)
        setLoadError(true)
      } else {
        setAppointments((apptsRes.data as unknown as Appointment[]) || [])
      }
      if (doctorsRes.error) {
        console.error("Available doctors failed to load:", doctorsRes.error)
      } else if (doctorsRes.data) {
        setDoctors(doctorsRes.data as Doctor[])
      }
      setLoading(false)
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const upcoming = useMemo(
    () =>
      appointments
        .filter((a) => a.status !== "Cancelled" && new Date(a.scheduled_at).getTime() >= Date.now())
        .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime()),
    [appointments]
  )
  const next = upcoming[0] ?? null
  const profilePct = profileFields.length
    ? Math.round((profileFields.filter((f) => f.filled).length / profileFields.length) * 100)
    : 0
  const missingField = profileFields.find((f) => !f.filled)?.label
  const pct = latest?.probability != null ? Math.round(latest.probability * 100) : null
  const severity = latest?.severity || "Unknown"
  const isNew = !loading && !next && !latest
  const stepsDone = [profilePct === 100, appointments.length > 0, Boolean(latest)].filter(Boolean).length

  const topFactors = useMemo(() => {
    const valid = (Array.isArray(factors) ? factors : []).filter(
      (f) => f && typeof f.feature === "string" && Number.isFinite(Number(f.impact))
    )
    const sorted = [...valid].sort((a, b) => Math.abs(Number(b.impact)) - Math.abs(Number(a.impact))).slice(0, 3)
    const maxAbs = Math.max(...sorted.map((f) => Math.abs(Number(f.impact))), 0.0001)
    return sorted.map((f) => ({
      label: formatShapFactorLabel(f.feature, f.value),
      impact: Number(f.impact),
      width: Math.max(8, (Math.abs(Number(f.impact)) / maxAbs) * 100),
    }))
  }, [factors])

  const activity = useMemo<ActivityItem[]>(() => {
    const items: ActivityItem[] = []
    for (const a of appointments.slice(0, 3)) {
      items.push({
        title: `Appointment ${a.status.toLowerCase()}`,
        detail: `${a.doctor?.full_name ? doctorDisplayName(a.doctor.full_name) : "Doctor to be assigned"} · ${fmtDateTime(a.scheduled_at)}`,
        at: a.created_at || a.scheduled_at,
      })
    }
    if (latest) {
      items.push({
        title: "Risk assessment updated",
        detail: `${latest.disease || "Diabetes"} ${pct != null ? `${pct}%` : ""} · ${severity} · ${fmtDate(latest.created_at)}`,
        at: latest.created_at,
      })
    }
    if (accountCreatedAt) {
      items.push({ title: "Account created", detail: `Welcome to WhyRisk · ${fmtDate(accountCreatedAt)}`, at: accountCreatedAt })
    }
    return items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 4)
  }, [appointments, latest, pct, severity, accountCreatedAt])

  const todayLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: APP_TIME_ZONE,
  })
  const firstName = fullName.split(" ")[0]

  const quickActions = [
    { href: "/patient/appointments/book", icon: CalendarPlus, title: "Book an Appointment", sub: "Find a doctor and schedule a visit" },
    { href: "/patient/risk", icon: Gauge, title: "My Risk", sub: "Your latest assessment and what drives it" },
    { href: "/patient/assistant", icon: Bot, title: "Ask the AI Assistant", sub: "Roman Urdu or English, any time" },
    { href: "/patient/appointments", icon: CalendarClock, title: "My Appointments", sub: "Upcoming and past bookings" },
  ]

  return (
    <div className="space-y-5 lg:space-y-6">
      {/* Greeting band */}
      <SlideIn direction="left">
        <section className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-secondary via-muted to-[#E2EFC9] p-6 sm:p-8">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-text">
            {todayLabel} · Patient Portal
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            {firstName ? `Assalam-o-Alaikum, ${firstName}` : "Assalam-o-Alaikum"}
          </h1>
          <p className="mt-2 max-w-xl font-medium text-muted-foreground">
            {isNew
              ? "Welcome to WhyRisk. Three quick steps and your care journey is set up."
              : "Your next appointment, latest risk assessment and care team — everything in one place."}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/patient/appointments/book"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.98]"
            >
              <CalendarPlus className="h-4 w-4" /> Book an appointment
            </Link>
            <Link
              href="/patient/assistant"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border-[1.5px] border-primary px-5 py-2.5 text-sm font-bold text-primary transition hover:bg-primary/5 active:scale-[0.98]"
            >
              <Sparkles className="h-4 w-4" /> Ask the AI assistant
            </Link>
          </div>
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute -right-2 bottom-2 hidden w-[46%] max-w-[520px] opacity-55 md:block"
            viewBox="0 0 520 90"
            fill="none"
          >
            <path
              d="M0 45 H120 L145 45 160 15 180 75 195 45 H300 L320 45 335 20 352 68 365 45 H520"
              stroke="#00A896"
              strokeWidth="3"
              strokeLinejoin="round"
            />
          </svg>
        </section>
      </SlideIn>

      {sessionError && (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-6 text-center text-sm text-destructive-text">
          Your session has ended. Please{" "}
          <Link href="/login" className="font-semibold underline">sign in again</Link>{" "}
          to see your portal.
        </div>
      )}

      {/* Stat strip */}
      <SlideIn direction="up">
        <section className="grid grid-cols-2 overflow-hidden rounded-2xl border bg-card shadow-card lg:grid-cols-4">
          {[
            {
              label: "Next appointment",
              value: loading ? "…" : next ? shortDateTime(next.scheduled_at).split(",").slice(0, 2).join(",") : "None yet",
              sub: next
                ? `${shortDateTime(next.scheduled_at).split(",").slice(2).join(",").trim()} · ${next.doctor?.full_name ? doctorDisplayName(next.doctor.full_name) : "Doctor to be assigned"}`
                : "Book your first visit below",
            },
            {
              label: "Latest risk",
              value: loading ? "…" : pct != null ? `${pct}%` : "—",
              sub: latest ? `${latest.disease || "Diabetes"} · ${severity}` : "Assessed during your care",
            },
            {
              label: "Doctors available",
              value: loading ? "…" : String(doctors.length),
              sub: "Approved & available now",
            },
            {
              label: "Profile",
              value: loading ? "…" : `${profilePct}%`,
              sub: missingField ? `Add ${missingField} to complete` : "Profile complete",
            },
          ].map((stat, i) => (
            <div
              key={stat.label}
              className={`p-4 sm:p-5 ${i > 0 ? "border-border max-lg:odd:border-l lg:border-l" : ""} ${i >= 2 ? "max-lg:border-t" : ""}`}
            >
              <small className="block text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{stat.label}</small>
              <b className="mt-1 block truncate text-xl sm:text-2xl">{stat.value}</b>
              <span className="block truncate text-[13px] font-medium text-muted-foreground" title={stat.sub}>{stat.sub}</span>
            </div>
          ))}
        </section>
      </SlideIn>

      {/* Getting started — until all three steps are done */}
      {!loading && stepsDone < 3 && (
        <SlideIn direction="up">
          <section className="grid gap-4 md:grid-cols-3">
            {[
              {
                n: "01",
                title: "Complete your profile",
                body: "Phone, gender and date of birth help your care team assess risk accurately.",
                href: "/patient/profile",
                cta: profilePct === 100 ? "Profile complete" : "Complete profile",
                done: profilePct === 100,
                progress: profilePct,
              },
              {
                n: "02",
                title: "Book your first appointment",
                body: "Choose an approved doctor and a time that suits you. Confirmation comes by email.",
                href: "/patient/appointments/book",
                cta: appointments.length > 0 ? "Appointment booked" : "See available doctors",
                done: appointments.length > 0,
                progress: appointments.length > 0 ? 100 : 0,
              },
              {
                n: "03",
                title: "Know your risk, see why",
                body: "After your visit, your assessment and the factors behind it appear under My Risk.",
                href: "/patient/risk",
                cta: latest ? "View my risk" : "How risk works",
                done: Boolean(latest),
                progress: latest ? 100 : 0,
              },
            ].map((step) => (
              <div key={step.n} className="rounded-2xl border border-dashed border-[#B9C48E] bg-card/60 p-5">
                <span
                  className="text-3xl font-bold text-transparent"
                  style={{ WebkitTextStroke: "1.5px #05668D" }}
                >
                  {step.n}
                </span>
                <b className="mt-1.5 block">{step.title}</b>
                <p className="mt-1 text-sm font-medium text-muted-foreground">{step.body}</p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-[#00A896] transition-all" style={{ width: `${step.progress}%` }} />
                </div>
                <Link href={step.href} className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline">
                  {step.cta} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </section>
        </SlideIn>
      )}

      {/* Quick actions */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {quickActions.map((action, i) => (
          <SlideIn key={action.href + action.title} direction="up" delay={i * 0.06} className="h-full">
            <Link
              href={action.href}
              className="group block h-full rounded-2xl border bg-card p-5 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-premium active:scale-[0.98]"
            >
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <action.icon className="h-5 w-5" />
              </span>
              <b className="block">{action.title}</b>
              <span className="text-[13px] font-medium text-muted-foreground">{action.sub}</span>
            </Link>
          </SlideIn>
        ))}
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[1.55fr_1fr]">
        <div className="grid gap-5">
          {/* Next appointment */}
          <SlideIn direction="up">
            <section className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-semibold">
                  <CalendarClock className="h-4 w-4 text-primary" /> Next appointment
                </h2>
                <Link href="/patient/appointments" className="text-sm font-bold text-primary hover:underline">View all</Link>
              </div>
              {loading ? (
                <PulseLoader label="Loading your appointments" />
              ) : loadError ? (
                <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-6 text-center text-sm text-destructive-text">
                  Your appointments could not be loaded. Please reload the page to try again.
                </div>
              ) : next ? (
                <>
                  <div className="flex flex-wrap items-center gap-4 rounded-2xl border bg-muted/45 p-4">
                    <div className="w-16 flex-none rounded-xl border bg-card py-2 text-center">
                      <b className="block text-2xl leading-none text-primary">{dateParts(next.scheduled_at).day}</b>
                      <small className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                        {dateParts(next.scheduled_at).label}
                      </small>
                    </div>
                    <div className="min-w-0 flex-1">
                      <b className="block truncate">
                        {next.doctor?.full_name ? doctorDisplayName(next.doctor.full_name) : "Doctor to be assigned"}
                      </b>
                      <span className="block truncate text-sm font-medium text-muted-foreground">
                        {[next.doctor?.specialty, shortDateTime(next.scheduled_at), next.reason].filter(Boolean).join(" · ")}
                      </span>
                    </div>
                    <span className={`rounded-full border px-3 py-1 text-xs font-bold ${appointmentStatusClass(next.status)}`}>
                      {next.status}
                    </span>
                  </div>
                  {upcoming.length > 1 && (
                    <div className="mt-3 space-y-2">
                      {upcoming.slice(1).map((a) => (
                        <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/10 px-4 py-3">
                          <p className="text-sm font-medium">
                            {a.doctor?.full_name ? doctorDisplayName(a.doctor.full_name) : "Doctor to be assigned"}
                            <span className="ml-2 text-xs font-normal text-muted-foreground">{fmtDateTime(a.scheduled_at)}</span>
                          </p>
                          <span className={`rounded-full border px-3 py-1 text-xs font-medium ${appointmentStatusClass(a.status)}`}>{a.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="mt-3 text-[13px] font-medium text-muted-foreground">
                    A confirmation email is sent to your inbox when you book. Arrive 10 minutes early and bring your latest reports.
                  </p>
                </>
              ) : (
                <EmptyState
                  icon={CalendarClock}
                  title="No upcoming appointments"
                  description="When you book a visit it will appear here with doctor, time and status. Booking takes under a minute."
                  actionLabel="Book an Appointment"
                  actionHref="/patient/appointments/book"
                />
              )}
            </section>
          </SlideIn>

          {/* Risk summary */}
          <SlideIn direction="up">
            <section className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-semibold">
                  <Gauge className="h-4 w-4 text-primary" /> Risk summary
                </h2>
                <Link href="/patient/risk" className="text-sm font-bold text-primary hover:underline">Open My Risk</Link>
              </div>
              {loading ? (
                <PulseLoader label="Loading your risk summary" />
              ) : latest ? (
                <>
                  <div className="flex flex-wrap items-center gap-5">
                    <div
                      className="grid h-[118px] w-[118px] flex-none place-items-center rounded-full"
                      style={{
                        background: `conic-gradient(${SEVERITY_HEX[severity as keyof typeof SEVERITY_HEX] || "#00A896"} 0 ${pct ?? 0}%, rgb(var(--muted)) ${pct ?? 0}% 100%)`,
                      }}
                      role="img"
                      aria-label={`${latest.disease || "Diabetes"} risk ${pct ?? "unknown"} percent, ${severity} severity`}
                    >
                      <span className="grid h-[90px] w-[90px] place-items-center rounded-full bg-card text-center">
                        <span>
                          <b className="block text-[26px] leading-none">{pct != null ? `${pct}%` : "—"}</b>
                          <small className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                            {latest.disease || "Diabetes"}
                          </small>
                        </span>
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className={`inline-block rounded-full border px-3 py-1 text-xs font-bold ${severityPillClass[severity] ?? ""}`}>
                        {severity} severity
                      </span>
                      <p className="mt-2.5 font-semibold">Assessed {fmtDate(latest.created_at)} by your care team.</p>
                      <p className="mt-1 text-[13px] font-medium text-muted-foreground">
                        This is decision support, not a diagnosis. Your doctor reviews every result.
                      </p>
                    </div>
                  </div>
                  {topFactors.length > 0 && (
                    <>
                      <div className="mt-5 grid gap-2.5">
                        {topFactors.map((f) => (
                          <div key={f.label} className="grid grid-cols-[minmax(0,1fr)_44px] items-center gap-x-3 gap-y-1 text-[13px] font-semibold sm:grid-cols-[180px_1fr_44px]">
                            <span className="truncate" title={f.label}>{f.label}</span>
                            <span className="order-3 col-span-2 h-2 overflow-hidden rounded-full bg-muted sm:order-none sm:col-span-1">
                              <span
                                className="block h-full rounded-full"
                                style={{ width: `${f.width}%`, background: f.impact >= 0 ? "#D97706" : "#00A896" }}
                              />
                            </span>
                            <span className="text-right font-mono text-xs">
                              {f.impact > 0 ? "+" : ""}{f.impact.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <p className="mt-3 text-[13px] font-medium text-muted-foreground">
                        Top factors behind your score (SHAP). Amber raises risk, teal lowers it.
                      </p>
                    </>
                  )}
                </>
              ) : (
                <EmptyState
                  icon={Activity}
                  title="No risk assessment yet"
                  description={
                    hasRecord
                      ? "Your care team has not run a risk assessment on your record yet. Your latest result and the reasons behind it will show here."
                      : "Your account is not linked to a clinical record yet. After your first visit, your score and the reasons behind it will show here — never a made-up number."
                  }
                  actionLabel="Book a visit to get assessed"
                  actionHref="/patient/appointments/book"
                />
              )}
            </section>
          </SlideIn>
        </div>

        <div className="grid gap-5">
          {/* Health guidance */}
          <SlideIn direction="up">
            <section className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
              <h2 className="mb-4 flex items-center gap-2 font-semibold">
                <HeartPulse className="h-4 w-4 text-primary" /> Health guidance
              </h2>
              <div className="grid gap-3">
                {[
                  { icon: Footprints, title: "Walk after meals", body: "A 10-minute walk after eating helps control blood sugar." },
                  { icon: Activity, title: "Know your numbers", body: "BMI, blood pressure and HbA1c — ask at your next visit." },
                  { icon: Stethoscope, title: "Not sure which doctor?", body: "Describe symptoms to the AI assistant, it points you to the right specialist." },
                ].map((tip) => (
                  <div key={tip.title} className="flex gap-3 rounded-xl bg-secondary/55 p-3.5">
                    <tip.icon className="mt-0.5 h-[18px] w-[18px] flex-none text-brand-text" />
                    <div>
                      <b className="block text-sm">{tip.title}</b>
                      <span className="text-[13px] font-medium text-muted-foreground">{tip.body}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </SlideIn>

          {/* Recent activity */}
          <SlideIn direction="up">
            <section className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
              <h2 className="mb-2 flex items-center gap-2 font-semibold">
                <UserRound className="h-4 w-4 text-primary" /> Recent activity
              </h2>
              {loading ? (
                <PulseLoader label="Loading recent activity" />
              ) : activity.length > 0 ? (
                <div>
                  {activity.map((item, i) => (
                    <div key={`${item.title}-${item.at}-${i}`} className="flex gap-3.5 border-b border-dashed border-border py-3 last:border-0">
                      <span className="mt-[7px] h-2.5 w-2.5 flex-none rounded-full bg-[#00A896]" />
                      <div className="min-w-0">
                        <b className="block text-sm">{item.title}</b>
                        <span className="block truncate text-[13px] font-medium text-muted-foreground" title={item.detail}>{item.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-3 text-sm font-medium text-muted-foreground">
                  Nothing here yet. Complete your profile, then book a visit to get started.
                </p>
              )}
            </section>
          </SlideIn>
        </div>
      </div>

      {/* Available doctors */}
      <SlideIn direction="up">
        <section>
          <div className="mb-3.5 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold">
              <Stethoscope className="h-4 w-4 text-primary" /> Available doctors
            </h2>
            <Link href="/patient/appointments/book" className="inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline">
              Book appointment <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {loading ? (
            <PulseLoader label="Loading available doctors" />
          ) : doctors.length === 0 ? (
            <div className="rounded-2xl border bg-card p-6 text-center text-sm font-medium text-muted-foreground shadow-card">
              No approved doctors are available right now. Please check back shortly.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {doctors.slice(0, 8).map((doctor) => (
                <div key={doctor.id} className="rounded-2xl border bg-card p-[18px] shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-premium">
                  {doctor.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={doctor.avatar_url} alt={doctorDisplayName(doctor.full_name)} className="mb-2.5 h-12 w-12 rounded-full border object-cover" loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="mb-2.5 grid h-12 w-12 place-items-center rounded-full border bg-secondary font-bold text-primary">
                      {initials(doctor.full_name)}
                    </span>
                  )}
                  <b className="block truncate" title={doctorDisplayName(doctor.full_name)}>{doctorDisplayName(doctor.full_name)}</b>
                  <span className="mb-2.5 block truncate text-[13px] font-medium text-muted-foreground">
                    {doctor.specialty || doctor.department || "General Medicine"}
                  </span>
                  <div className="flex items-center justify-between">
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${availabilityInfo("available").className}`}>
                      Available
                    </span>
                    <Link
                      href={`/patient/appointments/book?doctor=${doctor.id}`}
                      className="inline-flex items-center gap-1 text-[13px] font-bold text-primary hover:underline"
                    >
                      Book <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </SlideIn>
    </div>
  )
}
