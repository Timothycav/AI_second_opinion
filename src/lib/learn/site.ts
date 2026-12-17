/**
 * Canonical public origin for the marketing surface. Prefer the
 * production hostname so static builds emit stable absolute URLs; preview
 * deploys will still render but their sitemap/canonical tags point at prod,
 * which is the SEO behavior we want.
 */
export const SITE_URL = "https://www.myai2ndopinion.com";
