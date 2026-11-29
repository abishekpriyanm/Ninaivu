import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Per-worker build dir so several `next dev` servers can share one checkout.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  // The dev-mode "N" bubble sat on top of form fields and the phone tab bar.
  devIndicators: false,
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
