// Free-form in-agent appointment booking helpers (Wadi, 2026-12-22).
// The patient can give details in ANY order, in one message or many,
// change their mind, and mix Roman Urdu / English. This module is the
// deterministic layer (intent, date/time, doctor matching, name) that
// runs alongside LLM extraction in /api/chat/booking-extract; either
// layer alone can carry the flow, and booking only happens after the
// patient confirms a summary. Doctors always come from the live
// approved+available directory, never from the model.
//
// Roman Urdu vocabulary the parser understands:
//   din:    aaj, kal, parso, tarso (3 din baad), agla/agli, pichla,
//           hafta, itwaar, peer, mangal, budh, jumeraat, juma/jumma,
//           hafta (Saturday), tareekh, din baad
//   waqt:   subah, dopahar, shaam/sham, raat, baje/bajay/bajey,
//           adha/sade (half past), sava (quarter past), paune
//           (quarter to), word numbers aik..barah
//   bemari: sugar, bukhar, dard, khansi, dil, gurda, jigar, ankh,
//           kaan, haddi, jild, pait, kamar, ghutna, saans, gala...

export interface BookableDoctor {
  id: string
  full_name: string
  specialty: string | null
  department: string | null
}

export function isRomanUrdu(text: string): boolean {
  return /\b(kia|kya|hai|hain|mujhe|mujhay|mera|meri|batao|karun|kese|kaise|chahiye|nahi|kis|kon|karo|kal|aaj|baje|parso|subah|shaam|sham|dopahar|raat|dikhao|kab|kahan|bemari|takleef|dard|bukhar)\b/i.test(text)
}

export function detectBookingIntent(text: string): boolean {
  const q = text.toLowerCase()
  if (detectCancelIntent(text)) return false
  return (
    /\b(book|booking|schedule|fix)\b[^.]*\b(appointment|visit|checkup|check-up|doctor)?\b/.test(q) && /\b(book|booking|schedule)\b/.test(q) ||
    /\b(appointment|visit|checkup|check-up)\b[^.]*\b(book|schedule|fix|kar|karo|kr|chahiye|lena|leni|karwana|karwani)\b/.test(q) ||
    /\bappointment\s+(book\s+)?(kar|karo|kr|karni|karna|chahiye)\b/.test(q) ||
    /\bdoctor\s+(se|ko|ke\s*paas|ke\s*pas)?\s*(milna|milne|dikhana|dikhane|appointment|chahiye)\b/.test(q) ||
    /\b(doctor|checkup|muaina)\s+(dikhana|karwana|karwani|chahiye)\b/.test(q) ||
    /\bmilna\s+hai\b[^.]*\bdoctor\b/.test(q) ||
    /\b(book|appointment)\s+(kar|karo|kr)\s*(do|de|den|dain|dijiye)?\b/.test(q) ||
    /\b(book|kr|kar)\s*(do|de)\b[^.]*\b(appointment|doctor)\b/.test(q) ||
    (/\bappointment\b/.test(q) && /\b(kal|aaj|parso|baje|doctor|chahiye)\b/.test(q))
  )
}

/** Booking-ish words: worth asking the LLM extractor even when the
 *  deterministic intent check is unsure, so free-form phrasing works. */
export function looksBookingRelated(text: string): boolean {
  return /\b(appointment|book|booking|doctor|checkup|check-up|milna|dikhana|muaina|schedule|visit)\b/i.test(text)
}

export function detectCancelIntent(text: string): boolean {
  const q = text.toLowerCase()
  return /\b(cancel|khatam|mansookh)\b/.test(q) && /\b(appointment|booking|visit)\b/.test(q)
}

export function isYes(text: string): boolean {
  return /^\s*(yes|y|ok|okay|sure|confirm|confirmed|han|haan|ji|g|bilkul|sahi|theek|thik|acha|accha|kar\s*do|kr\s*do|book\s*kar\s*do|done|zaroor)\b/i.test(text.trim())
}

export function isNo(text: string): boolean {
  return /^\s*(no|n|nahi|nhi|na|cancel|stop|rehne\s*do|mat\s*karo|abhi\s*nahi)\b/i.test(text.trim())
}

export function isStop(text: string): boolean {
  return /\b(rehne\s*do|mat\s*karo|band\s*karo|chor\s*do|choro|stop|abhi\s*nahi|nahi\s*karna|nahi\s*chahiye)\b/i.test(text)
}

