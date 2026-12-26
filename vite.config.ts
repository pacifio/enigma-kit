import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { icons } from "./scripts/icons.mjs";
import { library } from "./scripts/library.mjs";

export default defineConfig({
  // Tailwind is only here for the Beautiful UI components; everything else in the kit is plain CSS
  plugins: [icons(), react(), tailwindcss(), library()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  base: "./",
  test: { setupFiles: ["src/test-setup.ts"], include: ["src/**/*.test.{ts,tsx}"] },
  build: { chunkSizeWarningLimit: 1200 },
});
