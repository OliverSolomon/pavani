import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
