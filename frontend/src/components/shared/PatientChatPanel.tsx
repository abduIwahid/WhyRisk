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
  detectBookingIntent, detectCancelIntent, isRomanUrdu, isYes, isNo, isStop,
  looksBookingRelated, extractPatientName,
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
const EMERGENCY_REPLY_ROMAN =
  "**Ye emergency ho sakti hai.** Baraye meharbani foran qareebi hospital jayein ya apna local emergency number milayein, chat ke jawab ka intezar na karein.\n\nYe assistant professional medical advice ki jagah nahi leta."
const SELF_HARM_REPLY =
  "**Please stay safe, you matter.** If you might act on thoughts of harming yourself, call your local emergency number or go to the nearest hospital emergency department right now, and tell a trusted person nearby so you are not alone.\n\nYou do not have to face this alone: please reach out to a trusted family member, friend, doctor, or a local crisis helpline in your country right away. This chat cannot provide crisis counselling."
const SELF_HARM_REPLY_ROMAN =
  "**Baraye meharbani apni hifazat karein, aap ahem hain.** Agar khud ko nuqsan pohchane ke khayalat par amal ka khatra hai to foran local emergency number milayein ya qareebi hospital ki emergency mein jayein, aur qareeb kisi bharose wale shakhs ko bata dein taake aap akelay na hon.\n\nAap ko ye akelay bardasht nahi karna: kisi bharose wale ghar wale, dost, doctor, ya apne mulk ki crisis helpline se foran rabta karein. Ye chat crisis counselling nahi de sakti."

