import type { NextConfig } from "next";

const backend = process.env.BACKEND_INTERNAL_URL ||
  "http://127.0.0.1:5000";

const nextConfig: NextConfig = {
  agentRules: false,
  devIndicators: false,
  skipTrailingSlashRedirect: true,
  distDir: process.env.AGRISPHERE_NEXT_DIST || ".next",
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: backend + "/api/:path*"
      },
      {
        source: "/socket.io/",
        destination: backend + "/socket.io/"
      }
    ];
  }
};

export default nextConfig;
