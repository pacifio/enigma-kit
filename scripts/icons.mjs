import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/*
 * For Next.js (scripts/icons-loader.mjs) and Vitest: `import { Clock01Icon } from "@hugeicons/core-free-icons"` loads that one icon and not the package.
 * The package's entry is a single file with all of its 5,000 icons. A build throws the rest away, but puts every icon
 * that is used anywhere into the first download; the dev server sends all of them, 7 MB, to the browser. Each icon also
 * lies in a file of its own, so here the import points there.
 */

const MODULES = join(dirname(fileURLToPath(import.meta.url)), "..", "node_modules");
/** Where a package keeps its list of icons, and how to read it: exported name → file */
const PACKAGES = {
  "@hugeicons/core-free-icons": {
    index: "dist/esm/index.barrel.js",
    read: (code) => [...code.matchAll(/export\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)].flatMap(([, names, file]) => names.split(",").map((n) => [n.trim().split(/\s+as\s+/).pop(), file])),
  },
  "iconoir-react": {
    index: "dist/esm/index.mjs",
    read: (code) => {
      const files = new Map([...code.matchAll(/import\{default as (\w+)\}from"([^"]+)"/g)].map(([, local, file]) => [local, file]));
      const names = /export\{([^}]*)\};?/.exec(code)?.[1].split(",") ?? [];
      return names.map((n) => n.trim().split(/\s+as\s+/)).filter(([local]) => files.has(local)).map(([local, name]) => [name ?? local, files.get(local)]);
    },
  },
};
const known = new Map();
function filesOf(pkg) {
  if (!known.has(pkg)) {
    const index = join(MODULES, pkg, PACKAGES[pkg].index);
    known.set(pkg, new Map(PACKAGES[pkg].read(readFileSync(index, "utf8")).filter(([name]) => name).map(([name, file]) => [name, join(dirname(index), file)])));
  }
  return known.get(pkg);
}

/** The same source with one import per icon, written from where `from` lies. An icon that isn't found keeps the import as it was written */
export function splitIcons(code, from) {
  const path = (file) => relative(dirname(from), file).split("\\").join("/");
  return code.replace(/import\s*\{([^}]*)\}\s*from\s*["'](@hugeicons\/core-free-icons|iconoir-react)["'];?/g, (whole, list, pkg) => {
    const out = [];
    const rest = [];
    for (const one of list.split(",").map((n) => n.trim()).filter(Boolean)) {
      const [name, local = name] = one.split(/\s+as\s+/);
      const file = filesOf(pkg).get(name);
      if (file) out.push(`import ${local} from ${JSON.stringify(path(file))};`);
      else rest.push(one);
    }
    if (rest.length) out.push(`import { ${rest.join(", ")} } from "${pkg}";`);
    // As many lines as before, so an error still points at the right one
    return out.join(" ") + "\n".repeat(whole.split("\n").length - 1);
  });
}

/** As a plugin, for the tests */
export const icons = () => ({
  name: "enigma-kit:icons",
  enforce: "pre",
  transform(code, id) {
    if (!/\.[jt]sx?($|\?)/.test(id) || id.includes("node_modules") || id.includes("?raw") || !/hugeicons\/core-free-icons|iconoir-react/.test(code)) return null;
    return { code: splitIcons(code, id.split("?")[0]), map: null };
  },
});
