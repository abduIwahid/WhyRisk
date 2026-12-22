import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { checkRateLimit, rateLimitBody } from "@/lib/rate-limit"
import { readJsonBody } from "@/lib/read-json-body"

// Free-form booking extraction (Wadi, 2026-12-22): patient fixed
// pattern par nahi chalta — details kisi bhi order mein, aik message
// mein ya kai mein, Roman Urdu / English mix mein de sakta hai, beech
// mein sawal bhi pooch sakta hai aur mind bhi change kar sakta hai.
// Ye route LLM se sirf entities nikalta hai (problem, doctor, naam,
// din, waqt, confirm/deny, sawal hai ya nahi); server har cheez
// validate karta hai — doctor sirf live approved+available directory
// se, date/time asal calendar values. Booking client tabhi banata
// hai jab patient summary confirm kare. LLM fail ho to {ok:false}
// aur client deterministic parser se flow chala leta hai.

const GEMINI_MODELS = Array.from(
  new Set(["gemini-2.5-flash-lite", process.env.GEMINI_MODEL?.trim(), "gemini-2.5-flash"].filter((m): m is string => Boolean(m)))
)

const GLOSSARY = `Roman Urdu glossary — patient ye alfaz use karega, sahi samajhna:
- Din: aaj=today, kal=tomorrow (context se kabhi yesterday, booking mein hamesha tomorrow), parso=day after tomorrow, tarso=3 days later, agla/agli=next, pichla=previous, hafta=week (aur Saturday bhi), itwaar=Sunday, peer=Monday, mangal=Tuesday, budh=Wednesday, jumeraat=Thursday, juma/jumma=Friday, tareekh=date of month, din baad=days later.
- Waqt: subah=morning, dopahar=afternoon/noon, shaam/sham=evening, raat=night, baje/bajay=o'clock, adha/sade=half past (sade teen=3:30), sava=quarter past (sava char=4:15), paune=quarter to (paune paanch=4:45), word numbers: aik/ek=1 do=2 teen=3 char/chaar=4 paanch=5 chhe=6 saat=7 aath=8 nau=9 das=10 gyarah=11 barah=12. Bina qualifier 1-7 baje aam tor par dopahar/shaam hota hai (4 baje=16:00), 8-12 subah/dopahar.
- Bemariyan: sugar=diabetes, bukhar=fever, dard=pain, sar dard=headache, khansi=cough, zukam/nazla=cold, dil=heart, seena=chest, gurda=kidney, jigar=liver, pait=stomach, ankh=eye, kaan=ear, naak=nose, gala=throat, daant=tooth, haddi=bone, jor=joint, ghutna=knee, kamar=back, jild=skin, saans=breathing, kamzori=weakness, takleef=discomfort, bemari=illness.
- Aam alfaz: mujhe=I need/to me, chahiye=want/need, kar do=please do it, batao=tell me, dikhao=show me, kab=when, kahan=where, kon=who, konsa=which, milna hai=want to meet, dikhana hai=want to show/get checked, han/ji= yes, nahi=no, theek hai=okay, rehne do=leave it/stop, badal do=change it, pehla=first, dusra=second, teesra=third.`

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

