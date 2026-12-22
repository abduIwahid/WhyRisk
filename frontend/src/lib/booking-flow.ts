// Deterministic in-agent appointment booking helpers (Wadi, 2026-12-22).
// The patient assistant books directly in chat: it asks for the missing
// details, shows a summary, and only creates the appointment after the
// patient confirms. Intent/date/doctor matching lives here as pure
// functions so it can be unit-tested without the chat UI or the model —
// booking never depends on the LLM inventing a doctor or a time.

export interface BookableDoctor {
  id: string
  full_name: string
  specialty: string | null
  department: string | null
}

export function isRomanUrdu(text: string): boolean {
  return /\b(kia|kya|hai|hain|mujhe|mujhay|mera|meri|batao|karun|kese|kaise|chahiye|aur|bhi|nahi|kis|kon|karo|kar|do|de|kal|aaj|baje|appointment|book)\b/i.test(text)
    && /\b(kia|kya|hai|hain|mujhe|mujhay|mera|meri|batao|karun|kese|kaise|chahiye|nahi|kis|kon|karo|kal|aaj|baje)\b/i.test(text)
}

export function detectBookingIntent(text: string): boolean {
  const q = text.toLowerCase()
  if (detectCancelIntent(text)) return false
  return (
    /\b(book|booking|schedule|fix)\b[^.]*\b(appointment|visit|checkup|check-up)\b/.test(q) ||
    /\b(appointment|visit)\b[^.]*\b(book|schedule|fix|kar|karo|kr|chahiye|lena|leni)\b/.test(q) ||
    /\bappointment\s+(book\s+)?(kar|karo|kr|karni|karna|chahiye)\b/.test(q) ||
    /\bdoctor\s+se\s+(milna|appointment)\b/.test(q) ||
    /\b(book|appointment)\s+(kar|karo|kr)\s*(do|de|den|dain)?\b/.test(q)
  )
}

export function detectCancelIntent(text: string): boolean {
  const q = text.toLowerCase()
  return /\b(cancel|khatam|mansookh)\b/.test(q) && /\b(appointment|booking|visit)\b/.test(q)
}

export function isYes(text: string): boolean {
  return /^\s*(yes|y|ok|okay|sure|confirm|confirmed|han|haan|ji|theek|thik|kar\s*do|kr\s*do|book\s*kar\s*do|done)\b/i.test(text.trim())
}

export function isNo(text: string): boolean {
  return /^\s*(no|n|nahi|nhi|na|cancel|stop|rehne\s*do|mat\s*karo)\b/i.test(text.trim())
}

// Problem words -> specialty fragments searched in the live directory.
// Only doctors actually returned by the approved+available query can
// ever be offered; no match means we say so, never invent one.
const SPECIALTY_MAP: { keywords: string[]; specialty: string[]; label: string }[] = [
  { keywords: ["sugar", "diabetes", "diabetic", "thyroid", "hormone"], specialty: ["endocrin", "diabet"], label: "Endocrinology" },
  { keywords: ["heart", "dil", "chest", "bp", "blood pressure"], specialty: ["cardio"], label: "Cardiology" },
  { keywords: ["skin", "rash", "acne", "itching", "jild"], specialty: ["dermat"], label: "Dermatology" },
  { keywords: ["eye", "vision", "sight", "aankh", "ankh"], specialty: ["ophthalm", "eye"], label: "Ophthalmology" },
  { keywords: ["tooth", "teeth", "dental", "gum", "daant", "dant"], specialty: ["dent"], label: "Dentistry" },
  { keywords: ["joint", "knee", "back pain", "bone", "arthritis", "ghutna", "kamar"], specialty: ["orthoped", "rheumat"], label: "Orthopedics" },
  { keywords: ["stomach", "abdomen", "digest", "acidity", "nausea", "pait", "pet"], specialty: ["gastro"], label: "Gastroenterology" },
  { keywords: ["kidney", "gurda", "urine"], specialty: ["nephro", "urolog"], label: "Nephrology" },
  { keywords: ["lung", "asthma", "saans", "sans", "cough", "khansi"], specialty: ["pulmon", "chest"], label: "Pulmonology" },
  { keywords: ["child", "baby", "bacha", "bachay"], specialty: ["pediatric", "paediatric"], label: "Pediatrics" },
  { keywords: ["pregnan", "gyn", "women", "aurat"], specialty: ["gyn", "obstet"], label: "Gynecology" },
  { keywords: ["mental", "depress", "anxiety", "stress", "neend", "sleep"], specialty: ["psych"], label: "Psychiatry" },
  { keywords: ["ear", "nose", "throat", "kaan", "naak", "gala"], specialty: ["ent", "otorhino"], label: "ENT" },
  { keywords: ["fever", "flu", "cold", "sore throat", "headache", "bukhar", "sardard", "general"], specialty: ["general", "internal", "family"], label: "General Medicine" },
]

