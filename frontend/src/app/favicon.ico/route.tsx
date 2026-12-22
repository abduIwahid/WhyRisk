import { ImageResponse } from "next/og"

export const runtime = "edge"

// Default favicon (audit 22 Dec): browsers request /favicon.ico even
// when icon.svg is linked, and it used to 404. Serve the Pulse tile
// as a 32x32 PNG at that path; modern browsers accept the PNG body.
export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#05668D",
        }}
      >
        <svg width="27" height="27" viewBox="0 0 120 120">
          <path
            d="M16 62 H33 L41 45 L51 83 L63 27 L72 62 H82"
            fill="none"
            stroke="#F8FAEB"
            strokeWidth="8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="94" cy="62" r="5.5" fill="#F0F3BD" />
        </svg>
      </div>
    ),
    { width: 32, height: 32 }
  )
}
