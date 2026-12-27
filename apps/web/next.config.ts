import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@repo/ui"],
  turbopack: {
    root: `${import.meta.dirname}/../..`,
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"] } },
  },
};

export default config;
