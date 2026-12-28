// @vitest-environment node
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createLibrary } from "../../scripts/library.mjs";

const library = createLibrary();
const every = library.names();
const get = (name: string) => library.entry(name)!;

describe("the registry", () => {
  it("has every name once, and only asks for items that exist", () => {
    const names = new Set(every);
    expect(names.size).toBe(every.length);
    for (const name of names) {
      for (const dep of get(name).registryDependencies ?? []) {
        expect(names.has(dep.replace("@enigma-kit/", "")), `${name} needs ${dep}`).toBe(true);
      }
    }
  });

  it("brings along every file that an item imports", () => {
    // What installing the item puts into a project
    const files = (name: string, seen = new Set<string>(), out = new Set<string>()) => {
      if (seen.has(name)) return out;
      seen.add(name);
      const entry = get(name);
      for (const f of entry.files ?? []) out.add((f.target ?? f.path).replace(/^.*?(components|blocks|illustrations|motion|kernel|demos|lib)\//, "$1/"));
      for (const dep of entry.registryDependencies ?? []) files(dep.replace("@enigma-kit/", ""), seen, out);
      return out;
    };
    const missing: string[] = [];
    for (const name of every) {
      const all = [...files(name)].map((f) => f.replace(/(\/index)?\.\w+$/, ""));
      for (const f of get(name).files ?? []) {
        for (const [, path] of (f.content ?? "").matchAll(/from "@\/([^"]+)"/g)) {
          if (!all.includes(path) && !all.some((a) => a.endsWith(path))) missing.push(`${name}: ${path}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("carries the license with whatever contains somebody else's code", () => {
    expect(JSON.stringify(get("button").files)).toMatch(/licenses\//);
  });

  it("leaves out official Pro files that were installed with a license", () => {
    const file = "src/components/ui/agent-tree-clean.tsx";
    const had = existsSync(file);
    if (!had) writeFileSync(file, "export const Probe = 1;\n");
    try {
      const offered = createLibrary();
      expect(offered.names().flatMap((n) => offered.entry(n)!.files?.map((f) => f.path) ?? [])).not.toContain("components/ui/agent-tree-clean.tsx");
    } finally {
      if (!had) rmSync(file);
    }
  });

  it("never offers a Beautiful UI file or a secret", () => {
    const all = every.map((n) => JSON.stringify(get(n))).join("\n");
    expect(all).not.toMatch(/src\/beautiful\//);
    expect(all).not.toMatch(/AFFECTUI_TOKEN=|\/Users\//);
  });
});

describe("the documentation of a component", () => {
  it("shows an example that can be pasted, with its imports", () => {
    const { usage, props } = library.docs("agent-tree")!;
    expect(usage).toContain('from "@/components/ui/agent-tree"');
    expect(usage).toContain("export function Example()");
    expect(props!.rows.length).toBeGreaterThan(3);
  });
  it("puts what opens and what opens it into the same example", () => {
    const { usage } = library.docs("popover")!;
    expect(usage).toContain("<Popover");
    expect(usage).toContain("<Button");
  });
});
