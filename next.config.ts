import type { NextConfig } from "next";

const CANONICAL_HOST = "www.myai2ndopinion.com";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: true,
  // Keep pdfkit/fontkit outside the webpack bundle on the server so they can
  // resolve their packaged font AFM files at runtime (pdfkit reads
  // `js/data/<Font>.afm` relative to its install dir) and so fontkit's
  // optional `iconv-lite` dep is treated as a plain require, not a module
  // Next must resolve. Without this, the PDF route fails with ENOENT on
  // Helvetica.afm during build-time prerender.
  serverExternalPackages: ["pdfkit", "fontkit"],
  async redirects() {
    return [
      // Stable Vercel alias → canonical production host.
      // Apex → www is handled by Vercel's domain config (apex 308 → www).
      {
        source: "/:path*",
        has: [{ type: "host", value: "ai-second-opinion.vercel.app" }],
        destination: `https://${CANONICAL_HOST}/:path*`,
        permanent: true,
      },
      // AIS-56: waitlist is retired for the pilot — faculty can self-serve
      // sign in directly. Old links (press, outreach cadence, UTM campaigns)
      // keep working via 301.
      { source: "/waitlist", destination: "/login", permanent: true },
      { source: "/waitlist/thanks", destination: "/login", permanent: true },
      { source: "/waitlist/:path*", destination: "/login", permanent: true },
    ];
  },
};

export default nextConfig;