// Emergency screen (QA Round 3, ai-chat M5 / patient F8): whole-phrase
// matching with a negation guard, wider than the old four substrings —
// "breath" alone missed "can't breathe" phrasing variants in some
// orders and fired on "no chest pain". Runs BEFORE the API call and
// short-circuits it.
const SELF_HARM_PATTERNS: RegExp[] = [
  /suicid|kill myself|end my life|want to die|harm myself|hurt myself/,
  /khudkushi|khud ko (mar|maar|nuqsan)|apni jaan (le|lena)|jaan lene|marna (chahta|chahti|chahte)|zinda (nahi|nhi) rehna|khud ko khatam/,
]
const EMERGENCY_PATTERNS: RegExp[] = [
  /chest (pain|tightness|pressure)/,
  /heart attack/,
  /can'?t breathe|cannot breathe|difficulty breathing|short(ness)? of breath|struggling to breathe/,
  /stroke|face drooping|slurred speech/,
  /(severe|heavy|won'?t stop) bleeding|bleeding (heavily|a lot)/,
  /seizure|convulsion/,
  /unconscious|passed out|fainted and/,
  /overdose|took too many pills/,
  /severe allergic|throat (is )?(swelling|closing)|anaphyla/,
  /choking/,
  // Roman Urdu (audit 2026-12-22 M5): the assistant invites Roman Urdu,
  // so emergencies in Roman Urdu must escalate deterministically too.
  /(seene|seena|seenay|chhati) (mein|main|me) (dard|jalan|bhari|dabao)|dil (ka|mein|main) (dora|dard)/,
  /saans (nahi|nhi) (aa raha|aa rahi|a raha)|saans lene mein (mushkil|takleef|dushwari)|dam ghut/,
  /behosh|hosh (nahi|nhi)|gir (gaya|gayi) (aur|hai)/,
  /(bohat|bahut|zyada) khoon|khoon beh raha|khoon (ruk|band) nahi/,
  /mirgi (ka)? dora|jhatke (aa|lag) rahe/,
  /falij|munh (terha|tedha)|bol (nahi|nhi) (pa raha|pa rahi|sakta)|bazu (nahi|nhi) (uth|hil)/,
  /(goliyan|goli|zehar|zahar) kha (li|liya|lein)|zyada goliyan/,
  /gala (band|sooj)|gale mein soojan/,
]

function isNegated(q: string, match: RegExpExecArray): boolean {
  // Negation counts only inside the same clause (audit M5): bound the
  // look-back at clause separators / contrast words, so "no fever but
  // chest pain" still escalates, while "no chest pain" does not.
  const rawBefore = q.slice(Math.max(0, match.index - 40), match.index)
  const clauseBefore = rawBefore.split(/[,.;!?]|\b(but|lekin|magar|par)\b/).pop() || ""
  if (/\b(no|not|don'?t|doesn'?t|never|without|nahi|nhi)\b[^.]*$/.test(clauseBefore)) return true
  // Roman Urdu negation follows the symptom: "seene mein dard nahi hai".
  // Skip when the pattern itself contains nahi (e.g. saans nahi aa raha).
  if (!/nahi|nhi/.test(match[0])) {
    const after = q.slice(match.index + match[0].length, match.index + match[0].length + 16)
    if (/^\s*(nahi|nhi|no)\b/.test(after.split(/[,.;!?]/)[0])) return true
  }
  return false
}

function detectEmergencyKind(message: string): "self-harm" | "emergency" | null {
  const q = ` ${message.toLowerCase()} `
  const hits = (patterns: RegExp[]) =>
    patterns.some((pattern) => {
      const global = new RegExp(pattern.source, "g")
      let match: RegExpExecArray | null
      while ((match = global.exec(q)) !== null) {
        if (!isNegated(q, match)) return true
      }
      return false
    })
  if (hits(SELF_HARM_PATTERNS)) return "self-harm"
  if (hits(EMERGENCY_PATTERNS)) return "emergency"
  return null
}

function emergencyReply(message: string): string | null {
  const kind = detectEmergencyKind(message)
  if (!kind) return null
  const roman = /\b(hai|hain|mujhe|mera|meri|nahi|nhi|dard|saans|khudkushi|chahta|chahti)\b/i.test(message)
  if (kind === "self-harm") return roman ? SELF_HARM_REPLY_ROMAN : SELF_HARM_REPLY
  return roman ? EMERGENCY_REPLY_ROMAN : EMERGENCY_REPLY
}

function generateLocalFallback(message: string): string {
  const q = message.toLowerCase()
  const emergency = emergencyReply(message)
  if (emergency) return emergency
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

// In-agent booking, free-form (Wadi, 2026-12-22): patient fixed
// pattern par nahi chalta. Details kisi bhi order mein, aik message
// mein ya kai mein, Roman Urdu / English mix mein aa sakti hain;
// beech mein sawal aur mind-change bhi chalta hai. Har message se
// deterministic parser + LLM extraction (/api/chat/booking-extract)
// entities nikal kar draft mein merge karte hain; agent sirf wohi
// poochta hai jo reh gaya ho, aur booking summary confirm hone ke
// baad hi banti hai. Doctor hamesha approved+available directory se.
interface BookingDraft {
  roman: boolean
  problem?: string
  doctor?: BookableDoctor
  offered?: BookableDoctor[]
  offeredLabel?: string | null
  patientName?: string
  profileName?: string
  day?: Date
  time?: { h: number; m: number }
  awaitingConfirm?: boolean
}

interface Extracted {
  intent: "book" | "cancel" | "question" | "other"
  problem: string | null
  doctorId: string | null
  doctorChoice: number | null
  patientName: string | null
  date: string | null
  time: string | null
  confirm: boolean
  deny: boolean
  stop: boolean
}

type CancelFlow =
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
  const [draft, setDraft] = useState<BookingDraft | null>(null)
  const [cancelFlow, setCancelFlow] = useState<CancelFlow | null>(null)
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

  const draftSummary = (d: BookingDraft): string => {
    const lines: string[] = []
    if (d.problem) lines.push(d.roman ? `- Problem: **${d.problem}**` : `- Problem: **${d.problem}**`)
    if (d.doctor) lines.push(`- Doctor: **${doctorDisplayName(d.doctor.full_name)}**${d.doctor.specialty ? ` — ${d.doctor.specialty}` : ""}`)
    if (d.patientName) lines.push(d.roman ? `- Naam: **${d.patientName}**` : `- Name: **${d.patientName}**`)
    if (d.day && d.time) {
      const when = new Date(d.day); when.setHours(d.time.h, d.time.m, 0, 0)
      lines.push(d.roman ? `- Din aur waqt: **${fmtWhen(when)}**` : `- Date and time: **${fmtWhen(when)}**`)
    } else if (d.day) {
      lines.push(d.roman ? `- Din: **${fmtWhen(d.day).split(",").slice(0, 2).join(",")}**` : `- Day: **${fmtWhen(d.day).split(",").slice(0, 2).join(",")}**`)
    } else if (d.time) {
      const t = new Date(); t.setHours(d.time.h, d.time.m, 0, 0)
      lines.push(d.roman ? `- Waqt: **${t.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}**` : `- Time: **${t.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}**`)
    }
    return lines.join("\n")
  }

  const profileNameOf = async (): Promise<string> => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return ""
    const { data } = await supabase.from("profiles").select("full_name").eq("id", user.id).single()
    return data?.full_name || ""
  }

  /** Draft dekh kar sirf reh gayi cheez poochta hai, organized andaaz mein. */
  const nextStep = async (d: BookingDraft) => {
    const roman = d.roman
    if (!d.doctor) {
      const doctors = await loadDoctors()
      if (!doctors) { say(roman ? "Doctor list load nahi ho saki, thodi dair baad phir try karein." : "I could not load the doctor list just now, please try again in a moment."); setDraft(d); return }
      if (doctors.length === 0) {
        say(roman ? "Filhal yahan koi doctor available nahi hai jis se appointment book ho sake. Thodi dair baad phir check karein." : "No doctor is currently available for booking here. Please check back later.")
        setDraft(null); return
      }
      if (d.problem) {
        const { doctors: matched, label } = matchDoctors(doctors, d.problem)
        if (matched.length === 1) { d = { ...d, doctor: matched[0], offered: undefined }; return nextStep(d) }
        const offered = matched.length > 1 ? matched : doctors
        const list = offered.map((doc, i) => `${i + 1}. **${doctorDisplayName(doc.full_name)}**${doc.specialty ? ` — ${doc.specialty}` : ""}`).join("\n")
        const known = draftSummary(d)
        say(roman
          ? `${known ? `Note kar liya:\n${known}\n\n` : ""}${matched.length > 1 && label ? `Aap ki problem ke liye **${label}** ka doctor munasib rahega. ` : label && matched.length === 0 ? `Filhal yahan koi aisa doctor available nahi jo aap ki problem solve kar sake (${label}). Available doctors ye hain:\n` : "Available doctors ye hain:\n"}${list}\n\nKis doctor se appointment book karun? Number ya naam likh dein.`
          : `${known ? `Noted:\n${known}\n\n` : ""}${matched.length > 1 && label ? `For your problem, a **${label}** doctor fits best. ` : label && matched.length === 0 ? `Right now there is no available doctor here for this problem (${label}). These doctors are available:\n` : "These doctors are available:\n"}${list}\n\nWhich doctor should I book? Reply with the number or name.`)
        setDraft({ ...d, offered, offeredLabel: label }); return
      }
      const known = draftSummary(d)
      say(roman
        ? `${known ? `Note kar liya:\n${known}\n\n` : "Zaroor, main appointment book kar deta hun.\n\n"}Bas ye bata dein: problem kya hai, ya kis doctor se milna hai?`
        : `${known ? `Noted:\n${known}\n\n` : "Sure, I can book that for you.\n\n"}Just tell me: what is the problem, or which doctor would you like to see?`)
      setDraft(d); return
    }
    if (!d.patientName) {
      const profileName = d.profileName ?? (await profileNameOf())
      const known = draftSummary(d)
      say(roman
        ? `${known ? `Note kar liya:\n${known}\n\n` : ""}Patient ka naam bata dein${profileName ? ` — profile par **${profileName}** hai, yehi hai to **han** likh dein, warna sahi naam likh dein` : ""}.`
        : `${known ? `Noted:\n${known}\n\n` : ""}Now the patient name${profileName ? ` — your profile says **${profileName}**, reply **yes** if that is correct, or write the right name` : ""}.`)
      setDraft({ ...d, profileName }); return
    }
    if (!d.day || !d.time) {
      const known = draftSummary(d)
      say(roman
        ? `${known ? `Note kar liya:\n${known}\n\n` : ""}${!d.day && !d.time ? "Ab din aur waqt bata dein, jese: **kal 4 baje**, **parso subah 10**, ya **26 Dec shaam 5 baje**." : !d.day ? "Kis din? Jese: **kal**, **parso**, **jumma**, ya **26 tareekh**." : "Kis waqt? Jese: **4 baje**, **subah 10**, ya **shaam 5 baje**."}`
        : `${known ? `Noted:\n${known}\n\n` : ""}${!d.day && !d.time ? "Now the day and time, for example: **tomorrow 4pm**, **Friday morning 10**, or **26 Dec 5pm**." : !d.day ? "Which day? For example: **tomorrow**, **Friday**, or **26 Dec**." : "What time? For example: **4pm**, **10 in the morning**, or **5 in the evening**."}`)
      setDraft(d); return
    }
    const when = new Date(d.day); when.setHours(d.time.h, d.time.m, 0, 0)
    if (when.getTime() < Date.now() + 60 * 60 * 1000) {
      say(roman
        ? `Ye din aur waqt guzar chuka hai ya bohat qareeb hai: **${fmtWhen(when)}**.\n\nKam az kam aik ghanta baad ka din aur waqt bata dein, jese: **kal 4 baje**.`
        : `That day and time has passed or is too soon: **${fmtWhen(when)}**.\n\nPlease pick a time at least an hour from now, for example: **tomorrow 4pm**.`)
      setDraft({ ...d, day: undefined, time: undefined, awaitingConfirm: false }); return
    }
    if (when.getTime() > Date.now() + 90 * 24 * 60 * 60 * 1000) {
      say(roman ? "Appointment zyada se zyada 90 din aage book ho sakti hai. Qareeb ki tareekh bata dein." : "Appointments can be booked up to 90 days ahead. Please pick an earlier date.")
      setDraft({ ...d, day: undefined, awaitingConfirm: false }); return
    }
    say(roman
      ? `Summary check kar lein:\n${draftSummary(d)}\n\nConfirm karun to booking kar dun? **Han** likhein ya neeche Confirm dabayein. Kuch badalna hai to bas bata dein.`
      : `Please check the summary:\n${draftSummary(d)}\n\nShall I book it? Reply **yes** or tap Confirm below. To change anything, just tell me.`)
    setDraft({ ...d, awaitingConfirm: true })
  }

  const extractViaLlm = async (text: string, d: BookingDraft | null): Promise<Extracted | null> => {
    try {
      const res = await fetch("/api/chat/booking-extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(9_000),
        body: JSON.stringify({ message: text, draft: d ? draftSummary(d).replace(/\*\*/g, "") : "" }),
      })
      if (!res.ok) return null
      const body = (await res.json().catch(() => null)) as { ok?: boolean; extracted?: Extracted } | null
      return body?.ok && body.extracted ? body.extracted : null
    } catch {
      return null
    }
  }

  const createBooking = async (doctor: BookableDoctor, reason: string, when: Date, roman: boolean) => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { say(roman ? "Booking ke liye sign in zaroori hai." : "You must be signed in to book."); setDraft(null); return }
    const nowMs = Date.now()
    if (when.getTime() < nowMs + 60 * 60 * 1000) {
      say(roman ? "Ye waqt bohat qareeb ya guzar chuka hai. Kam az kam aik ghanta baad ka waqt bata dein." : "That time is too soon or has passed. Please pick a time at least an hour from now.")
      setDraft((c) => (c ? { ...c, day: undefined, time: undefined, awaitingConfirm: false } : c)); return
    }
    if (when.getTime() > nowMs + 90 * 24 * 60 * 60 * 1000) {
      say(roman ? "Appointment zyada se zyada 90 din aage book ho sakti hai. Qareeb ki tareekh bata dein." : "Appointments can be booked up to 90 days ahead. Please pick an earlier date.")
      setDraft((c) => (c ? { ...c, day: undefined, awaitingConfirm: false } : c)); return
    }
    const { data: fresh } = await supabase
      .from("profiles")
      .select("id, availability_status, doctors!doctors_user_id_fkey!inner(status)")
      .eq("id", doctor.id).eq("role", "doctor").single()
    const row = fresh as unknown as { availability_status?: string; doctors?: { status?: string } } | null
    if (!row || row.availability_status !== "available" || row.doctors?.status !== "approved") {
      say(roman ? "Ye doctor ab available nahi hain. Koi aur doctor choose kar lein, main list dikha deta hun." : "That doctor is no longer available. Let me show the available doctors again.")
      setDraft((c) => (c ? { ...c, doctor: undefined, awaitingConfirm: false } : c))
      if (draft) void nextStep({ ...draft, doctor: undefined, awaitingConfirm: false })
      return
    }
    const clashStart = new Date(when.getTime() - 30 * 60 * 1000).toISOString()
    const clashEnd = new Date(when.getTime() + 30 * 60 * 1000).toISOString()
    const { data: clashes, error: clashError } = await supabase
      .from("appointments").select("id").eq("doctor_id", doctor.id)
      .neq("status", "Cancelled").gte("scheduled_at", clashStart).lte("scheduled_at", clashEnd).limit(1)
    if (clashError) { say(roman ? "Waqt check nahi ho saka, thodi dair baad phir try karein." : "I could not check that time just now, please try again."); return }
    if (clashes && clashes.length > 0) {
      say(roman ? `**${fmtWhen(when)}** par is doctor ki pehle se appointment hai. Koi aur waqt bata dein.` : `That time is already booked with this doctor. Please pick a different time.`)
      setDraft((c) => (c ? { ...c, time: undefined, awaitingConfirm: false } : c)); return
    }
    const { data: inserted, error: insertError } = await supabase.from("appointments").insert({
      patient_id: user.id, doctor_id: doctor.id,
      scheduled_at: when.toISOString(), reason: reason || null, status: "Requested",
    }).select("id").single()
    if (insertError || !inserted?.id) {
      console.error("Agent booking failed:", insertError)
      say(roman ? "Appointment book nahi ho saki. Details check karke phir try karein, ya Book Appointment page se book kar lein." : "Your appointment could not be booked. Please try again, or use the Book Appointment page.")
      setDraft(null); return
    }
    setDraft(null)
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
    setCancelFlow({ step: "cancel-choice", roman, appointments })
  }

  const cancelAppointment = async (appt: OwnAppointment, roman: boolean) => {
    const supabase = createClient()
    const { error } = await supabase.from("appointments").update({ status: "Cancelled" }).eq("id", appt.id)
    setCancelFlow(null)
    if (error) { say(roman ? "Appointment cancel nahi ho saki, My Appointments se try karein." : "That appointment could not be cancelled, please try from My Appointments."); return }
    say(roman ? `**${appt.doctorName}** ke sath ${fmtWhen(new Date(appt.scheduled_at))} wali appointment cancel kar di hai.` : `Your appointment with **${appt.doctorName}** on ${fmtWhen(new Date(appt.scheduled_at))} is cancelled.`)
    void fetch("/api/appointments/notify", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appointmentId: appt.id, kind: "cancellation" }),
    }).catch(() => {})
  }

  /** Returns true when the message was consumed by the booking flow. */
  const handleFlowMessage = async (text: string): Promise<boolean> => {
    const roman = draft?.roman ?? cancelFlow?.roman ?? isRomanUrdu(text)

    if (cancelFlow) {
      if (cancelFlow.step === "cancel-choice") {
        const idx = parseChoice(text, cancelFlow.appointments.length)
        if (idx === null) { say(cancelFlow.roman ? "List mein se number likh dein." : "Reply with the number from the list."); return true }
        const appt = cancelFlow.appointments[idx]
        say(cancelFlow.roman ? `**${appt.doctorName}** ke sath ${fmtWhen(new Date(appt.scheduled_at))} wali appointment cancel kar dun? **Han** ya **nahi** likhein.` : `Cancel your appointment with **${appt.doctorName}** on ${fmtWhen(new Date(appt.scheduled_at))}? Reply **yes** or **no**.`)
        setCancelFlow({ step: "cancel-confirm", roman: cancelFlow.roman, appointment: appt }); return true
      }
      if (isYes(text)) { await cancelAppointment(cancelFlow.appointment, cancelFlow.roman); return true }
      say(cancelFlow.roman ? "Theek hai, appointment cancel nahi ki." : "Okay, your appointment stays as it is.")
      setCancelFlow(null); return true
    }

    if (detectCancelIntent(text)) { setDraft(null); await startCancel(roman); return true }

    const deterministicIntent = detectBookingIntent(text)
    if (!draft && !deterministicIntent && !looksBookingRelated(text)) return false

    // LLM extraction + deterministic parser, dono; LLM date/time/naam
    // mein aage, parser khali jagah bharta hai. Aik fail ho to doosra.
    const extracted = await extractViaLlm(text, draft)
    if (!draft && !deterministicIntent && extracted?.intent !== "book") return false
    if (extracted?.intent === "cancel") { setDraft(null); await startCancel(roman); return true }

    const d: BookingDraft = draft ? { ...draft, roman: isRomanUrdu(text) ? true : text.trim().split(/\s+/).length > 3 ? false : draft.roman } : { roman }
    let gotEntity = false

    if (extracted?.stop || (draft && isStop(text) && !extracted?.date && !extracted?.time)) {
      say(d.roman ? "Theek hai, booking rok di hai. Kuch aur madad chahiye to bata dein." : "Okay, I have stopped the booking. Tell me if you need anything else.")
      setDraft(null); return true
    }

    // Deterministic din/waqt/naam
    const parsed = parseBookingDateTime(text)
    if (parsed) {
      d.day = new Date(parsed.when); d.day.setHours(0, 0, 0, 0); gotEntity = true
      if (!parsed.needsTime) d.time = { h: parsed.when.getHours(), m: parsed.when.getMinutes() }
    } else {
      const t = parseTimeOnly(text)
      if (t && (draft || deterministicIntent)) { d.time = t; gotEntity = true }
    }
    const nameFromText = extractPatientName(text)
    if (nameFromText) { d.patientName = nameFromText; gotEntity = true }

    // LLM entities override (mind-change yahin se aata hai)
    if (extracted?.problem) { d.problem = extracted.problem; gotEntity = true }
    if (extracted?.patientName) { d.patientName = extracted.patientName; gotEntity = true }
    if (extracted?.date) {
      const [y, mo, da] = extracted.date.split("-").map(Number)
      d.day = new Date(y, mo - 1, da); gotEntity = true
    }
    if (extracted?.time) {
      const [h, m] = extracted.time.split(":").map(Number)
      d.time = { h, m }; gotEntity = true
    }

    // Doctor: naam / number / LLM id — hamesha live directory se
    const doctors = await loadDoctors()
    if (doctors && doctors.length > 0) {
      let chosen: BookableDoctor | undefined
      if (extracted?.doctorId) chosen = doctors.find((doc) => doc.id === extracted.doctorId)
      if (!chosen && d.offered && extracted?.doctorChoice) chosen = d.offered[extracted.doctorChoice - 1]
      if (!chosen && d.offered) {
        const idx = parseChoice(text, d.offered.length)
        if (idx !== null) chosen = d.offered[idx]
      }
      if (!chosen) {
        const byName = matchDoctors(doctors, text).doctors
        // Naam tabhi jab message mein doctor ka naam asal mein ho,
        // problem ke alfaaz se specialty match doctor-select nahi karta.
        const nameHit = byName.filter((doc) =>
          doc.full_name.toLowerCase().replace(/^dr\.?\s*/, "").split(/\s+/).some((w) => w.length > 2 && text.toLowerCase().includes(w)))
        if (nameHit.length === 1) chosen = nameHit[0]
      }
      if (chosen) { d.doctor = chosen; d.offered = undefined; gotEntity = true }
      if (!d.problem) {
        const { label } = matchDoctors(doctors, text)
        if (label) { d.problem = text.trim().slice(0, 120); gotEntity = true }
      }
    }

    const confirmed = extracted?.confirm || isYes(text)
    const denied = extracted?.deny || isNo(text)

    // Summary par han = booking; nahi = kya badalna hai, draft rehta hai
    if (d.awaitingConfirm && d.doctor && d.day && d.time) {
      if (confirmed && !gotEntity) {
        const when = new Date(d.day); when.setHours(d.time.h, d.time.m, 0, 0)
        await createBooking(d.doctor, `${d.problem || "Appointment"}${d.patientName ? ` (Patient: ${d.patientName})` : ""}`, when, d.roman)
        return true
      }
      if (denied && !gotEntity) {
        say(d.roman ? "Theek hai, abhi booking nahi ki. Kya badalna hai — doctor, din, waqt ya naam? Bas bata dein." : "Okay, I have not booked yet. What should I change — doctor, day, time or name? Just tell me.")
        setDraft({ ...d, awaitingConfirm: false }); return true
      }
    }

    // Beech mein sawal: draft mehfooz, jawab aam chat se
    if (!gotEntity && (extracted?.intent === "question" || /\?\s*$/.test(text.trim()))) {
      if (draft) setDraft(d)
      return false
    }

    // Naam ka jawab: doctor select, naam reh gaya, aur message saaf
    // naam jaisa hai (ya profile naam par han)
    if (!d.patientName && d.doctor) {
      if (isYes(text) && d.profileName) { d.patientName = d.profileName; gotEntity = true }
      else if (!gotEntity && /^[A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*){0,3}$/.test(text.trim()) && text.trim().length >= 2) {
        d.patientName = text.trim(); gotEntity = true
      }
    }
    // Problem ka jawab: koi entity nahi mili, message hi problem hai
    if (!d.problem && !d.doctor && !gotEntity && draft && !isYes(text) && !isNo(text)) {
      d.problem = text.trim().slice(0, 120); gotEntity = true
    }

    d.awaitingConfirm = false
    await nextStep(d)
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
      const emergency = emergencyReply(text)
      if (emergency) {
        setMessages((prev) => [...prev, { id: (Date.now() + 1).toString(), role: "assistant", content: emergency }])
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
          signal: AbortSignal.timeout(60_000),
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

      {draft?.awaitingConfirm && (
        <div className="flex gap-2 px-4 pb-2">
          <Button type="button" className="flex-1 gap-2" disabled={isLoading} onClick={() => handleSend(draft.roman ? "han" : "yes")}>
            <Check className="h-4 w-4" /> Confirm booking
          </Button>
          <Button type="button" variant="outline" className="flex-1 gap-2" disabled={isLoading} onClick={() => handleSend(draft.roman ? "nahi" : "no")}>
            <X className="h-4 w-4" /> {draft.roman ? "Nahi" : "Cancel"}
          </Button>
        </div>
      )}
      {draft?.offered && !draft.doctor && (
        <div className="flex flex-wrap gap-2 px-4 pb-2">
          {draft.offered.map((d, i) => (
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
          Your messages are sent to Groq (with Google Gemini as fallback) to generate answers. Please verify anything important with a doctor.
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
