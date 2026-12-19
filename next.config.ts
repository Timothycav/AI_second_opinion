import type { NextConfig } from "next";

const CANONICAL_HOST = "www.myai2ndopinion.com";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: true,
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
