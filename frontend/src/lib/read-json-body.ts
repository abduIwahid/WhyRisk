/**
 * Bounded JSON body reader for API routes (audit 03, fix #6).
 *
 * Field caps applied after `request.json()` do not stop a caller
 * from making the server parse an arbitrarily large body first.
 * This reads the raw text, rejects anything over `maxBytes` with
 * 413 before parsing, and reports malformed JSON as 400 so routes
 * keep their existing error shapes.
 */
export type ReadJsonResult =
  | { ok: true; value: unknown }
  | { ok: false; status: 400 | 413 }

export async function readJsonBody(
  request: Request,
  maxBytes: number,
): Promise<ReadJsonResult> {
  const declared = Number(request.headers.get("content-length") || 0)
  if (declared > maxBytes) return { ok: false, status: 413 }

  let text: string
  try {
    text = await request.text()
  } catch {
    return { ok: false, status: 400 }
  }
  if (new TextEncoder().encode(text).length > maxBytes) {
    return { ok: false, status: 413 }
  }
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false, status: 400 }
  }
}
