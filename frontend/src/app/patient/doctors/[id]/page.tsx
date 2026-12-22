"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { PulseLoader } from "@/components/shared/PulseLoader"
import { SlideIn } from "@/components/shared/SlideIn"
import { availabilityInfo } from "@/lib/status"
import { doctorDisplayName } from "@/lib/doctor-name"
import { ArrowLeft, BadgeCheck, MapPin, Star, Stethoscope } from "lucide-react"

interface DoctorProfile {
  id: string
  full_name: string
  specialty: string | null
  department: string | null
  availability_status: string | null
  bio: string | null
  consultation_fee: number | null
  avatar_url: string | null
  services: string[] | null
  hospitals?: { name: string } | null
  doctors?: { specialization: string | null; experience: number | null; hospital: string | null; status: string }[] | null
}
interface Review {
  id: string
  patient_id: string
  rating: number
  review: string | null
  patient_display_name: string | null
  is_demo: boolean
  created_at: string
}

function Stars({ value, size = "h-4 w-4" }: { value: number; size?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`${size} ${n <= Math.round(value) ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} />
      ))}
    </span>
  )
}

export default function PatientDoctorProfilePage() {
  const params = useParams()
  const doctorId = String(params?.id || "")
  const supabase = createClient()
  const [doctor, setDoctor] = useState<DoctorProfile | null>(null)
  const [reviews, setReviews] = useState<Review[]>([])
  const [loading, setLoading] = useState(true)
  const [canReview, setCanReview] = useState(false)
  const [myId, setMyId] = useState<string | null>(null)
  const [rating, setRating] = useState(5)
  const [text, setText] = useState("")
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const load = async () => {
    const [{ data: doc }, { data: revs }, { data: auth }] = await Promise.all([
      supabase.from("profiles")
        .select("id, full_name, specialty, department, availability_status, bio, consultation_fee, avatar_url, services, hospitals(name), doctors!doctors_user_id_fkey(specialization, experience, hospital, status)")
        .eq("id", doctorId).eq("role", "doctor").maybeSingle(),
      supabase.from("doctor_reviews").select("id, patient_id, rating, review, patient_display_name, is_demo, created_at")
        .eq("doctor_id", doctorId).order("created_at", { ascending: false }),
      supabase.auth.getUser(),
    ])
    setDoctor((doc as unknown as DoctorProfile) || null)
    setReviews((revs as Review[]) || [])
    const uid = auth?.user?.id || null
    setMyId(uid)
    if (uid) {
      const { data: appt } = await supabase.from("appointments").select("id")
        .eq("patient_id", uid).eq("doctor_id", doctorId)
        .in("status", ["Requested", "Confirmed", "Completed"]).limit(1)
      setCanReview(Boolean(appt && appt.length > 0))
      const mine = ((revs as Review[]) || []).find((r) => r.patient_id === uid)
      if (mine) { setRating(mine.rating); setText(mine.review || "") }
    }
    setLoading(false)
  }
  useEffect(() => { load() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [doctorId])

  const submit = async () => {
    if (!myId) return
    setSaving(true); setMessage(null)
    const { data: me } = await supabase.from("profiles").select("full_name").eq("id", myId).maybeSingle()
    const { error } = await supabase.from("doctor_reviews").upsert(
      { doctor_id: doctorId, patient_id: myId, rating, review: text.trim() || null, patient_display_name: me?.full_name || "Patient", is_demo: false, updated_at: new Date().toISOString() },
      { onConflict: "doctor_id,patient_id" }
    )
    setSaving(false)
    if (error) setMessage("Review could not be saved. You can review a doctor after booking an appointment with them.")
    else { setMessage("Thank you, your review has been saved."); load() }
  }

  if (loading) return <PulseLoader label="Loading doctor profile" />
  if (!doctor) return (
    <div className="mx-auto max-w-3xl rounded-xl border bg-card p-6 text-center shadow-card">
      <p className="font-semibold">Doctor not found</p>
      <Link href="/patient/doctors" className="mt-2 inline-block text-sm font-semibold text-primary underline">Back to doctors</Link>
    </div>
  )
  const info = availabilityInfo(doctor.availability_status)
  const name = doctorDisplayName(doctor.full_name) || "Doctor"
  const docRow = doctor.doctors?.[0]
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0
  const satisfied = reviews.length ? Math.round((reviews.filter((r) => r.rating >= 4).length / reviews.length) * 100) : 0

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <Link href="/patient/doctors" className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
        <ArrowLeft className="h-4 w-4" /> All doctors
      </Link>
      <SlideIn direction="up">
        <section className="rounded-xl border bg-card p-5 shadow-card">
          <div className="flex flex-wrap items-start gap-4">
            {doctor.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={doctor.avatar_url} alt={name} className="h-16 w-16 shrink-0 rounded-full object-cover" />
            ) : (
              <div aria-hidden className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
                {name.replace(/^dr\.?\s+/i, "").split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("")}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight">
                {name}
                {docRow?.status === "approved" && <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary"><BadgeCheck className="h-3.5 w-3.5" /> Verified</span>}
              </h1>
              <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground"><Stethoscope className="h-4 w-4" /> {doctor.specialty || docRow?.specialization || doctor.department || "General Medicine"}{docRow?.experience ? ` · ${docRow.experience} years experience` : ""}</p>
              {(doctor.hospitals?.name || docRow?.hospital) && <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-4 w-4" /> {doctor.hospitals?.name || docRow?.hospital}</p>}
              {reviews.length > 0 && (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <Stars value={avg} /> <strong>{avg.toFixed(1)}</strong>
                  <span className="text-muted-foreground">({reviews.length} reviews · {satisfied}% satisfied)</span>
                </p>
              )}
            </div>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${info.className}`}>{info.label}</span>
          </div>
          {doctor.bio && <p className="mt-4 text-sm leading-relaxed">{doctor.bio}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {doctor.consultation_fee ? <p className="text-sm"><span className="text-muted-foreground">Consultation fee</span> <strong>Rs. {Number(doctor.consultation_fee).toLocaleString()}</strong></p> : null}
            {Array.isArray(doctor.services) && doctor.services.map((s) => (
              <span key={s} className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{s}</span>
            ))}
          </div>
          {info.bookable ? (
            <Link href={`/patient/appointments/book?doctor=${doctor.id}`} className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:opacity-90">
              Book appointment with {name}
            </Link>
          ) : (
            <p className="mt-5 text-sm text-muted-foreground">This doctor is not accepting appointments right now.</p>
          )}
        </section>
      </SlideIn>

      <section className="rounded-xl border bg-card p-5 shadow-card">
        <h2 className="text-lg font-bold">Patient reviews</h2>
        {reviews.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No reviews yet. Book an appointment and share your experience.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {reviews.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Stars value={r.rating} size="h-3.5 w-3.5" />
                  <span className="text-sm font-semibold">{r.patient_display_name || "Patient"}</span>
                  {r.is_demo && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Demo review</span>}
                  <span className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</span>
                </div>
                {r.review && <p className="mt-1 text-sm">{r.review}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border bg-card p-5 shadow-card">
        <h2 className="text-lg font-bold">Write a review</h2>
        {canReview ? (
          <div className="mt-3 space-y-3">
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Your rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} stars`} className="p-1">
                  <Star className={`h-7 w-7 ${n <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} />
                </button>
              ))}
            </div>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={1000}
              placeholder="How was your experience with this doctor?"
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            {message && <p className="text-sm font-medium">{message}</p>}
            <button type="button" onClick={submit} disabled={saving}
              className="inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
              {saving ? "Saving..." : "Submit review"}
            </button>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            Reviews are open to patients who have booked an appointment with this doctor, so every review stays genuine.
            {info.bookable && <> <Link href={`/patient/appointments/book?doctor=${doctor.id}`} className="font-semibold text-primary underline">Book an appointment</Link> first.</>}
          </p>
        )}
      </section>
    </div>
  )
}
