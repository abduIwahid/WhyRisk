import { NextResponse } from "next/server"

/**
 * Unknown /api/* paths answer JSON 404, not the HTML not-found page
 * (audit 03, fix #9): API consumers and Postman demos expect the
 * same { error } envelope every real route returns. Specific route
 * files win over this catch-all, so no real endpoint is shadowed.
 */
function notFound() {
  return NextResponse.json({ error: "That API route does not exist." }, { status: 404 })
}

export const GET = notFound
export const POST = notFound
export const PUT = notFound
export const PATCH = notFound
export const DELETE = notFound
