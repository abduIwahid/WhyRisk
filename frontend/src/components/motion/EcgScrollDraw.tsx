import { EcgInfinite } from "@/components/motion/EcgInfinite"

/**
 * Hero -> stats bridge trace. Was a scroll-drawn line capped at
 * 1400px; Wadi (16 Dec 2026) asked for the heartbeat to run infinite
 * left to right across the full screen and stretch on zoom out, so
 * the bridge is now the full-bleed infinite loop (EcgInfinite).
 * Export name kept so the welcome page import is unchanged.
 */
export function EcgScrollDraw() {
  return <EcgInfinite />
}
