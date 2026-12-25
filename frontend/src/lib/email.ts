/**
 * Outbound email via Resend — server-side only.
 *
 * Used for appointment emails (confirmation + reminder) and for
 * Contact-page inquiries.
 *
 * Configuration (frontend/.env.example):
 *   RESEND_API_KEY    Resend API key. When unset, sending is skipped.
 *   APP_EMAIL_FROM    The verified sender address, e.g. appointments@abdulwahid.me
 *   CONTACT_TO_EMAIL  Where contact inquiries are delivered. Optional —
 *                     defaults to the developer's public contact email.
 *
 * Rules:
 *  - If either required variable is unset, every send is skipped
 *    silently (one server-side log line) and returns false.
 *  - A failed send NEVER throws — email problems must not break a
 *    booking. Callers treat the boolean as informational only.
 *  - Copy is factual only: names, date/time and reason come from the
 *    booking itself. No marketing claims, no invented details.
 */

import { doctorDisplayName } from "./doctor-name"

export interface AppointmentEmailData {
  patientName: string
  patientEmail: string
  doctorName: string
  doctorSpecialty?: string | null
  doctorId?: string | null
  scheduledAt: string
  status: string
  reason?: string | null
}

function emailConfig(): { apiKey: string; from: string } | null {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.APP_EMAIL_FROM
  if (!apiKey || !from) return null
  return { apiKey, from }
}

export function isEmailConfigured(): boolean {
  return emailConfig() !== null
}

export function isAppointmentEmailConfigured(): boolean {
  return isEmailConfigured()
}

function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.toLocaleString("en-US", { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Karachi" })} (PKT)`
}

async function sendEmail(
  to: string,
  subject: string,
  text: string,
  options?: { replyTo?: string; html?: string }
): Promise<boolean> {
  const config = emailConfig()
  if (!config) {
    console.log("[email] RESEND_API_KEY / APP_EMAIL_FROM not set, skipping email send.")
    return false
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `WhyRisk <${config.from}>`,
        to: [to],
        ...(options?.replyTo ? { reply_to: options.replyTo } : {}),
        subject,
        text,
        ...(options?.html ? { html: options.html } : {}),
      }),
    })
    if (!res.ok) {
      // Log Resend's error name/message (never the recipient or body)
      // so a 403 is diagnosable from runtime logs — e.g. the
      // onboarding@resend.dev test sender only delivers to the Resend
      // account owner's address until a domain is verified.
      let detail = ""
      try {
        const err = (await res.json()) as { name?: string; message?: string }
        detail = [err.name, err.message].filter(Boolean).join(": ")
      } catch {
        // Non-JSON error body; status alone will have to do.
      }
      console.error(
        `[email] Resend responded with ${res.status} for an email.${detail ? ` ${detail}` : ""}`
      )
      return false
    }
    return true
  } catch (err) {
    console.error("[email] Failed to send email:", err)
    return false
  }
}


