// @vitest-environment node
import type { ComponentType } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

// Next.js and others render every component once without a browser: no window, no document, no HTMLElement
const demos = import.meta.glob<{ default: ComponentType }>("./demos/*.tsx");

describe("on a server", () => {
  it.each(Object.keys(demos))("%s", async (file) => {
    const { default: Demo } = await demos[file]();
    expect(renderToString(<Demo />)).toContain("<");
  });
});
