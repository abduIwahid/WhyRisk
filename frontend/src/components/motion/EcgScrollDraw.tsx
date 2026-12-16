/**
 * Hero -> stats bridge. Wadi (16 Dec 2026) removed both heartbeat
 * lines and kept only this second line as a straight static hairline
 * divider, full width. Export name kept so the welcome page import
 * is unchanged.
 */
export function EcgScrollDraw() {
  return <div aria-hidden="true" className="h-px w-full bg-border" />
}
