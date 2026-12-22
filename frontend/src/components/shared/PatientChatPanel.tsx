"use client"

import { useState, useRef, useEffect } from "react"
import Link from "next/link"
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Bot, Send, User, CalendarPlus, Check, X } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { doctorDisplayName } from "@/lib/doctor-name"
import {
  detectBookingIntent, detectCancelIntent, isRomanUrdu, isYes, isNo,
  matchDoctors, parseBookingDateTime, parseChoice, parseTimeOnly,
  type BookableDoctor,
} from "@/lib/booking-flow"

interface Message {
  id: string
  role: "user" | "assistant"
  content: string
  /** Template-fallback replies carry the same visible badge the staff
   *  panel uses (QA Round 3, ai-chat L6) — previously only a small
   *  parenthetical in the text marked them. */
  fallback?: boolean
}

const SUGGESTED_PROMPTS = [
  "Book an appointment",
  "Appointment book kar do",
  "I've had a headache and dizziness for two days.",
  "What kind of doctor should I see for joint pain?",
  "I have a mild fever and sore throat, what should I do?",
]

// Offline fallback guidance: a small, clearly-framed symptom → specialist
// map so the patient assistant still answers its most common question
// while the AI service is unreachable (QA Round 1, item 89). Framed as
// general guidance, never a diagnosis.
const SYMPTOM_SPECIALIST_MAP: { keywords: string[]; specialist: string }[] = [
  { keywords: ["joint", "knee", "back pain", "bone", "arthritis"], specialist: "an Orthopedics or Rheumatology specialist" },
  { keywords: ["skin", "rash", "acne", "itching"], specialist: "a Dermatologist" },
  { keywords: ["eye", "vision", "sight"], specialist: "an Ophthalmologist" },
  { keywords: ["tooth", "teeth", "dental", "gum"], specialist: "a Dentist" },
  { keywords: ["fever", "flu", "cold", "cough", "sore throat", "headache"], specialist: "a General Physician" },
  { keywords: ["stomach", "abdomen", "digest", "acidity", "nausea"], specialist: "a Gastroenterologist" },
]

const EMERGENCY_REPLY =
  "**This could be an emergency.** Please seek immediate medical attention or call your local emergency number right now, don't wait on a chat response.\n\nThis assistant does not replace professional medical advice."

