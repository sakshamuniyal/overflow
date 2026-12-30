import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Tailwind 4 through Turbopack, as the Next.js 16.5 docs set it up.
  // Workspace packages (@overflow/math) are transpiled by Turbopack on its own.
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"] },
    },
  },
  reactStrictMode: true,
  poweredByHeader: false,
  // The project's notes live in docs/; keep next dev from writing its own.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