export function matchDoctors(doctors: BookableDoctor[], text: string): { doctors: BookableDoctor[]; label: string | null } {
  const q = text.toLowerCase()
  // Direct doctor-name mention wins.
  const byName = doctors.filter((d) => {
    const name = d.full_name.toLowerCase().replace(/^dr\.?\s*/, "")
    return name.split(/\s+/).filter((w) => w.length > 2).some((w) => q.includes(w))
  })
  if (byName.length > 0) return { doctors: byName, label: null }
  for (const entry of SPECIALTY_MAP) {
    if (entry.keywords.some((k) => q.includes(k))) {
      const matched = doctors.filter((d) =>
        entry.specialty.some((s) => (d.specialty || "").toLowerCase().includes(s) || (d.department || "").toLowerCase().includes(s))
      )
      return { doctors: matched, label: entry.label }
    }
  }
  return { doctors: [], label: null }
}

export function parseChoice(text: string, count: number): number | null {
  const m = text.trim().match(/^(\d{1,2})\b/)
  if (!m) return null
  const n = parseInt(m[1], 10)
  return n >= 1 && n <= count ? n - 1 : null
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
  september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
}
const WEEKDAYS: Record<string, number> = {
  sunday: 0, itwaar: 0, monday: 1, peer: 1, tuesday: 2, mangal: 2,
  wednesday: 3, budh: 3, thursday: 4, jumeraat: 4, friday: 5, juma: 5,
  saturday: 6, hafta: 6,
}

/**
 * Parse a booking date/time from English or Roman Urdu:
 * "kal 4 baje", "tomorrow 4pm", "parso subah 10", "26 Dec 4:30 pm",
 * "friday shaam 5 baje", "2026-12-26 16:00".
 * Returns null when no date is present; `needsTime` when a date was
 * found but no time, so the agent asks only for the time.
 */
export function parseBookingDateTime(
  text: string,
  now: Date = new Date()
): { when: Date; needsTime: boolean } | null {
  const q = ` ${text.toLowerCase()} `
  let day: Date | null = null

  const iso = q.match(/(\d{4})-(\d{2})-(\d{2})/)
  const dmy = q.match(/\b(\d{1,2})[\/](\d{1,2})(?:[\/](\d{2,4}))?\b/)
  const named = q.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\b/)
  const namedRev = q.match(/\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+(\d{1,2})(?:st|nd|rd|th)?\b/)

  if (iso) {
    day = new Date(+iso[1], +iso[2] - 1, +iso[3])
  } else if (named) {
    day = new Date(now.getFullYear(), MONTHS[named[2]], +named[1])
    if (day.getTime() < startOfDay(now).getTime()) day.setFullYear(day.getFullYear() + 1)
  } else if (namedRev) {
    day = new Date(now.getFullYear(), MONTHS[namedRev[1]], +namedRev[2])
    if (day.getTime() < startOfDay(now).getTime()) day.setFullYear(day.getFullYear() + 1)
  } else if (dmy) {
    const year = dmy[3] ? (dmy[3].length === 2 ? 2000 + +dmy[3] : +dmy[3]) : now.getFullYear()
    day = new Date(year, +dmy[2] - 1, +dmy[1])
    if (!dmy[3] && day.getTime() < startOfDay(now).getTime()) day.setFullYear(day.getFullYear() + 1)
  } else if (/\b(parso|day after tomorrow)\b/.test(q)) {
    day = addDays(startOfDay(now), 2)
  } else if (/\b(kal|tomorrow)\b/.test(q)) {
    day = addDays(startOfDay(now), 1)
  } else if (/\b(aaj|today)\b/.test(q)) {
    day = startOfDay(now)
  } else {
    for (const [name, dow] of Object.entries(WEEKDAYS)) {
      if (new RegExp(`\\b${name}\\b`).test(q)) {
        let diff = (dow - now.getDay() + 7) % 7
        if (diff === 0) diff = 7
        day = addDays(startOfDay(now), diff)
        break
      }
    }
  }
  if (!day || Number.isNaN(day.getTime())) return null

  const time = parseTime(q)
  if (!time) return { when: day, needsTime: true }
  day.setHours(time.h, time.m, 0, 0)
  return { when: day, needsTime: false }
}

export function parseTimeOnly(text: string): { h: number; m: number } | null {
  return parseTime(` ${text.toLowerCase()} `)
}

function parseTime(q: string): { h: number; m: number } | null {
  const m = q.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje|bajay)?\b/)
  // Require an explicit time marker unless HH:MM form is used, so a bare
  // date number ("26 Dec") is never read as 26 o'clock.
  const colon = q.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/)
  let h: number, min: number, marker: string | undefined
  if (colon) {
    h = +colon[1]; min = +colon[2]; marker = colon[3]
  } else if (m && m[3]) {
    h = +m[1]; min = m[2] ? +m[2] : 0; marker = m[3]
  } else {
    return null
  }
  if (h > 23 || min > 59) return null
  const evening = /\b(shaam|sham|evening|raat|night|dopahar|afternoon)\b/.test(q)
  const morning = /\b(subah|morning)\b/.test(q)
  if (marker === "pm" && h < 12) h += 12
  else if (marker === "am" && h === 12) h = 0
  else if ((marker === "baje" || marker === "bajay" || !marker) && evening && h < 12) h += 12
  else if ((marker === "baje" || marker === "bajay") && !morning && !evening && h >= 1 && h <= 7) h += 12
  // "4 baje" with no qualifier in a booking context is almost always
  // afternoon; "10 baje" stays morning.
  return { h, m: min }
}

function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
