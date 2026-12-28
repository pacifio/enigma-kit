import type { NextConfig } from "next";

const config: NextConfig = {
  // Everything is known at build time: `out/` can lie on any static host, the registry included
  output: "export",
  devIndicators: false,
  // CLAUDE.md is where the instructions are
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Read the source of the kit while building. They bring native code, which can't be bundled
  serverExternalPackages: ["vite", "@tailwindcss/node", "@tailwindcss/oxide"],
  turbopack: {
    root: import.meta.dirname,
    rules: {
      // Source and specs as text, for the pages about them
      "*": { condition: { query: "?raw" }, type: "text" },
      // One icon at a time, see scripts/icons.mjs
      "*.tsx": {
        condition: { all: [{ not: "foreign" }, { not: { query: "?raw" } }, { content: /@hugeicons\/core-free-icons|iconoir-react/ }] },
        loaders: ["./scripts/icons-loader.mjs"],
        as: "*.tsx",
      },
    },
  },
};

export default config;