// Problem words -> specialty fragments searched in the live directory.
// Roman Urdu bemariyan included. Only doctors actually returned by
// the approved+available query can ever be offered.
const SPECIALTY_MAP: { keywords: string[]; specialty: string[]; label: string }[] = [
  { keywords: ["sugar", "diabetes", "diabetic", "thyroid", "hormone", "shugar"], specialty: ["endocrin", "diabet"], label: "Endocrinology" },
  { keywords: ["heart", "dil", "chest pain", "bp", "blood pressure", "seena"], specialty: ["cardio"], label: "Cardiology" },
  { keywords: ["skin", "rash", "acne", "itching", "jild", "kharish", "daane", "danay"], specialty: ["dermat"], label: "Dermatology" },
  { keywords: ["eye", "vision", "sight", "aankh", "ankh", "nazar"], specialty: ["ophthalm", "eye"], label: "Ophthalmology" },
  { keywords: ["tooth", "teeth", "dental", "gum", "daant", "dant", "masood"], specialty: ["dent"], label: "Dentistry" },
  { keywords: ["joint", "knee", "back pain", "bone", "arthritis", "ghutna", "kamar", "haddi", "jor", "jodon", "gardan", "kandha"], specialty: ["orthoped", "rheumat"], label: "Orthopedics" },
  { keywords: ["stomach", "abdomen", "digest", "acidity", "nausea", "pait", "pet", "jigar", "liver", "qabz", "dast", "ulti", "tezab"], specialty: ["gastro"], label: "Gastroenterology" },
  { keywords: ["kidney", "gurda", "urine", "peshab", "masana"], specialty: ["nephro", "urolog"], label: "Nephrology" },
  { keywords: ["lung", "asthma", "saans", "sans", "cough", "khansi", "dama", "balgham"], specialty: ["pulmon", "chest"], label: "Pulmonology" },
  { keywords: ["child", "baby", "bacha", "bachay", "bachi"], specialty: ["pediatric", "paediatric"], label: "Pediatrics" },
  { keywords: ["pregnan", "gyn", "women", "aurat", "hamal"], specialty: ["gyn", "obstet"], label: "Gynecology" },
  { keywords: ["mental", "depress", "anxiety", "stress", "neend", "sleep", "pareshani", "ghabrahat"], specialty: ["psych"], label: "Psychiatry" },
  { keywords: ["ear", "nose", "throat", "kaan", "naak", "gala", "galla"], specialty: ["ent", "otorhino"], label: "ENT" },
  { keywords: ["fever", "flu", "cold", "sore throat", "headache", "bukhar", "sardard", "sar dard", "zukam", "nazla", "kamzori", "general", "dard", "takleef", "bemari"], specialty: ["general", "internal", "family"], label: "General Medicine" },
]

