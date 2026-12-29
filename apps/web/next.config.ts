import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@repo/ui"],
  rewrites: async () => [{ source: "/favicon.ico", destination: "/icon.svg" }],
  turbopack: {
    root: `${import.meta.dirname}/../..`,
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"] } },
  },
};

export default config;