export async function POST(request: Request) {
  try {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ ok: false }, { status: 401 })
    const limit = checkRateLimit(`booking-extract:${user.id}`, 30, 60_000)
    if (!limit.allowed) return NextResponse.json({ ok: false, ...rateLimitBody() }, { status: 429 })

    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single()
    if (profile && profile.role !== "patient") return NextResponse.json({ ok: false }, { status: 403 })

    const parsed = await readJsonBody(request, 16_384)
    const body = (parsed.ok ? parsed.value : null) as { message?: unknown; draft?: unknown } | null
    const message = typeof body?.message === "string" ? body.message.slice(0, 1000) : ""
    if (!message) return NextResponse.json({ ok: false }, { status: 400 })
    const draft = typeof body?.draft === "string" ? body.draft.slice(0, 500) : ""

    const { data: directory } = await supabase
      .from("profiles")
      .select("id, full_name, specialty, doctors!doctors_user_id_fkey!inner(status)")
      .eq("role", "doctor")
      .eq("doctors.status", "approved")
      .eq("availability_status", "available")
      .order("full_name")
      .limit(30)
    const doctors = (directory || []) as { id: string; full_name: string; specialty: string | null }[]

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) return NextResponse.json({ ok: false }, { status: 503 })

    const nowPkt = new Date().toLocaleString("en-GB", { timeZone: "Asia/Karachi", weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })
    const prompt = `You extract appointment-booking details from ONE patient message for a hospital chat. The patient speaks freely — details in any order, Roman Urdu, English, or mixed, typos included. Extract ONLY what THIS message says; never invent.

${GLOSSARY}

Current date/time in Pakistan (Asia/Karachi): ${nowPkt}.
Already-known booking draft (may be empty): ${draft || "none"}
Available doctors (id | name | specialty):
${doctors.map((d) => `${d.id} | ${d.full_name} | ${d.specialty || ""}`).join("\n") || "none"}

Patient message: """${message}"""

Return ONLY JSON with these keys:
- intent: "book" if they want an appointment/doctor visit or are giving booking details, "cancel" if cancelling an appointment, "question" if mainly asking a question (even mid-booking), else "other".
- problem: their health problem in short English words (e.g. "sugar/diabetes", "fever", "knee pain"), or null.
- doctorId: id from the list ONLY if they named/chose that doctor, else null. Never invent an id.
- doctorChoice: 1-based number if they picked from a numbered list (pehla=1, dusra=2), else null.
- patientName: patient name if stated, else null.
- date: appointment date as YYYY-MM-DD computed from the Pakistan date above (kal=tomorrow, parso=+2, tarso=+3, weekday names, "26 tareekh", "26 Dec"), or null if no day given.
- time: appointment time as HH:MM 24-hour (4 baje=16:00, subah 10=10:00, shaam 5=17:00, sade teen=15:30), or null if no time given.
- confirm: true only if they clearly agree/confirm (han, ji, yes, ok kar do, bilkul).
- deny: true only if they clearly refuse the summary (nahi, galat hai).
- stop: true if they want to stop booking altogether (rehne do, mat karo, cancel kar do booking).
A change of mind counts: extract the NEW value (e.g. "nahi, kal nahi parso" -> date = parso, deny=false unless refusing everything).`

    const requestBody = JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 300,
        thinkingConfig: { thinkingBudget: 0 },
        responseMimeType: "application/json",
      },
    })

    let raw: string | null = null
    for (const model of GEMINI_MODELS) {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 6_000)
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          signal: controller.signal,
          body: requestBody,
        })
        if (!res.ok) continue
        const data = await res.json().catch(() => null)
        raw = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") || null
        if (raw) break
      } catch {
        // next model / deterministic fallback on the client
      } finally {
        clearTimeout(timeout)
      }
    }
    if (!raw) return NextResponse.json({ ok: false }, { status: 502 })

    let obj: Record<string, unknown>
    try {
      obj = JSON.parse(raw.replace(/^```(?:json)?|```$/g, "").trim())
    } catch {
      return NextResponse.json({ ok: false }, { status: 502 })
    }

    // Server validation: nothing the model said is trusted as-is.
    const doctorIds = new Set(doctors.map((d) => d.id))
    const dateOk = typeof obj.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.date) &&
      !Number.isNaN(new Date(`${obj.date}T00:00:00`).getTime())
    const timeOk = typeof obj.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(obj.time)
    const extracted: Extracted = {
      intent: ["book", "cancel", "question", "other"].includes(String(obj.intent)) ? (obj.intent as Extracted["intent"]) : "other",
      problem: typeof obj.problem === "string" && obj.problem.trim() ? obj.problem.trim().slice(0, 120) : null,
      doctorId: typeof obj.doctorId === "string" && doctorIds.has(obj.doctorId) ? obj.doctorId : null,
      doctorChoice: typeof obj.doctorChoice === "number" && obj.doctorChoice >= 1 && obj.doctorChoice <= 30 ? obj.doctorChoice : null,
      patientName: typeof obj.patientName === "string" && obj.patientName.trim().length >= 2 ? obj.patientName.trim().slice(0, 80) : null,
      date: dateOk ? (obj.date as string) : null,
      time: timeOk ? (obj.time as string) : null,
      confirm: obj.confirm === true,
      deny: obj.deny === true,
      stop: obj.stop === true,
    }
    return NextResponse.json({ ok: true, extracted })
  } catch (error) {
    console.error("[api/chat/booking-extract] Unexpected error:", error)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}
