import type { NextConfig } from "next";

// Env: web/.env.local is a link to the shared job-bot/.env (website + Python worker).
// Every page here is per-user and dynamic, so Cache Components is left off.
const nextConfig: NextConfig = {
  // resume uploads (max 4 MB, checked in the action) go through server actions
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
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
