/**
 * Infinite heartbeat trace (Wadi, 16 Dec 2026): the ECG line runs
 * left to right across the FULL screen width, repeats forever in the
 * background, and stretches to the viewport at any zoom level.
 *
 * How it stays seamless + full-bleed at every width:
 * - The strip is 100vw wide (never capped by a max-width container),
 *   so zooming out simply makes the trace stretch wider.
 * - The track is 200% wide and holds two identical segments, each
 *   exactly 100vw. Animating the track from -50% to 0 moves the
 *   pattern rightward; at the loop point the second segment sits
 *   exactly where the first started, so the repeat is invisible.
 * - Each segment is an SVG with preserveAspectRatio="none" at
 *   width/height 100%, so it stretches to fill its 100vw slot on
 *   phones, desktops and zoomed-out windows alike.
 * - Pure CSS transform animation (compositor only, no JS, no layout
 *   work). prefers-reduced-motion: static trace, still full width.
 * Decorative only.
 */

// One 1440-unit segment: four beats, starts and ends on the baseline
// (y=60) so segment joins are continuous.
const SEGMENT_D =
  "M0,60 L150,60 L185,22 L220,96 L255,60 L510,60 L550,12 L590,104 L630,60 L870,60 L905,30 L940,88 L975,60 L1230,60 L1265,18 L1300,98 L1335,60 L1440,60"

function Segment({ faint }: { faint?: boolean }) {
  return (
    <svg
      viewBox="0 0 1440 120"
      preserveAspectRatio="none"
      className="block h-full w-1/2 flex-none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={SEGMENT_D}
        fill="none"
        strokeWidth={faint ? 2 : 3}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        className={faint ? "stroke-primary/15" : "stroke-brand"}
      />
    </svg>
  )
}

export function EcgInfinite({
  className = "",
  heightClassName = "h-[clamp(64px,11vw,110px)]",
}: {
  className?: string
  heightClassName?: string
}) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none relative left-1/2 w-[100vw] max-w-none -translate-x-1/2 overflow-hidden ${heightClassName} ${className}`}
    >
      {/* Faint track: same infinite flow, under the bright trace. */}
      <div className="animate-ecg-flow absolute inset-0 flex w-[200%]">
        <Segment faint />
        <Segment faint />
      </div>
      <div className="animate-ecg-flow absolute inset-0 flex w-[200%]">
        <Segment />
        <Segment />
      </div>
    </div>
  )
}
