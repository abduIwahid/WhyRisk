import { EcgInfinite } from "./EcgInfinite"

/**
 * Hero -> stats bridge, above MODEL FACTS. Wadi (16 Dec 2026 night)
 * asked for the horizontal heartbeat line back at this bridge only:
 * infinite left-to-right, full screen width, stretching on zoom out.
 * The hero background stays without it. Export name kept so the
 * welcome page import is unchanged.
 */
export function EcgScrollDraw() {
  return <EcgInfinite />
}
