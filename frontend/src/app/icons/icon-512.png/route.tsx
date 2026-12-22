import { ImageResponse } from "next/og"

export const runtime = "edge"

// Manifest icon 512x512 (audit 22 Dec): the Pulse tile, same geometry
// as src/app/icon.svg and apple-icon.tsx, generated as PNG so PWA
// install prompts get a raster icon. Full-bleed background with the
// mark inside the maskable safe zone.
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
        <svg width="427" height="427" viewBox="0 0 120 120">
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
    { width: 512, height: 512 }
  )
}
