"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "../components/ui/button-clean";
import { CodeBlock } from "../components/ui/code-block-clean";
import { formatCount } from "./format";

/** JSON that came as a string is laid out as well. What can't be written as JSON is shown as it is */
export function payloadText(v: unknown): { text: string; json: boolean } {
  try {
    const from = typeof v === "string" && /^\s*[[{]/.test(v) ? JSON.parse(v) : v;
    if (typeof from !== "string") return { text: JSON.stringify(from, null, 2) ?? String(from), json: true };
  } catch { /* It only looks like JSON, or it points at itself */ }
  return { text: String(v), json: false };
}

/** Coloring a megabyte of JSON freezes the page, so a big one starts with its beginning */
const BIG = 12_000;
/** What was sent or came back: JSON in colors, anything else as text */
export function Payload({ name, value, wrap }: { name: string; value: unknown; /** Breaks long lines instead of scrolling sideways */ wrap?: boolean }) {
  const [whole, setWhole] = useState(false);
  // Holding an arrow key runs through many files: the window follows at once, the coloring when there is time
  const late = useDeferredValue(value);
  const { text, json } = useMemo(() => payloadText(late), [late]);
  const cut = !whole && text.length > BIG;
  return (
    <>
      <CodeBlock wrap={wrap} language={json ? "json" : "text"} filename={name} code={cut ? text.slice(0, BIG) : text} />
      {cut && <Button size="sm" variant="secondary" onClick={() => setWhole(true)}>Show all {formatCount(text.length)} characters</Button>}
    </>
  );
}