export function matchDoctors(doctors: BookableDoctor[], text: string): { doctors: BookableDoctor[]; label: string | null } {
  const q = text.toLowerCase()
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

const CHOICE_WORDS: Record<string, number> = {
  pehla: 0, pehle: 0, first: 0, dusra: 1, doosra: 1, second: 1,
  teesra: 2, tisra: 2, third: 2, chotha: 3, fourth: 3, panchwa: 4, fifth: 4,
}

export function parseChoice(text: string, count: number): number | null {
  const q = text.toLowerCase()
  const m = q.match(/(?:^|\b)(\d{1,2})\s*(?:wala|wali|number|no\.?)?\b/)
  if (m) {
    const n = parseInt(m[1], 10)
    if (n >= 1 && n <= count) return n - 1
  }
  for (const [word, idx] of Object.entries(CHOICE_WORDS)) {
    if (new RegExp(`\\b${word}\\b`).test(q) && idx < count) return idx
  }
  return null
}

/** "mera naam Abdul Wahid hai", "naam Ali", "I am Sara", "name is Ali" */
export function extractPatientName(text: string): string | null {
  const patterns = [
    /(?:mera\s+naam|meri\s+naam|patient\s+ka\s+naam|patient\s+name|naam|name)\s*(?:hai|is|:)?\s+([A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*){0,3})/i,
    /\b[Ii]\s+am\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/,
    /\bmain\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\s+(?:hun|hoon)\b/,
  ]
  const stop = new Set(["hai", "hain", "kal", "aaj", "appointment", "book", "doctor", "sugar", "the", "a", "an"])
  for (const p of patterns) {
    const m = text.match(p)
    if (!m) continue
    const words = m[1].trim().split(/\s+/).filter((w) => !stop.has(w.toLowerCase()))
    if (words.length > 0 && words.join(" ").length >= 2) return words.join(" ")
  }
  return null
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
  september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
}
const WEEKDAYS: Record<string, number> = {
  sunday: 0, itwaar: 0, itwar: 0, monday: 1, peer: 1, tuesday: 2, mangal: 2,
  wednesday: 3, budh: 3, thursday: 4, jumeraat: 4, jumarat: 4, friday: 5,
  juma: 5, jumma: 5, saturday: 6, hafta: 6,
}
const WORD_NUMBERS: Record<string, number> = {
  aik: 1, ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, chaar: 4,
  four: 4, paanch: 5, panch: 5, five: 5, chhe: 6, chay: 6, six: 6, saat: 7,
  seven: 7, aath: 8, eight: 8, nau: 9, nine: 9, das: 10, ten: 10,
  gyarah: 11, gyara: 11, eleven: 11, barah: 12, twelve: 12,
}

/**
 * Parse a booking date/time from English or Roman Urdu, any order:
 * "kal 4 baje", "4 baje kal", "26 Dec 4pm", "26 tareekh ko sham 5",
 * "parso subah 10", "jumma ko sade teen baje", "do din baad 4 baje",
 * "26/12 4:30", "friday shaam 5". Returns null when no date is
 * present; `needsTime` when a date was found but no time.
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
  const tareekh = q.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:tareekh|tarikh|date)\b/)
  const dinBaad = q.match(/\b(aik|ek|do|teen|char|chaar|paanch|panch|\d{1,2})\s+din\s+baad\b/)
  const bareDay = q.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+ko\b/)

  if (iso) {
    day = new Date(+iso[1], +iso[2] - 1, +iso[3])
  } else if (named) {
    day = new Date(now.getFullYear(), MONTHS[named[2]], +named[1])
    if (day.getTime() < startOfDay(now).getTime()) day.setFullYear(day.getFullYear() + 1)
  } else if (namedRev) {
    day = new Date(now.getFullYear(), MONTHS[namedRev[1]], +namedRev[2])
    if (day.getTime() < startOfDay(now).getTime()) day.setFullYear(day.getFullYear() + 1)
  } else if (tareekh || bareDay) {
    const d = +(tareekh || bareDay)![1]
    if (d >= 1 && d <= 31) {
      day = new Date(now.getFullYear(), now.getMonth(), d)
      if (day.getTime() < startOfDay(now).getTime()) day.setMonth(day.getMonth() + 1)
    }
  } else if (dmy) {
    const year = dmy[3] ? (dmy[3].length === 2 ? 2000 + +dmy[3] : +dmy[3]) : now.getFullYear()
    day = new Date(year, +dmy[2] - 1, +dmy[1])
    if (!dmy[3] && day.getTime() < startOfDay(now).getTime()) day.setFullYear(day.getFullYear() + 1)
  } else if (dinBaad) {
    const n = WORD_NUMBERS[dinBaad[1]] ?? parseInt(dinBaad[1], 10)
    if (n >= 0 && n <= 90) day = addDays(startOfDay(now), n)
  } else if (/\b(tarso)\b/.test(q)) {
    day = addDays(startOfDay(now), 3)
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
        // "agla friday / next friday" aaj hi friday ho to agle hafte;
        // sirf "friday" aaj ho to aaj hi (time guzra ho to panel puchega).
        if (diff === 0 && /\b(agla|agli|agle|next)\b/.test(q)) diff = 7
        day = addDays(startOfDay(now), diff)
        break
      }
    }
    if (!day && /\b(agla|agli|agle)\s+(hafta|hafte|week)\b|\bnext\s+week\b/.test(q)) {
      day = addDays(startOfDay(now), 7)
    }
  }
  if (!day || Number.isNaN(day.getTime())) return null

  const time = parseTime(stripDateParts(q))
  if (!time) return { when: day, needsTime: true }
  day.setHours(time.h, time.m, 0, 0)
  return { when: day, needsTime: false }
}

export function parseTimeOnly(text: string): { h: number; m: number } | null {
  return parseTime(` ${text.toLowerCase()} `, true)
}

/** Remove date expressions so their numbers are never read as a time
 *  ("26 Dec 4pm" pehle 26 ko time samajh kar ruk jata tha). */
function stripDateParts(q: string): string {
  return q
    .replace(/\d{4}-\d{2}-\d{2}/g, " ")
    .replace(/\b\d{1,2}[\/]\d{1,2}(?:[\/]\d{2,4})?\b/g, " ")
    .replace(/\b\d{1,2}(?:st|nd|rd|th)?\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\b/g, " ")
    .replace(/\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+\d{1,2}(?:st|nd|rd|th)?\b/g, " ")
    .replace(/\b\d{1,2}(?:st|nd|rd|th)?\s*(?:tareekh|tarikh|date)\b/g, " ")
    .replace(/\b\d{1,2}(?:st|nd|rd|th)?\s+ko\b/g, " ")
}

function parseTime(q: string, bareHourOk = false): { h: number; m: number } | null {
  const evening = /\b(shaam|sham|evening|raat|night|dopahar|afternoon)\b/.test(q)
  const morning = /\b(subah|morning)\b/.test(q)
  const adjust = (h: number, marker?: string): number => {
    if (marker === "pm" && h < 12) return h + 12
    if (marker === "am" && h === 12) return 0
    if (marker === "am" || marker === "pm") return h
    if (evening && h === 12 && /\b(raat|night)\b/.test(q)) return 0
    if (evening && h < 12) return h + 12
    if (morning) return h === 12 ? 0 : h
    // Bina qualifier ke 1-7 baje appointment aam tor par dopahar/shaam
    // hota hai ("4 baje", "1:35"); 8-12 waisa hi rehta hai.
    if (h >= 1 && h <= 7) return h + 12
    return h
  }

  // Roman Urdu fractions: sade/adha = half past, sava = quarter past,
  // paune = quarter to. "sade teen baje" 3:30, "paune paanch" 4:45.
  const frac = q.match(/\b(sade|adha|sava|paune)\s+(\d{1,2}|aik|ek|do|teen|char|chaar|paanch|panch|chhe|saat|aath|nau|das|gyarah|barah)\b/)
  if (frac) {
    const base = WORD_NUMBERS[frac[2]] ?? parseInt(frac[2], 10)
    if (frac[1] === "paune") return { h: adjust(base - 1 === 0 ? 12 : base - 1), m: 45 }
    return { h: adjust(base), m: frac[1] === "sava" ? 15 : 30 }
  }

  // HH:MM / HH.MM with optional am/pm/baje
  const colon = q.match(/\b(\d{1,2})[:.](\d{2})\s*(am|pm|baje|bajay|bajey)?\b/)
  if (colon) {
    const h = +colon[1], min = +colon[2]
    if (h > 23 || min > 59) return null
    return { h: h > 12 ? h : adjust(h, colon[3]), m: min }
  }

  // Word-number hour: "char baje", "das baje subah"
  const wordHour = q.match(/\b(aik|ek|do|teen|char|chaar|paanch|panch|chhe|chay|saat|aath|nau|das|gyarah|gyara|barah)\s*(baje|bajay|bajey|am|pm)\b/)
  if (wordHour) return { h: adjust(WORD_NUMBERS[wordHour[1]], wordHour[2]), m: 0 }

  // Numeric hour with marker anywhere in the message, not just first
  // number: "26 ko sham 5", "subah 10", "shaam 5", "4pm", "4 baje".
  const marked = q.match(/\b(\d{1,2})\s*(am|pm|baje|bajay|bajey|o'?clock)\b/)
  if (marked) {
    const h = +marked[1]
    if (h > 23) return null
    return { h: h > 12 ? h : adjust(h, marked[2]), m: 0 }
  }
  const qualified = q.match(/\b(?:subah|morning|dopahar|afternoon|shaam|sham|evening|raat|night)\s+(?:ke\s+)?(\d{1,2})\b/)
    || q.match(/\b(\d{1,2})\s+(?:subah|morning|dopahar|afternoon|shaam|sham|evening|raat|night)\b/)
  if (qualified) {
    const h = +qualified[1]
    if (h >= 1 && h <= 12) return { h: adjust(h), m: 0 }
  }
  // Bare hour: sirf jab poora message time jaisa ho ("4", "10",
  // "kal 4" date strip ke baad) — date ke number se takrao nahi.
  if (bareHourOk || /\b(kal|aaj|parso|tarso|tomorrow|today|ko|din|hafta|juma|jumma|peer|mangal|budh|itwaar)\b/.test(q)) {
    const bare = q.match(/\b(\d{1,2})\b/)
    if (bare) {
      const h = +bare[1]
      if (h >= 1 && h <= 12) return { h: adjust(h), m: 0 }
    }
  }
  return null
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
