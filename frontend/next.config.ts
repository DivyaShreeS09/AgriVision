import type { NextConfig } from "next";

const backend = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:5000";

const nextConfig: NextConfig = {
  agentRules: false,
  images: { formats: ["image/avif", "image/webp"], qualities: [65, 75] },
  devIndicators: false,
  skipTrailingSlashRedirect: true,
  distDir: process.env.AGRIVISION_NEXT_DIST || ".next",
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "microphone=(self), camera=(self), geolocation=(self)" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: backend + "/api/:path*",
      },
      {
        source: "/socket.io/",
        destination: backend + "/socket.io/",
      },
    ];
  },
};

export default nextConfig;