function esc(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

/** Branded, mobile-friendly HTML shell with the WhyRisk signature block. */
function appointmentHtml(data: AppointmentEmailData, heading: string, intro: string, cta?: { label: string; href: string; note: string }): string {
  const rows: [string, string][] = [
    ["Patient", data.patientName],
    ["Doctor", doctorDisplayName(data.doctorName)],
  ]
  if (data.doctorSpecialty) rows.push(["Specialization", data.doctorSpecialty])
  rows.push(["Date & time", formatWhen(data.scheduledAt)], ["Status", data.status])
  if (data.reason) rows.push(["Reason for visit", data.reason])
  const table = rows.map(([k, v]) =>
    `<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;width:38%">${esc(k)}</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:14px;font-weight:600">${esc(v)}</td></tr>`
  ).join("")
  return `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(15,23,42,.08)">
  <div style="background:#0e5a6d;padding:24px 28px">
    <div style="color:#ffffff;font-size:24px;font-weight:800;letter-spacing:-.5px">WhyRisk</div>
    <div style="color:#bae6fd;font-size:13px;margin-top:4px">Know your risk. Know why.</div>
  </div>
  <div style="padding:28px">
    <h1 style="margin:0 0 8px;font-size:20px;color:#0f172a">${esc(heading)}</h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155">${esc(intro)}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:12px;border-collapse:separate;overflow:hidden">${table}</table>
    <p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#475569">${esc(cta?.note ?? "To change or cancel this appointment, sign in to WhyRisk and open your appointments.")}</p>
    <a href="${esc(cta?.href ?? "https://whyrisk.vercel.app/patient/appointments")}" style="display:inline-block;margin-top:16px;background:#0e5a6d;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:10px">${esc(cta?.label ?? "View my appointments")}</a>
  </div>
  <div style="border-top:1px solid #e2e8f0;padding:20px 28px;background:#f8fafc">
    <div style="font-size:15px;font-weight:800;color:#0e5a6d">WhyRisk</div>
    <div style="font-size:12px;color:#64748b;margin-top:2px">Diabetes, heart &amp; kidney risk screening with explainable AI</div>
    <div style="font-size:12px;margin-top:8px"><a href="https://whyrisk.vercel.app" style="color:#0e5a6d;text-decoration:none;font-weight:600">whyrisk.vercel.app</a> &nbsp;·&nbsp; <a href="mailto:contact@abdulwahid.me" style="color:#0e5a6d;text-decoration:none">contact@abdulwahid.me</a></div>
    <p style="font-size:11px;line-height:1.5;color:#94a3b8;margin:12px 0 0">WhyRisk is a screening aid, not a diagnosis. It does not replace professional medical advice, diagnosis, or treatment. In an emergency, call Rescue 1122.</p>
  </div>
</div></body></html>`
}

const SIGNATURE_TEXT = [
  "",
  "—",
  "WhyRisk — Know your risk. Know why.",
  "Diabetes, heart & kidney risk screening with explainable AI",
  "https://whyrisk.vercel.app · contact@abdulwahid.me",
  "WhyRisk is a screening aid, not a diagnosis. In an emergency, call Rescue 1122.",
].join("\n")

/** Sent to the patient when an appointment is booked. */
export async function sendAppointmentConfirmationEmail(data: AppointmentEmailData): Promise<boolean> {
  const lines = [
    `Hello ${data.patientName},`,
    "",
    `Your appointment with ${doctorDisplayName(data.doctorName)} has been booked.`,
    "",
    `Patient: ${data.patientName}`,
    `Doctor: ${doctorDisplayName(data.doctorName)}`,
  ]
  if (data.doctorSpecialty) lines.push(`Specialization: ${data.doctorSpecialty}`)
  lines.push(`When: ${formatWhen(data.scheduledAt)}`, `Status: ${data.status}`)
  if (data.reason) lines.push(`Reason for visit: ${data.reason}`)
  lines.push(
    "",
    "If you need to change or cancel this appointment, sign in to WhyRisk and open your appointments.",
    SIGNATURE_TEXT
  )
  return sendEmail(data.patientEmail, "Appointment confirmed — WhyRisk", lines.join("\n"), {
    html: appointmentHtml(data, "Appointment confirmed", `Hello ${data.patientName}, your appointment has been booked. Here are the details:`),
  })
}

/**
 * Appointment reminder for the patient. Ready to be triggered by a
 * future scheduler or manually through /api/appointments/notify —
 * no scheduler exists yet.
 */
export async function sendAppointmentReminderEmail(data: AppointmentEmailData): Promise<boolean> {
  const lines = [
    `Hello ${data.patientName},`,
    "",
    `This is a reminder of your appointment with ${doctorDisplayName(data.doctorName)}.`,
    "",
    `When: ${formatWhen(data.scheduledAt)}`,
    `Status: ${data.status}`,
  ]
  if (data.reason) lines.push(`Reason for visit: ${data.reason}`)
  lines.push(SIGNATURE_TEXT)
  return sendEmail(data.patientEmail, "Reminder: your WhyRisk appointment", lines.join("\n"), { html: appointmentHtml(data, "Appointment reminder", `Hello ${data.patientName}, this is a reminder of your upcoming appointment:`) })
}

/** Sent to the patient when an appointment is cancelled (QA Round 3). */
export async function sendAppointmentCancellationEmail(data: AppointmentEmailData): Promise<boolean> {
  const lines = [
    `Hello ${data.patientName},`,
    "",
    `Your appointment with ${doctorDisplayName(data.doctorName)} has been cancelled.`,
    "",
    `When it was booked for: ${formatWhen(data.scheduledAt)}`,
  ]
  if (data.reason) lines.push(`Reason for visit: ${data.reason}`)
  lines.push(
    "",
    "If this was a mistake, you can book a new appointment from your WhyRisk appointments page.",
    SIGNATURE_TEXT
  )
  return sendEmail(data.patientEmail, "Your WhyRisk appointment was cancelled", lines.join("\n"), {
    html: appointmentHtml(data, "Appointment cancelled", `Hello ${data.patientName}, your appointment has been cancelled.`),
  })
}

/** Sent to the patient after the appointment is marked completed. */
export async function sendAppointmentFeedbackEmail(data: AppointmentEmailData): Promise<boolean> {
  const feedbackUrl = data.doctorId
    ? `https://whyrisk.vercel.app/patient/doctors/${data.doctorId}`
    : "https://whyrisk.vercel.app/patient/appointments"
  const lines = [
    `Hello ${data.patientName},`,
    "",
    `Thank you for visiting ${doctorDisplayName(data.doctorName)}. Your appointment is now completed.`,
    "",
    `Patient: ${data.patientName}`,
    `Doctor: ${doctorDisplayName(data.doctorName)}`,
  ]
  if (data.doctorSpecialty) lines.push(`Specialization: ${data.doctorSpecialty}`)
  lines.push(
    `When: ${formatWhen(data.scheduledAt)}`,
    `Status: ${data.status}`,
    "",
    "How was your experience? Please rate your doctor and share your feedback — it helps other patients and helps us improve WhyRisk.",
    `Share your feedback: ${feedbackUrl}`,
    SIGNATURE_TEXT
  )
  return sendEmail(data.patientEmail, "How was your appointment? — WhyRisk", lines.join("\n"), {
    html: appointmentHtml(
      data,
      "Thank you for your visit",
      `Hello ${data.patientName}, thank you for visiting ${doctorDisplayName(data.doctorName)}. Your appointment is now completed. How was your experience? Please rate your doctor and share your feedback — it helps other patients and helps us improve WhyRisk.`,
      { label: "Rate & share feedback", href: feedbackUrl, note: "Tap below to rate your doctor and share your feedback. It takes less than a minute." }
    ),
  })
}

export interface ContactInquiryEmailData {
  name: string
  email: string
  department?: string | null
  subject: string
  message: string
}

/** Default inbox for contact inquiries when CONTACT_TO_EMAIL is unset. */
const DEFAULT_CONTACT_RECIPIENT = "contact@abdulwahid.me"

/**
 * Delivers a Contact-page inquiry to the maintainer's inbox. Reply-To
 * is set to the sender's address so a reply goes straight back to
 * them. Returns false when email is unconfigured or Resend fails.
 */
export async function sendContactInquiryEmail(data: ContactInquiryEmailData): Promise<boolean> {
  const to = process.env.CONTACT_TO_EMAIL || DEFAULT_CONTACT_RECIPIENT
  const lines = [
    "New inquiry from the WhyRisk contact page.",
    "",
    `Name: ${data.name}`,
    `Email: ${data.email}`,
  ]
  if (data.department) lines.push(`Department / facility: ${data.department}`)
  lines.push(`Subject: ${data.subject}`, "", "Message:", data.message)
  return sendEmail(to, `[WhyRisk Contact] ${data.subject}`, lines.join("\n"), {
    replyTo: data.email,
  })
}
