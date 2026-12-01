import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Payment Request (Apple Pay / Google Pay) is allowed for our own origin and Stripe's frames.
          {
            key: "Permissions-Policy",
            value:
              'payment=(self "https://js.stripe.com"), camera=(), microphone=(), geolocation=()',
          },
        ],
      },
      {
        // Illustrations are stable, named WebP files. Cache hard; rename a file to bust it.
        source: "/img/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" },
        ],
      },
    ];
  },
};

export default nextConfig;
