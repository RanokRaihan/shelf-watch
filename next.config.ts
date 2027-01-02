import type { NextConfig } from "next";

import { PRODUCT_IMAGE_HOSTS } from "./lib/products/image-hosts";

const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self)" },
  // Not in dev: browsers would remember it for localhost and refuse the self-signed certificate.
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000" }]
    : []),
];

const nextConfig: NextConfig = {
  /* config options here */
  // Lets phones on the LAN (http://192.168.x.x:3000) load the dev client.
  // Without it the page never hydrates and forms fall back to a native GET.
  allowedDevOrigins: ["192.168.*.*"],
  poweredByHeader: false,
  headers: () => [{ source: "/:path*", headers: securityHeaders }],
  images: {
    remotePatterns: PRODUCT_IMAGE_HOSTS.map((hostname) => ({ protocol: "https", hostname })),
  },
  experimental: {
    agentUpgrade: "security",
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
