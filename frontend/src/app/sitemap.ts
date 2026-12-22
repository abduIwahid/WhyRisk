import type { MetadataRoute } from "next"

// The sitemap lists only the genuinely public routes. The canonical base
// URL comes from NEXT_PUBLIC_SITE_URL (the same variable auth redirects
// use); the localhost fallback only applies to local builds.
const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://whyrisk.vercel.app").replace(/\/$/, "")

export default function sitemap(): MetadataRoute.Sitemap {
  // Build-time date (audit 22 Dec): this metadata route is static, so
  // `new Date()` is stamped once per deploy, not per crawl — lastmod
  // tracks the latest release instead of sticking at a hand-edited
  // date. The bare "/" is NOT listed: it 308-redirects to /welcome
  // (next.config redirects), and sitemaps list canonical 200s only.
  const lastModified = new Date()
  return [
    { url: `${base}/welcome`, lastModified, changeFrequency: "monthly", priority: 1 },
    { url: `${base}/model-card`, lastModified, changeFrequency: "monthly", priority: 0.9 },
    { url: `${base}/contact-us`, lastModified, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/privacy`, lastModified, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/terms`, lastModified, changeFrequency: "monthly", priority: 0.5 },
  ]
}
