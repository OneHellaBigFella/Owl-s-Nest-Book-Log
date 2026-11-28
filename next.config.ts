import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A static site: `npm run build` writes ./out, which Cloudflare serves (see wrangler.jsonc). No server code.
  output: "export",
  // Covers come from Open Library (or any URL pasted into a custom book).
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
