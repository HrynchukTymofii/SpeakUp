import type { NextConfig } from "next";

// Env: Next loads apps/admin/.env.local (see .env.example); on Vercel, the project settings.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  // Workspace packages ship TypeScript source (and CSS modules); Next compiles them with the app.
  transpilePackages: ["@speakup/funnel-renderer", "@speakup/shared"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          // Admin pages are never framed (clickjacking) and never indexed.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
