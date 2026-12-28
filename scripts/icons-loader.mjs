import { splitIcons } from "./icons.mjs";

/** scripts/icons.mjs for Next.js, see next.config.ts */
export default function iconsLoader(code) {
  return splitIcons(code, this.resourcePath);
}
