import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import Link from "next/link"
import { getCurrentProfile } from "@/lib/current-profile"

export const dynamic = "force-dynamic"

export default async function AdminUserProfilePage({ params }: { params: { id: string } }) {
  const viewer = await getCurrentProfile()
  if (!viewer || !["super_admin", "hospital_admin"].includes(viewer.role || "")) {
    return <div className="rounded-xl border bg-card p-8 text-center"><h2 className="text-lg font-semibold">No permission</h2><p className="mt-2 text-sm text-muted-foreground">Only admins can open user profiles.</p></div>
  }
  const cookieStore = cookies()
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: { get(name: string) { return cookieStore.get(name)?.value } },
  })
  const id = params.id
  const [{ data: profile }, { data: doctor }, { data: apptsAsPatient }, { data: apptsAsDoctor }, { data: reviews }, { data: chart }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, role, email, phone, contact_number, specialty, department, bio, availability_status, consultation_fee, created_at, hospitals(name)").eq("id", id).maybeSingle(),
    supabase.from("doctors").select("specialization, experience, hospital, license_number, status").eq("user_id", id).maybeSingle(),
    supabase.from("appointments").select("id, scheduled_at, status, reason").eq("patient_id", id).order("scheduled_at", { ascending: false }).limit(20),
    supabase.from("appointments").select("id, scheduled_at, status, reason").eq("doctor_id", id).order("scheduled_at", { ascending: false }).limit(20),
    supabase.from("doctor_reviews").select("id, rating, review, patient_display_name, is_demo, created_at").eq("doctor_id", id).order("created_at", { ascending: false }).limit(20),
    supabase.from("patients").select("id").eq("user_id", id).maybeSingle(),
  ])
  if (!profile) return <div className="rounded-xl border bg-card p-8 text-center"><h2 className="text-lg font-semibold">Profile not found</h2><Link href="/admin/users" className="mt-2 inline-block text-sm font-semibold text-primary underline">Back to users</Link></div>
  const p = profile as unknown as Record<string, unknown> & { hospitals?: { name: string } | null }
  const avg = reviews && reviews.length ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : null
  const Row = ({ k, v }: { k: string; v: unknown }) => v ? <p className="text-sm"><span className="text-muted-foreground">{k}: </span>{String(v)}</p> : null
  const ApptList = ({ title, rows }: { title: string; rows: typeof apptsAsPatient }) => rows && rows.length ? (
    <section className="rounded-xl border bg-card p-5 shadow-card"><h2 className="font-bold">{title}</h2>
      <ul className="mt-2 divide-y divide-border">{rows.map((a) => <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span>{new Date(a.scheduled_at).toLocaleString()}{a.reason ? ` · ${a.reason}` : ""}</span><span className="font-semibold">{a.status}</span></li>)}</ul>
    </section>) : null
  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <Link href="/admin/users" className="text-sm font-semibold text-primary">← All users</Link>
      <section className="rounded-xl border bg-card p-5 shadow-card">
        <h1 className="text-2xl font-bold">{String(p.full_name || "User")}</h1>
        <p className="mt-1 text-sm capitalize text-muted-foreground">{String(p.role || "").replace("_", " ")}</p>
        <div className="mt-3 space-y-1">
          <Row k="Email" v={p.email} /><Row k="Phone" v={p.phone || p.contact_number} />
          <Row k="Specialty" v={p.specialty || doctor?.specialization} /><Row k="Department" v={p.department} />
          <Row k="Hospital" v={p.hospitals?.name || doctor?.hospital} /><Row k="Experience" v={doctor?.experience ? `${doctor.experience} years` : null} />
          <Row k="License" v={doctor?.license_number} /><Row k="Doctor status" v={doctor?.status} />
          <Row k="Availability" v={p.availability_status} /><Row k="Fee" v={p.consultation_fee ? `Rs. ${Number(p.consultation_fee).toLocaleString()}` : null} />
          <Row k="Joined" v={p.created_at ? new Date(String(p.created_at)).toLocaleDateString() : null} />
        </div>
        {p.bio ? <p className="mt-3 text-sm">{String(p.bio)}</p> : null}
        {chart?.id && <Link href={`/patients/${chart.id}`} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">Open clinical record (predictions, SHAP, labs, vitals)</Link>}
      </section>
      <ApptList title="Appointments as patient" rows={apptsAsPatient} />
      <ApptList title="Appointments as doctor" rows={apptsAsDoctor} />
      {reviews && reviews.length > 0 && (
        <section className="rounded-xl border bg-card p-5 shadow-card">
          <h2 className="font-bold">Reviews {avg ? `· average ${avg} (${reviews.length})` : ""}</h2>
          <ul className="mt-2 divide-y divide-border">{reviews.map((r) => (
            <li key={r.id} className="py-2 text-sm"><strong>{r.rating}★</strong> {r.patient_display_name || "Patient"}{r.is_demo ? " (demo)" : ""}{r.review ? ` — ${r.review}` : ""}</li>
          ))}</ul>
          <p className="mt-2 text-xs text-muted-foreground">Admins can remove abusive reviews from the database; moderation policy is enabled for super admins.</p>
        </section>
      )}
    </div>
  )
}
