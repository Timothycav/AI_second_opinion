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
    ];
  },
};

export default nextConfig;
