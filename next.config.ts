import type { NextConfig } from "next";

const CANONICAL_HOST = "aiso.education";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: true,
  async redirects() {
    return [
      // www → apex
      {
        source: "/:path*",
        has: [{ type: "host", value: `www.${CANONICAL_HOST}` }],
        destination: `https://${CANONICAL_HOST}/:path*`,
        permanent: true,
      },
      // NOTE: vercel.app → aiso.education redirect is intentionally disabled
      // until AIS-30 lands the domain purchase + DNS. Re-add once
      // `aiso.education` resolves, otherwise the stable Vercel alias 308s
      // into NXDOMAIN and the public site becomes unreachable.
    ];
  },
};

export default nextConfig;
