import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A listing as Markdown for AI assistants: /properties/<slug>.md (app/md/properties/[slug]/route.ts, lib/llms.ts).
  async rewrites() {
    return [{ source: "/properties/:slug.md", destination: "/md/properties/:slug" }];
  },
  async headers() {
    return [
      {
        // The staff app's service worker: always revalidated so a deploy reaches phones on the next
        // open, and locked to this origin's scripts.
        source: "/admin-sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
          { key: "Service-Worker-Allowed", value: "/admin/" },
        ],
      },
      {
        source: "/admin.webmanifest",
        headers: [
          { key: "Content-Type", value: "application/manifest+json" },
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
    ];
  },
  // Share cards read these at runtime, so they must ship with the function.
  outputFileTracingIncludes: {
    "/og/[kind]/[slug]": ["./assets/fonts/*.woff", "./public/logo-light.svg"],
  },
  images: {
    // Kept unoptimized so editors can paste arbitrary external image URLs (externalUrl fields)
    // without every host needing to be allow-listed.
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.sanity.io",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
};

export default nextConfig;
