import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Personalized pages read the Supabase session on every request.
  // Cache Components would force a Suspense boundary around all of that.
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