// Emergency screen (QA Round 3, ai-chat M5 / patient F8): whole-phrase
// matching with a negation guard, wider than the old four substrings —
// "breath" alone missed "can't breathe" phrasing variants in some
// orders and fired on "no chest pain". Runs BEFORE the API call and
// short-circuits it.
const EMERGENCY_PATTERNS: RegExp[] = [
  /chest (pain|tightness|pressure)/,
  /heart attack/,
  /can'?t breathe|cannot breathe|difficulty breathing|short(ness)? of breath|struggling to breathe/,
  /stroke|face drooping|slurred speech/,
  /(severe|heavy|won'?t stop) bleeding|bleeding (heavily|a lot)/,
  /seizure|convulsion/,
  /unconscious|passed out|fainted and/,
  /suicid|kill myself|end my life/,
  /overdose|took too many pills/,
  /severe allergic|throat (is )?(swelling|closing)|anaphyla/,
  /choking/,
]

function detectEmergency(message: string): boolean {
  const q = ` ${message.toLowerCase()} `
  return EMERGENCY_PATTERNS.some((pattern) => {
    const match = pattern.exec(q)
    if (!match) return false
    // Negation guard: "no chest pain", "not having a heart attack",
    // "don't have difficulty breathing" must not trigger the alarm.
    const before = q.slice(Math.max(0, match.index - 24), match.index)
    return !/\b(no|not|don'?t|doesn'?t|never|without)\b[^.]*$/.test(before)
  })
}

function generateLocalFallback(message: string): string {
  const q = message.toLowerCase()
  if (detectEmergency(message)) {
    return EMERGENCY_REPLY
  }
  const romanUrdu = /\b(kia|kya|hai|hain|mujhe|mera|meri|batao|karun|kese|kaise|chahiye|aur|bhi|nahi|kis|kon)\b/.test(q)
  if (romanUrdu && /cancel|appointment/.test(q)) {
    return `Appointment cancel karne ke liye **My Appointments** mein jao aur us appointment par Cancel dabao. Option na mile to hospital reception se rabta karo. Nayi booking ke liye neeche **Book an Appointment** se doctor aur time choose kar lo.`
  }
  const match = SYMPTOM_SPECIALIST_MAP.find((entry) => entry.keywords.some((k) => q.includes(k)))
  if (romanUrdu && match) {
    return `Jo aap ne bataya us ke hisab se aam tor par **${match.specialist}** se shuruaat karte hain. Neeche Book an Appointment se booking kar sakte hain.\n\nYe general guidance hai, diagnosis nahi, asal faisla doctor muaina kar ke karega.`
  }
  if (romanUrdu) {
    return `Main WhyRisk AI Assistant hun. Apni takleef batao, kab se hai aur kesi mehsoos hoti hai, main bata dunga kis doctor ke paas jana chahiye aur booking kese hogi. Diagnosis main nahi kar sakta, wo doctor ka kaam hai.`
  }
  if (match) {
    return `Based on what you described, patients usually start with **${match.specialist}**. You can book one from the Book an Appointment button below.\n\nThis is general guidance, not a diagnosis, only a doctor who examines you can say what is going on.\n\n(Note: the AI service isn't reachable right now, so this is a general fallback response.)`
  }
  return "I'm the WhyRisk AI Assistant. Tell me a bit about your symptoms, how long you've had them and how they feel, and I'll suggest which specialist to book with.\n\nI can't diagnose you or run clinical predictions; a doctor handles that once you're booked in.\n\n(Note: the AI service isn't reachable right now, so this is a general fallback response.)"
}

// In-agent booking (Wadi, 2026-12-22): patient bole appointment book
// karo to agent details mang kar, summary confirm karwa kar, direct
// booking kar deta hai. Deterministic flow, model par depend nahi —
// doctor hamesha approved+available directory se, time patient ka
// diya hua, confirmation ke baghair booking kabhi nahi banti.
type BookingFlow =
  | { step: "problem"; roman: boolean }
  | { step: "doctor"; roman: boolean; doctors: BookableDoctor[]; reason: string }
  | { step: "name"; roman: boolean; doctor: BookableDoctor; reason: string; pendingWhen?: Date }
  | { step: "datetime"; roman: boolean; doctor: BookableDoctor; reason: string; patientName?: string; pendingDay?: Date }
  | { step: "confirm"; roman: boolean; doctor: BookableDoctor; reason: string; when: Date; patientName?: string }
  | { step: "cancel-choice"; roman: boolean; appointments: OwnAppointment[] }
  | { step: "cancel-confirm"; roman: boolean; appointment: OwnAppointment }

interface OwnAppointment {
  id: string
  scheduled_at: string
  status: string
  doctorName: string
}

function fmtWhen(d: Date): string {
  return d.toLocaleString("en-US", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
}

export function PatientChatPanel({ compact }: { compact?: boolean } = {}) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      content: "Hi, I'm the **WhyRisk AI Assistant**. Tell me what symptoms you're experiencing and I'll help point you to the right kind of doctor and get you booked in.\n\nI don't diagnose conditions or replace professional medical advice, for anything urgent, please seek emergency care right away."
    }
  ])
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [streamingId, setStreamingId] = useState<string | null>(null)
  const [flow, setFlow] = useState<BookingFlow | null>(null)
  const [booked, setBooked] = useState<{ doctorName: string; specialty: string | null; when: Date; emailState: "sending" | "sent" | "not-sent" } | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])


  const say = (content: string) =>
    setMessages((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, role: "assistant", content }])

  const loadDoctors = async (): Promise<BookableDoctor[] | null> => {
    const supabase = createClient()
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, specialty, department, doctors!doctors_user_id_fkey!inner(status)")
      .eq("role", "doctor")
      .eq("doctors.status", "approved")
      .eq("availability_status", "available")
      .order("full_name")
    if (error) { console.error("Doctor list failed:", error); return null }
    return (data || []) as BookableDoctor[]
  }

  const askDoctorChoice = (doctors: BookableDoctor[], reason: string, roman: boolean, label: string | null) => {
    const list = doctors.map((d, i) => `${i + 1}. **${doctorDisplayName(d.full_name)}**${d.specialty ? ` — ${d.specialty}` : ""}`).join("\n")
    say(roman
      ? `${label ? `Aap ki problem ke liye **${label}** ka doctor munasib rahega. ` : ""}Ye doctors available hain:\n${list}\n\nKis doctor se appointment book karun? Number ya naam likh dein.`
      : `${label ? `For your problem, a **${label}** doctor fits best. ` : ""}These doctors are available:\n${list}\n\nWhich doctor should I book? Reply with the number or name.`)
    setFlow({ step: "doctor", roman, doctors, reason })
  }

  const askName = async (doctor: BookableDoctor, reason: string, roman: boolean, pendingWhen?: Date) => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    let profileName = ""
    if (user) {
      const { data } = await supabase.from("profiles").select("full_name").eq("id", user.id).single()
      profileName = data?.full_name || ""
    }
    say(roman
      ? `**${doctorDisplayName(doctor.full_name)}**${doctor.specialty ? ` (${doctor.specialty})` : ""} select ho gaye. Ab patient ka naam bata dein${profileName ? ` — profile par **${profileName}** hai, yehi hai to **han** likh dein, warna sahi naam likh dein` : ""}.`
      : `**${doctorDisplayName(doctor.full_name)}**${doctor.specialty ? ` (${doctor.specialty})` : ""} selected. Now the patient name${profileName ? ` — your profile says **${profileName}**, reply **yes** if that is correct, or write the right name` : ""}.`)
    setFlow({ step: "name", roman, doctor, reason, pendingWhen })
    ;(askName as unknown as { profileName?: string }).profileName = profileName
  }

  const startBooking = async (text: string, roman: boolean) => {
    const doctors = await loadDoctors()
    if (!doctors) {
      say(roman ? "Doctor list load nahi ho saki, thodi dair baad phir try karein." : "I could not load the doctor list just now, please try again in a moment.")
      return
    }
    if (doctors.length === 0) {
      say(roman ? "Filhal yahan koi doctor available nahi hai jis se appointment book ho sake. Thodi dair baad phir check karein." : "No doctor is currently available for booking here. Please check back later.")
      return
    }
    const { doctors: matched, label } = matchDoctors(doctors, text)
    if (matched.length === 1) {
      const when = parseBookingDateTime(text)
      await askName(matched[0], text, roman, when && !when.needsTime ? when.when : undefined)
      return
    }
    if (matched.length > 1) return askDoctorChoice(matched, text, roman, label)
    if (label) {
      say(roman
        ? `Filhal yahan koi aisa doctor available nahi jo aap ki problem solve kar sake (${label}). Aap chahein to available doctors ki list dikha dun, ya thodi dair baad phir check karein.`
        : `Right now there is no available doctor here who can treat this problem (${label}). I can show the available doctors instead, or please check back later.`)
      setFlow({ step: "problem", roman })
      return
    }
    say(roman
      ? "Zaroor, main appointment book kar deta hun. Pehle ye bata dein: problem kya hai, ya kis doctor se milna hai?"
      : "Sure, I can book that for you. First tell me: what is the problem, or which doctor would you like to see?")
    setFlow({ step: "problem", roman })
  }

  const askConfirm = (doctor: BookableDoctor, reason: string, when: Date, roman: boolean, patientName?: string) => {
    say(roman
      ? `Summary check kar lein:\n- Doctor: **${doctorDisplayName(doctor.full_name)}**${doctor.specialty ? ` — ${doctor.specialty}` : ""}\n- Time: **${fmtWhen(when)}**\n\nConfirm karun to booking kar dun? **Han** likhein ya neeche Confirm dabayein.`
      : `Please check the summary:\n- Doctor: **${doctorDisplayName(doctor.full_name)}**${doctor.specialty ? ` — ${doctor.specialty}` : ""}\n- Time: **${fmtWhen(when)}**\n\nShall I book it? Reply **yes** or tap Confirm below.`)
    setFlow({ step: "confirm", roman, doctor, reason, when, patientName })
  }

  const createBooking = async (doctor: BookableDoctor, reason: string, when: Date, roman: boolean) => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { say(roman ? "Booking ke liye sign in zaroori hai." : "You must be signed in to book."); setFlow(null); return }
    const nowMs = Date.now()
    if (when.getTime() < nowMs + 60 * 60 * 1000) {
      say(roman ? "Ye time bohat qareeb ya guzar chuka hai. Kam az kam aik ghanta baad ka time bata dein." : "That time is too soon or has passed. Please pick a time at least an hour from now.")
      setFlow({ step: "datetime", roman, doctor, reason }); return
    }
    if (when.getTime() > nowMs + 90 * 24 * 60 * 60 * 1000) {
      say(roman ? "Appointment zyada se zyada 90 din aage book ho sakti hai. Qareeb ki date bata dein." : "Appointments can be booked up to 90 days ahead. Please pick an earlier date.")
      setFlow({ step: "datetime", roman, doctor, reason }); return
    }
    // Re-check approval + availability at booking time, same as the
    // booking page; then the 30-minute double-booking window.
    const { data: fresh } = await supabase
      .from("profiles")
      .select("id, availability_status, doctors!doctors_user_id_fkey!inner(status)")
      .eq("id", doctor.id).eq("role", "doctor").single()
    const row = fresh as unknown as { availability_status?: string; doctors?: { status?: string } } | null
    if (!row || row.availability_status !== "available" || row.doctors?.status !== "approved") {
      say(roman ? "Ye doctor ab available nahi hain. Koi aur doctor choose kar lein, main list dikha deta hun." : "That doctor is no longer available. Let me show the available doctors again.")
      setFlow(null); void startBooking(reason, roman); return
    }
    const clashStart = new Date(when.getTime() - 30 * 60 * 1000).toISOString()
    const clashEnd = new Date(when.getTime() + 30 * 60 * 1000).toISOString()
    const { data: clashes, error: clashError } = await supabase
      .from("appointments").select("id").eq("doctor_id", doctor.id)
      .neq("status", "Cancelled").gte("scheduled_at", clashStart).lte("scheduled_at", clashEnd).limit(1)
    if (clashError) { say(roman ? "Time check nahi ho saka, thodi dair baad phir try karein." : "I could not check that time just now, please try again."); return }
    if (clashes && clashes.length > 0) {
      say(roman ? `**${fmtWhen(when)}** par is doctor ki pehle se appointment hai. Koi aur time bata dein.` : `That time is already booked with this doctor. Please pick a different time.`)
      setFlow({ step: "datetime", roman, doctor, reason }); return
    }
    const { data: inserted, error: insertError } = await supabase.from("appointments").insert({
      patient_id: user.id, doctor_id: doctor.id,
      scheduled_at: when.toISOString(), reason: reason || null, status: "Requested",
    }).select("id").single()
    if (insertError || !inserted?.id) {
      console.error("Agent booking failed:", insertError)
      say(roman ? "Appointment book nahi ho saki. Details check karke phir try karein, ya Book Appointment page se book kar lein." : "Your appointment could not be booked. Please try again, or use the Book Appointment page.")
      setFlow(null); return
    }
    setFlow(null)
    setBooked({ doctorName: doctorDisplayName(doctor.full_name), specialty: doctor.specialty, when, emailState: "sending" })
    say(roman
      ? `Ho gaya! **${doctorDisplayName(doctor.full_name)}** ke sath **${fmtWhen(when)}** ki appointment book kar di hai. Status: **Requested**. Confirmation email bhej raha hun.`
      : `Done! Your appointment with **${doctorDisplayName(doctor.full_name)}** on **${fmtWhen(when)}** is booked. Status: **Requested**. Sending your confirmation email.`)
    try {
      const res = await fetch("/api/appointments/notify", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appointmentId: inserted.id, kind: "confirmation" }),
      })
      const body = (await res.json().catch(() => null)) as { sent?: boolean } | null
      setBooked((c) => (c ? { ...c, emailState: body?.sent ? "sent" : "not-sent" } : c))
      say(body?.sent
        ? (roman ? "Confirmation email aap ki email par bhej di hai." : "Confirmation email sent to your email.")
        : (roman ? "Booking save ho gayi hai, lekin confirmation email nahi ja saki. Appointment My Appointments mein nazar ayegi." : "Your booking is saved, but the confirmation email could not be sent. You can see it in My Appointments."))
    } catch {
      setBooked((c) => (c ? { ...c, emailState: "not-sent" } : c))
    }
  }

  const startCancel = async (roman: boolean) => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { say(roman ? "Sign in zaroori hai." : "You must be signed in."); return }
    const { data } = await supabase
      .from("appointments")
      .select("id, scheduled_at, status, doctor_id")
      .eq("patient_id", user.id).neq("status", "Cancelled")
      .gte("scheduled_at", new Date().toISOString())
      .order("scheduled_at").limit(10)
    if (!data || data.length === 0) {
      say(roman ? "Aap ki koi upcoming appointment nahi hai jo cancel ho sake." : "You have no upcoming appointment to cancel.")
      return
    }
    const ids = [...new Set(data.map((a) => a.doctor_id))]
    const { data: profiles } = await supabase.from("profiles").select("id, full_name").in("id", ids)
    const appointments: OwnAppointment[] = data.map((a) => ({
      id: a.id, scheduled_at: a.scheduled_at, status: a.status,
      doctorName: doctorDisplayName(profiles?.find((p) => p.id === a.doctor_id)?.full_name || "your doctor"),
    }))
    const list = appointments.map((a, i) => `${i + 1}. **${a.doctorName}** — ${fmtWhen(new Date(a.scheduled_at))} (${a.status})`).join("\n")
    say(roman ? `Ye upcoming appointments hain:\n${list}\n\nKonsi cancel karun? Number likh dein.` : `Your upcoming appointments:\n${list}\n\nWhich one should I cancel? Reply with the number.`)
    setFlow({ step: "cancel-choice", roman, appointments })
  }

  const cancelAppointment = async (appt: OwnAppointment, roman: boolean) => {
    const supabase = createClient()
    const { error } = await supabase.from("appointments").update({ status: "Cancelled" }).eq("id", appt.id)
    setFlow(null)
    if (error) { say(roman ? "Appointment cancel nahi ho saki, My Appointments se try karein." : "That appointment could not be cancelled, please try from My Appointments."); return }
    say(roman ? `**${appt.doctorName}** ke sath ${fmtWhen(new Date(appt.scheduled_at))} wali appointment cancel kar di hai.` : `Your appointment with **${appt.doctorName}** on ${fmtWhen(new Date(appt.scheduled_at))} is cancelled.`)
    void fetch("/api/appointments/notify", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appointmentId: appt.id, kind: "cancellation" }),
    }).catch(() => {})
  }

  /** Returns true when the message was consumed by the booking flow. */
  const handleFlowMessage = async (text: string): Promise<boolean> => {
    const roman = flow?.roman ?? isRomanUrdu(text)
    if (!flow) {
      if (detectCancelIntent(text)) { await startCancel(roman); return true }
      if (detectBookingIntent(text)) { await startBooking(text, roman); return true }
      return false
    }
    if (isNo(text) && flow.step !== "confirm" && flow.step !== "cancel-confirm") {
      say(flow.roman ? "Theek hai, booking rok di hai. Kuch aur madad chahiye to bata dein." : "Okay, I have stopped the booking. Tell me if you need anything else.")
      setFlow(null); return true
    }
    switch (flow.step) {
      case "problem": {
        const doctors = await loadDoctors()
        if (!doctors || doctors.length === 0) { say(flow.roman ? "Filhal koi doctor available nahi hai." : "No doctor is currently available."); setFlow(null); return true }
        const { doctors: matched, label } = matchDoctors(doctors, text)
        if (matched.length === 1) { await askName(matched[0], text, flow.roman); return true }
        if (matched.length > 1) { askDoctorChoice(matched, text, flow.roman, label); return true }
        if (label) {
          say(flow.roman ? `Filhal yahan koi aisa doctor available nahi jo aap ki problem solve kar sake (${label}). Available doctors ye hain:` : `Right now there is no available doctor here for this problem (${label}). These doctors are available:`)
          askDoctorChoice(doctors, text, flow.roman, null); return true
        }
        askDoctorChoice(doctors, text, flow.roman, null); return true
      }
      case "doctor": {
        const idx = parseChoice(text, flow.doctors.length)
        const byName = matchDoctors(flow.doctors, text).doctors
        const doctor = idx !== null ? flow.doctors[idx] : byName.length === 1 ? byName[0] : null
        if (!doctor) { say(flow.roman ? "Samajh nahi aya. List mein se number ya doctor ka naam likh dein." : "I did not catch that. Reply with the number or the doctor's name from the list."); return true }
        await askName(doctor, flow.reason, flow.roman); return true
      }
      case "name": {
        const profileName = (askName as unknown as { profileName?: string }).profileName || ""
        const patientName = isYes(text) && profileName ? profileName : text.trim()
        if (patientName.length < 2) { say(flow.roman ? "Patient ka naam likh dein." : "Please write the patient name."); return true }
        if (flow.pendingWhen) { askConfirm(flow.doctor, flow.reason, flow.pendingWhen, flow.roman, patientName); return true }
        say(flow.roman ? `Shukriya **${patientName}**. Ab date aur time bata dein, masalan: kal 4 baje, ya 26 Dec 4pm.` : `Thanks **${patientName}**. Now the date and time, for example: tomorrow 4pm, or 26 Dec 4pm.`)
        setFlow({ step: "datetime", roman: flow.roman, doctor: flow.doctor, reason: flow.reason, patientName }); return true
      }
      case "datetime": {
        const parsed = parseBookingDateTime(text)
        if (parsed && !parsed.needsTime) { askConfirm(flow.doctor, flow.reason, parsed.when, flow.roman, flow.patientName); return true }
        if (parsed?.needsTime) {
          say(flow.roman ? `Din theek hai: **${fmtWhen(parsed.when).split(",").slice(0, 2).join(",")}**. Kis time? Masalan: 4 baje.` : `Day noted. What time? For example: 4pm.`)
          setFlow({ ...flow, pendingDay: parsed.when }); return true
        }
        const timeOnly = parseTimeOnly(text)
        if (timeOnly && flow.pendingDay) {
          const when = new Date(flow.pendingDay); when.setHours(timeOnly.h, timeOnly.m, 0, 0)
          askConfirm(flow.doctor, flow.reason, when, flow.roman, flow.patientName); return true
        }
        say(flow.roman ? "Din aur time samajh nahi aya. Is tarah likh dein: kal 4 baje, ya 26 Dec 4pm." : "I could not read that day and time. Try: tomorrow 4pm, or 26 Dec 4pm.")
        return true
      }
      case "confirm": {
        if (isYes(text)) { await createBooking(flow.doctor, flow.patientName ? `${flow.reason} (Patient: ${flow.patientName})` : flow.reason, flow.when, flow.roman); return true }
        if (isNo(text)) { say(flow.roman ? "Theek hai, booking nahi ki. Kuch aur chahiye to bata dein." : "Okay, I have not booked anything. Tell me if you need anything else."); setFlow(null); return true }
        const parsed = parseBookingDateTime(text)
        if (parsed && !parsed.needsTime) { askConfirm(flow.doctor, flow.reason, parsed.when, flow.roman, flow.patientName); return true }
        say(flow.roman ? "Confirm karne ke liye **han** likhein, ya **nahi** likh dein. Time badalna hai to naya time likh dein." : "Reply **yes** to confirm, or **no** to stop. To change the time, just write the new time.")
        return true
      }
      case "cancel-choice": {
        const idx = parseChoice(text, flow.appointments.length)
        if (idx === null) { say(flow.roman ? "List mein se number likh dein." : "Reply with the number from the list."); return true }
        const appt = flow.appointments[idx]
        say(flow.roman ? `**${appt.doctorName}** ke sath ${fmtWhen(new Date(appt.scheduled_at))} wali appointment cancel kar dun? **Han** ya **nahi** likhein.` : `Cancel your appointment with **${appt.doctorName}** on ${fmtWhen(new Date(appt.scheduled_at))}? Reply **yes** or **no**.`)
        setFlow({ step: "cancel-confirm", roman: flow.roman, appointment: appt }); return true
      }
      case "cancel-confirm": {
        if (isYes(text)) { await cancelAppointment(flow.appointment, flow.roman); return true }
        say(flow.roman ? "Theek hai, appointment cancel nahi ki." : "Okay, your appointment stays as it is.")
        setFlow(null); return true
      }
    }
    return true
  }

  const handleSend = async (text: string) => {
    if (!text.trim()) return
    const userMessage: Message = { id: Date.now().toString(), role: "user", content: text }
    setMessages((prev) => [...prev, userMessage])
    setInput("")
    setIsLoading(true)

    try {
      // Emergency wording short-circuits before any network call
      // (QA Round 3, ai-chat M5): the alert must not depend on the AI
      // service being up, slow, or in the mood to escalate.
      if (detectEmergency(text)) {
        setMessages((prev) => [...prev, { id: (Date.now() + 1).toString(), role: "assistant", content: EMERGENCY_REPLY }])
        return
      }
      if (await handleFlowMessage(text)) return
      const recentHistory = messages
        .filter((m) => !m.fallback && m.id !== "welcome")
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }))
      let reply: string | null = null
      let usedFallback = false
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(35_000),
          body: JSON.stringify({ message: text, history: recentHistory, mode: "patient" }),
        })
        if (res.ok && res.body && (res.headers.get("content-type") || "").includes("text/plain")) {
          // Streaming reply: tokens render as they arrive; spinner
          // stays until the first chunk. Partial + error note on a
          // mid-stream failure, never a crash or a duplicate fallback.
          const streamId = (Date.now() + 1).toString()
          const reader = res.body.getReader()
          const decoder = new TextDecoder()
          let streamed = ""
          try {
            for (;;) {
              const { done, value } = await reader.read()
              if (done) break
              const chunk = decoder.decode(value, { stream: true })
              if (!chunk) continue
              if (!streamed) {
                setIsLoading(false)
                setStreamingId(streamId)
                setMessages((prev) => [...prev, { id: streamId, role: "assistant", content: chunk }])
              } else {
                setMessages((prev) => prev.map((m) => m.id === streamId ? { ...m, content: m.content + chunk } : m))
              }
              streamed += chunk
            }
          } catch {
            if (streamed) {
              setMessages((prev) => prev.map((m) => m.id === streamId ? { ...m, content: m.content + "\n\n(Connection interrupted, please ask again if the answer looks incomplete.)" } : m))
            }
          }
          if (streamed) return
        }
      } catch {
        // fall through to local fallback
      }
      if (!reply) {
        reply = generateLocalFallback(text)
        usedFallback = true
      }

      setMessages((prev) => [...prev, { id: (Date.now() + 1).toString(), role: "assistant", content: reply!, fallback: usedFallback }])
    } catch (error) {
      // Nothing in the send path may throw uncaught (QA Round 3,
      // ai-chat M2).
      console.error("Patient chat send failed:", error)
      setMessages((prev) => [...prev, {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: "Something went wrong while generating a response. Please try again.",
      }])
    } finally {
      setIsLoading(false)
      setStreamingId(null)
    }
  }

  // Organized replies: paragraphs, bullets, numbered steps, headings, **bold**.
  const renderContent = (content: string) => {
    const bold = (text: string) =>
      text.split(/\*\*(.+?)\*\*/g).map((part, j) =>
        j % 2 === 1 ? <strong key={j}>{part}</strong> : part
      )
    return content.split("\n").map((raw, i) => {
      const line = raw.trim()
      if (!line) return <span key={i} className="block h-2" />
      const bullet = line.match(/^[-*•]\s+(.*)$/)
      if (bullet)
        return (
          <span key={i} className="flex gap-2 pl-1">
            <span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-60" />
            <span>{bold(bullet[1])}</span>
          </span>
        )
      const numbered = line.match(/^(\d+)[.)]\s+(.*)$/)
      if (numbered)
        return (
          <span key={i} className="flex gap-2 pl-1">
            <span className="shrink-0 font-semibold">{numbered[1]}.</span>
            <span>{bold(numbered[2])}</span>
          </span>
        )
      const heading = line.match(/^#{1,3}\s+(.*)$/)
      if (heading)
        return (
          <span key={i} className="mt-1 block font-semibold">
            {bold(heading[1])}
          </span>
        )
      return (
        <span key={i} className="block">
          {bold(line)}
        </span>
      )
    })
  }

  return (
    <Card className={`flex flex-col border shadow-card ${compact ? "h-full min-h-0 border-0 shadow-none" : "h-[calc(100dvh-12rem)] min-h-[420px]"}`}>
      <CardHeader className="border-b bg-muted/20 pb-4">
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5 text-primary" />
          <CardTitle>AI Assistant</CardTitle>
        </div>
        <CardDescription>Symptom guidance and specialist recommendations, not a diagnosis.</CardDescription>
      </CardHeader>

      <CardContent role="log" aria-live="polite" className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => (
          <div key={msg.id} className={`chat-msg-in flex gap-3 max-w-[88%] ${msg.role === "user" ? "ml-auto flex-row-reverse" : "mr-auto"}`}>
            <div className={`flex-shrink-0 flex items-center justify-center h-8 w-8 rounded-full ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}>
              {msg.role === "user" ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
            </div>
            <div className={`px-4 py-3 rounded-xl text-sm leading-relaxed ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
              {msg.fallback && (
                <span className="chat-fallback-in mb-2 inline-block rounded-full border border-[#D97706]/30 bg-[#FDF0DC] px-2 py-0.5 text-[11px] font-semibold text-[#A85008]">
                  Built-in template response, the AI service is unavailable
                </span>
              )}
              {renderContent(msg.content)}
              {streamingId === msg.id && (
                <span aria-label="Assistant is replying" role="status" className="chat-stream-cursor ml-1 inline-block h-4 w-[3px] translate-y-0.5 rounded-full bg-[#00A896]" />
              )}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex gap-3 max-w-[80%] mr-auto">
            <div className="flex-shrink-0 flex items-center justify-center h-8 w-8 rounded-full bg-secondary text-secondary-foreground">
              <Bot className="h-4 w-4" />
            </div>
            <div role="status" aria-label="Assistant is typing" className="px-4 py-3.5 rounded-xl bg-muted flex items-center gap-1.5">
              {[0, 1, 2].map((i) => (
                <span key={i} className="chat-typing-dot h-2 w-2 rounded-full bg-[#05668D]" style={{ animationDelay: `${i * 0.18}s` }} />
              ))}
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </CardContent>

      {messages.length <= 1 && (
        <div className="px-4 pb-2 flex flex-wrap gap-2">
          {SUGGESTED_PROMPTS.map((p) => (
            <button
              key={p}
              onClick={() => handleSend(p)}
              disabled={isLoading}
              className="flex min-h-10 items-center rounded-full border bg-muted/30 px-3 py-1.5 text-left text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {flow?.step === "confirm" && (
        <div className="flex gap-2 px-4 pb-2">
          <Button type="button" className="flex-1 gap-2" disabled={isLoading} onClick={() => handleSend(flow.roman ? "han" : "yes")}>
            <Check className="h-4 w-4" /> {flow.roman ? "Confirm booking" : "Confirm booking"}
          </Button>
          <Button type="button" variant="outline" className="flex-1 gap-2" disabled={isLoading} onClick={() => handleSend(flow.roman ? "nahi" : "no")}>
            <X className="h-4 w-4" /> {flow.roman ? "Nahi" : "Cancel"}
          </Button>
        </div>
      )}
      {flow?.step === "doctor" && (
        <div className="flex flex-wrap gap-2 px-4 pb-2">
          {flow.doctors.map((d, i) => (
            <button key={d.id} type="button" disabled={isLoading} onClick={() => handleSend(String(i + 1))}
              className="min-h-10 rounded-full border bg-muted/30 px-3 py-1.5 text-xs transition hover:bg-muted disabled:opacity-50">
              {i + 1}. {doctorDisplayName(d.full_name)}
            </button>
          ))}
        </div>
      )}

      <CardFooter className="border-t p-3 flex flex-col gap-2">
        <form
          onSubmit={(e) => { e.preventDefault(); handleSend(input) }}
          className="flex w-full items-center gap-2"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Describe how you're feeling…"
            disabled={isLoading}
            aria-label="Message"
          />
          <Button type="submit" size="icon" aria-label="Send message" disabled={isLoading || !input.trim()}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
        <Link href="/patient/appointments/book" className="w-full">
          <Button variant="outline" className="w-full gap-2" type="button">
            <CalendarPlus className="h-4 w-4" />
            Book an Appointment
          </Button>
        </Link>
        <p className="w-full text-center text-xs text-muted-foreground">
          Your messages are sent to Google Gemini to generate answers. Please verify anything important with a doctor.
        </p>
      </CardFooter>
      {booked && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="agent-booking-title">
          <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-card">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#E2F0E6] text-2xl text-[#1E7A46]" aria-hidden="true">✓</div>
            <h2 id="agent-booking-title" className="text-center text-xl font-bold tracking-tight">Appointment booked</h2>
            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Doctor</dt><dd className="text-right font-medium">{booked.doctorName}{booked.specialty ? ` — ${booked.specialty}` : ""}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Date &amp; time</dt><dd className="text-right font-medium">{booked.when.toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" })}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Status</dt><dd className="text-right font-medium">Requested</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Confirmation email</dt><dd className="text-right font-medium">{booked.emailState === "sending" ? "Sending…" : booked.emailState === "sent" ? "Sent to your email" : "Could not be sent"}</dd></div>
            </dl>
            <Link href="/patient/appointments" className="mt-6 block"><Button type="button" className="w-full">View my appointments</Button></Link>
            <Button type="button" variant="outline" className="mt-2 w-full" onClick={() => setBooked(null)}>Close</Button>
          </div>
        </div>
      )}
    </Card>
  )
}
