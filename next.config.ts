import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Own server (Docker): a self-contained build. Vercel builds without it.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Files uploaded after the build are not served from public/ by `next start`;
  // the route reads them from disk instead (only when no built file matches).
  async rewrites() {
    return { beforeFiles: [], afterFiles: [], fallback: [{ source: "/uploads/:path*", destination: "/api/uploads/:path*" }] };
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "www.hellopurbachal.com",
        pathname: "/**",
      },
    ],
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
