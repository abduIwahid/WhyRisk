"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { createClient } from "@/lib/supabase/client"
import { PulseLoader } from "@/components/shared/PulseLoader"
import { SlideIn } from "@/components/shared/SlideIn"
import { availabilityInfo } from "@/lib/status"
import { doctorDisplayName } from "@/lib/doctor-name"
import { MapPin, Search, Star, Stethoscope } from "lucide-react"

interface Doctor {
  id: string
  full_name: string
  specialty: string | null
  department: string | null
  availability_status: string | null
  avatar_url: string | null
  hospitals?: { name: string } | null
}

function initials(name: string) {
  const clean = name.replace(/^dr\.?\s+/i, "").trim()
  return clean.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || "").join("") || "D"
}

export default function PatientDoctorsPage() {
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [query, setQuery] = useState("")
  const [ratings, setRatings] = useState<Record<string, { avg: number; count: number }>>({})
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      // Approved doctors only — the same directory source the booking
      // page uses. Availability is shown honestly; only available
      // doctors get a Book button.
      const first = await supabase
        .from("profiles")
        .select("id, full_name, specialty, department, availability_status, avatar_url, hospitals(name), doctors!doctors_user_id_fkey!inner(status)")
        .eq("role", "doctor")
        .eq("doctors.status", "approved")
        .order("full_name")
      let data: unknown = first.data
      let error: unknown = first.error
      if (error) {
        // Hospital join unavailable under RLS — list doctors without it
        // rather than failing the whole page.
        const retry = await supabase
          .from("profiles")
          .select("id, full_name, specialty, department, availability_status, avatar_url, doctors!doctors_user_id_fkey!inner(status)")
          .eq("role", "doctor")
          .eq("doctors.status", "approved")
          .order("full_name")
        data = retry.data
        error = retry.error
      }
      if (error) {
        console.error("Doctor list failed to load:", error)
        setLoadError(true)
      } else if (data) {
        const rows = data as unknown as Doctor[]
        // Available doctors first, then alphabetical.
        rows.sort((a, b) => {
          const av = (d: Doctor) => (d.availability_status === "available" ? 0 : 1)
          return av(a) - av(b) || a.full_name.localeCompare(b.full_name)
        })
        setDoctors(rows)
        const { data: revs } = await supabase.from("doctor_reviews").select("doctor_id, rating")
        if (revs) {
          const map: Record<string, { sum: number; count: number }> = {}
          for (const r of revs as { doctor_id: string; rating: number }[]) {
            map[r.doctor_id] = map[r.doctor_id] || { sum: 0, count: 0 }
            map[r.doctor_id].sum += r.rating; map[r.doctor_id].count += 1
          }
          setRatings(Object.fromEntries(Object.entries(map).map(([k, v]) => [k, { avg: v.sum / v.count, count: v.count }])))
        }
      }
      setLoading(false)
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return doctors
    return doctors.filter((d) =>
      [d.full_name, d.specialty, d.department, d.hospitals?.name]
        .filter(Boolean)
        .some((v) => (v as string).toLowerCase().includes(q))
    )
  }, [doctors, query])

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <SlideIn direction="left">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Doctors</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Approved doctors on WhyRisk. Book an appointment with any available doctor.
          </p>
        </div>
      </SlideIn>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, specialty or hospital"
          aria-label="Search doctors"
          className="h-11 w-full rounded-xl border border-input bg-card pl-10 pr-3 text-base shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
        />
      </div>

      {loading ? (
        <PulseLoader label="Loading doctors" />
      ) : loadError ? (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive-text">
          The doctor list could not be loaded.{" "}
          <button type="button" onClick={() => window.location.reload()} className="font-semibold underline">
            Try again
          </button>
        </div>
      ) : visible.length === 0 ? (
        <p className="rounded-xl border bg-card px-4 py-6 text-center text-sm text-muted-foreground shadow-card">
          {doctors.length === 0
            ? "No approved doctors are listed yet. Please check back shortly."
            : "No doctors match your search."}
        </p>
      ) : (
        <SlideIn direction="up">
          <ul className="divide-y divide-border overflow-hidden rounded-xl border bg-card shadow-card">
            {visible.map((doctor) => {
              const info = availabilityInfo(doctor.availability_status)
              const name = doctorDisplayName(doctor.full_name) || "Doctor"
              return (
                <li key={doctor.id} className="flex items-center gap-3 px-4 py-3">
                  {doctor.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={doctor.avatar_url} alt={name} className="h-10 w-10 shrink-0 rounded-full object-cover" />
                  ) : (
                    <div aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      {initials(name)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <Link href={`/patient/doctors/${doctor.id}`} className="truncate text-sm font-semibold hover:text-primary hover:underline">{name}</Link>
                    <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                      <Stethoscope className="h-3 w-3 shrink-0" />
                      {doctor.specialty || doctor.department || "General"}
                    </p>
                    {ratings[doctor.id] && (
                      <p className="flex items-center gap-1 text-xs font-medium">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                        {ratings[doctor.id].avg.toFixed(1)} ({ratings[doctor.id].count} reviews)
                      </p>
                    )}
                    {doctor.hospitals?.name && (
                      <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {doctor.hospitals.name}
                      </p>
                    )}
                  </div>
                  <span
                    className={`hidden shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold min-[420px]:inline-flex ${info.className}`}
                  >
                    {info.label}
                  </span>
                  <Link href={`/patient/doctors/${doctor.id}`} className="hidden min-h-11 shrink-0 items-center rounded-xl border px-3 text-sm font-semibold transition hover:bg-muted min-[520px]:inline-flex">Profile</Link>
                  {info.bookable ? (
                    <Link
                      href={`/patient/appointments/book?doctor=${doctor.id}`}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
                    >
                      Book
                    </Link>
                  ) : (
                    <span className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-muted px-4 text-sm font-medium text-muted-foreground">
                      {info.label}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </SlideIn>
      )}
    </div>
  )
}
