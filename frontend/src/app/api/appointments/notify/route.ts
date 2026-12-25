import { NextResponse } from "next/server"
import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import {
  sendAppointmentConfirmationEmail,
  sendAppointmentReminderEmail,
  sendAppointmentCancellationEmail,
  sendAppointmentFeedbackEmail,
  type AppointmentEmailData,
} from "@/lib/email"
import { readJsonBody } from "@/lib/read-json-body"
import { checkRateLimit, rateLimitBody } from "@/lib/rate-limit"

/**
 * Triggers an appointment email (confirmation on booking, a reminder,
 * or a cancellation notice).
 *
 * Safety contract (QA Round 3, adversarial F6 / api-security M3):
 * - The caller is authenticated BEFORE the body is read, and must be
 *   the appointment's patient, its doctor, or an admin — checked
 *   explicitly here, not left to whatever RLS happens to expose.
 * - The kind must match the appointment's CURRENT status: a
 *   confirmation can only be sent for a live booking, a cancellation
 *   notice only for a cancelled one. Previously either participant
 *   could re-send a "has been booked" email for a cancelled visit,
 *   forever.
 * - The patient's email notification preference is honoured.
 * Email delivery problems never surface as request failures for the
 * booking flow — the response simply reports { sent: false }.
 */
export async function POST(request: Request) {
  const cookieStore = cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { get(name: string) { return cookieStore.get(name)?.value } } }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: "Please sign in and try again." }, { status: 401 })
  }

  const parsed = await readJsonBody(request, 4_096)
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.status === 413 ? "That request is too large." : "We couldn't read that request. Please try again." },
      { status: parsed.status }
    )
  }
  const payload = parsed.value as { appointmentId?: unknown; kind?: unknown }

  const appointmentId = typeof payload.appointmentId === "string" ? payload.appointmentId : null
  const kind = payload.kind
  if (!appointmentId) {
    return NextResponse.json({ error: "That appointment link is incomplete. Please try again." }, { status: 400 })
  }
  if (kind !== "confirmation" && kind !== "reminder" && kind !== "cancellation" && kind !== "feedback") {
    return NextResponse.json({ error: "That kind of notification isn't supported." }, { status: 400 })
  }

  const { data: appointment } = await supabase
    .from("appointments")
    .select("id, patient_id, doctor_id, scheduled_at, status, reason")
    .eq("id", appointmentId)
    .single()

  if (!appointment) {
    return NextResponse.json({ sent: false, error: "Appointment not found." }, { status: 404 })
  }

  // Explicit participation check: the appointment must belong to the
  // caller (or the caller must be an admin acting on its behalf).
  const isParticipant = appointment.patient_id === user.id || appointment.doctor_id === user.id
  if (!isParticipant) {
    const { data: callerProfile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single()
    if (callerProfile?.role !== "hospital_admin" && callerProfile?.role !== "super_admin") {
      return NextResponse.json({ sent: false, error: "This appointment isn't yours to notify about." }, { status: 403 })
    }
  }

  // Status gates: the email has to tell the truth about the booking.
  const status = appointment.status
  const allowed =
    (kind === "confirmation" && (status === "Requested" || status === "Confirmed")) ||
    (kind === "reminder" && status === "Confirmed") ||
    (kind === "cancellation" && status === "Cancelled") ||
    (kind === "feedback" && status === "Completed")
  if (!allowed) {
    return NextResponse.json({ sent: false, error: "That notification doesn't match the appointment's current status." }, { status: 409 })
  }

  // Rate limit / idempotency brake (audit 22 Dec, M8): the same caller
  // can trigger at most 3 emails of one kind for one appointment per
  // hour. The legitimate flow sends each kind once; re-POSTing in a
  // loop previously sent a real email every time. Per-instance like
  // every limiter in lib/rate-limit.ts.
  const limit = checkRateLimit(
    `notify:${user.id}:${appointmentId}:${kind}`,
    3,
    60 * 60 * 1000
  )
  if (!limit.allowed) {
    return NextResponse.json(
      { sent: false, ...rateLimitBody() },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
    )
  }

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, email, specialty, notification_prefs")
    .in("id", [appointment.patient_id, appointment.doctor_id])

  const patient = profiles?.find((p) => p.id === appointment.patient_id)
  const doctor = profiles?.find((p) => p.id === appointment.doctor_id)

  if (!patient?.email) {
    console.log("[api/appointments/notify] Patient has no email on record, skipping send.")
    return NextResponse.json({ sent: false })
  }

  // Honour the patient's email preference (QA Round 3, profile M5).
  const prefs = patient.notification_prefs as { email?: boolean } | null
  if (prefs && prefs.email === false) {
    return NextResponse.json({ sent: false })
  }

  const data: AppointmentEmailData = {
    patientName: patient.full_name || "Patient",
    // Confirmation goes to the account email the booking was made from
    // when the patient themselves booked it.
    patientEmail: appointment.patient_id === user.id && user.email ? user.email : patient.email,
    doctorName: doctor?.full_name || "your doctor",
    doctorSpecialty: doctor?.specialty || null,
    doctorId: appointment.doctor_id,
    scheduledAt: appointment.scheduled_at,
    status: appointment.status,
    reason: appointment.reason,
  }

  const sent =
    kind === "feedback"
      ? await sendAppointmentFeedbackEmail(data)
      : kind === "reminder"
      ? await sendAppointmentReminderEmail(data)
      : kind === "cancellation"
        ? await sendAppointmentCancellationEmail(data)
        : await sendAppointmentConfirmationEmail(data)

  return NextResponse.json({ sent })
}
