// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { docsOf, specOf } from "../app/content";
import { changelogPrompt, installPrompt, itemPrompt } from "./prompts";
import { hrefOf, items, SITE, textOf } from "./site";
import { changelogText, indexText, installText, itemText, modelText } from "./texts";

const all = items.map((e) => { const docs = docsOf(e); return { e, docs, text: itemText(e, docs, specOf(e)) }; });
const known = new Set(["/llms.txt", "/md/install.md", "/md/changelog.md", "/md/data-model.md", "/install", "/changelog", "/r/registry.json", "/r/{name}.json", "/md/component/<name>.md", "", ...items.flatMap((e) => [hrefOf(e.id), textOf(e.id)])]);
/** Addresses of this site that lead nowhere */
const dead = (text: string) => [...text.matchAll(new RegExp(`${SITE.replaceAll(".", "\\.")}([^\\s)\`"]*)`, "g"))].map((m) => m[1].replace(/[.,:;]+$/, "")).filter((p) => !known.has(p));

describe("the pages for agents", () => {
  it("list everything in llms.txt", () => {
    const text = indexText();
    for (const e of items) expect(text).toContain(`(${SITE}${textOf(e.id)})`);
    expect(dead(text)).toEqual([]);
  });
  it("say what each item is, how to get it and how to use it", () => {
    for (const { e, docs, text } of all) {
      expect(text.startsWith(`# ${e.name}\n\n> `), e.id).toBe(true);
      expect(text, e.id).toContain("npx shadcn@latest add");
      expect(text, e.id).toContain("## Example");
      for (const p of docs.props?.rows ?? []) expect(text, e.id).toContain(`| \`${p.name}\``);
      expect(text, e.id).not.toMatch(/\[object Object\]|\/Users\//);
    }
  });
  it("have no link that leads nowhere, and none that is relative", () => {
    for (const { e, text } of all) {
      expect(dead(text), e.id).toEqual([]);
      expect([...text.replace(/```[\s\S]*?```/g, "").matchAll(/\]\((?!https?:)([^)]+)\)/g)].map((m) => m[1]), e.id).toEqual([]);
    }
  });
  it("never send an agent to the paid originals", () => {
    for (const { e, text } of all) expect(text, e.id).not.toContain("@affectui/");
  });
  it("explain the types that the components share", () => {
    const text = modelText(readFileSync("docs/data-model.md", "utf8"), readFileSync("src/kernel/model.ts", "utf8"));
    for (const type of ["Run", "Agent", "Span", "Approval"]) expect(text).toContain(`export type ${type} = {`);
    expect(text).not.toContain("export const");
    expect(dead(installText() + changelogText())).toEqual([]);
  });
});

describe("the prompts", () => {
  it("name the page and the command of their item", () => {
    for (const { e, docs } of all) {
      const text = itemPrompt(e, docs.usage, SITE);
      expect(text, e.id).toContain(`${SITE}${textOf(e.id)}`);
      expect(text, e.id).toContain(e.kind === "beautiful" ? `beautifului.dev/r/${e.slug}.json` : `@enigma-kit/${e.slug}`);
      expect(dead(text), e.id).toEqual([]);
    }
  });
  it("only name addresses that exist, on whatever host they are copied from", () => {
    for (const p of [installPrompt, changelogPrompt]) {
      expect(dead(p(SITE))).toEqual([]);
      expect(p("http://localhost:3000")).not.toContain(SITE);
    }
  });
});
