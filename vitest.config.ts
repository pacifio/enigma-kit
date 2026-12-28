import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { icons } from "./scripts/icons.mjs";

export default defineConfig({
  plugins: [icons()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { setupFiles: ["src/test-setup.ts"], include: ["src/**/*.test.{ts,tsx}"] },
});
