import { FEATURE_NAMES } from "@/lib/prediction-features"

/**
 * Server-side validation for ML payloads (QA Round 3, api-security M2):
 * /api/predict and /api/explain used to forward the request body to the
 * ML service verbatim, so any staff session could send megabytes of
 * junk or out-of-domain values straight past the API. The payload must
 * be exactly the 21 model features, each a finite number inside its
 * BRFSS domain.
 */
const RANGES: Record<string, [number, number]> = {
  BMI: [10, 80],
  GenHlth: [1, 5],
  MentHlth: [0, 30],
  PhysHlth: [0, 30],
  Age: [1, 13],
  Education: [1, 6],
  Income: [1, 8],
  // every other feature is a 0/1 indicator
}

export function validateMLPayload(
  payload: unknown
): { ok: true; value: Record<string, number> } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "A feature object is required." }
  }
  const obj = payload as Record<string, unknown>
  for (const key of Object.keys(obj)) {
    if (!(FEATURE_NAMES as string[]).includes(key)) {
      return { ok: false, error: `Unknown feature: ${key}.` }
    }
  }
  const value: Record<string, number> = {}
  for (const name of FEATURE_NAMES) {
    const raw = obj[name]
    if (typeof raw !== "number" || !Number.isFinite(raw)) {
      return { ok: false, error: `Feature ${name} must be a number.` }
    }
    const [min, max] = RANGES[name] ?? [0, 1]
    if (raw < min || raw > max) {
      return { ok: false, error: `Feature ${name} is outside its valid range.` }
    }
    value[name] = raw
  }
  return { ok: true, value }
}

/** Disease models beyond diabetes (heart, kidney), same validation rules. */
export const DISEASE_FEATURE_RANGES: Record<string, Record<string, [number, number]>> = {
  heart: {
    BMI: [10, 80], Smoking: [0, 1], AlcoholDrinking: [0, 1], Stroke: [0, 1],
    PhysicalHealth: [0, 30], MentalHealth: [0, 30], DiffWalking: [0, 1], Sex: [0, 1],
    AgeCategory: [1, 13], Diabetic: [0, 2], PhysicalActivity: [0, 1], GenHealth: [1, 5],
    SleepTime: [1, 24], Asthma: [0, 1], KidneyDisease: [0, 1], SkinCancer: [0, 1],
  },
  kidney: {
    age: [1, 120], bp: [40, 200], sg: [1.0, 1.03], al: [0, 5], su: [0, 5],
    bgr: [20, 600], bu: [1, 400], sc: [0.2, 20], hemo: [3, 20],
    htn: [0, 1], dm: [0, 1], cad: [0, 1], appet: [0, 1], pe: [0, 1], ane: [0, 1],
  },
}

export type DiseaseKey = "diabetes" | "heart" | "kidney"

/**
 * Accepts either the legacy flat diabetes payload or
 * { disease, features }. Returns the disease and the validated
 * feature object to forward to the ML service.
 */
export function validateDiseasePayload(
  payload: unknown
): { ok: true; disease: DiseaseKey; value: Record<string, number> } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "A feature object is required." }
  }
  const obj = payload as Record<string, unknown>
  if (typeof obj.disease !== "string") {
    const legacy = validateMLPayload(payload)
    return legacy.ok ? { ok: true, disease: "diabetes", value: legacy.value } : legacy
  }
  const disease = obj.disease
  if (disease === "diabetes") {
    const v = validateMLPayload(obj.features)
    return v.ok ? { ok: true, disease, value: v.value } : v
  }
  const ranges = DISEASE_FEATURE_RANGES[disease]
  if (!ranges) return { ok: false, error: "Unknown disease model." }
  const features = obj.features
  if (!features || typeof features !== "object" || Array.isArray(features)) {
    return { ok: false, error: "A feature object is required." }
  }
  const fobj = features as Record<string, unknown>
  for (const key of Object.keys(fobj)) {
    if (!(key in ranges)) return { ok: false, error: `Unknown feature: ${key}.` }
  }
  const value: Record<string, number> = {}
  for (const [name, [min, max]] of Object.entries(ranges)) {
    const raw = fobj[name]
    if (typeof raw !== "number" || !Number.isFinite(raw)) {
      return { ok: false, error: `Feature ${name} must be a number.` }
    }
    if (raw < min || raw > max) {
      return { ok: false, error: `Feature ${name} is outside its valid range.` }
    }
    value[name] = raw
  }
  return { ok: true, disease: disease as DiseaseKey, value }
}
