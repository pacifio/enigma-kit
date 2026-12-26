import { useState } from "react";
import { ContextWindow } from "@/components/ui/context-window";
import type { ContextPart } from "@/kernel";
import { Row } from "../kit";

const parts: ContextPart[] = [
  { id: "s", kind: "system", label: "System prompt", tokens: 4_200 },
  { id: "t", kind: "tools", label: "14 tools", tokens: 12_800 },
  { id: "m", kind: "memory", label: "Prefers small pull requests", tokens: 310 },
  { id: "f1", kind: "files", label: "src/cart/total.ts", tokens: 9_400 },
  { id: "f2", kind: "files", label: "src/cart/cart.test.ts", tokens: 21_300 },
  { id: "f3", kind: "files", label: "docs/how-we-round-prices-and-why-it-is-harder-than-it-looks.md", tokens: 6_100 },
  { id: "r", kind: "results", label: "run_tests", tokens: 18_900 },
  { id: "c", kind: "chat", label: "Conversation", tokens: 84_600 },
];

export default function Demo() {
  const [now, setNow] = useState(parts);
  return (
    <Row gap={16} style={{ alignItems: "flex-start", justifyContent: "center" }}>
      <div style={{ width: 340, maxWidth: "100%" }}>
        <ContextWindow
          context={{ limit: 200_000, parts: now }} model="Large" defaultOpen={["files"]} onRemove={(p) => setNow((l) => l.filter((x) => x.id !== p.id))}
          onCompact={async () => { await new Promise((r) => setTimeout(r, 1800)); setNow((l) => l.map((p) => (p.id === "c" ? { ...p, tokens: 6_200 } : p))); }}
        />
      </div>
      <div style={{ width: 340, maxWidth: "100%" }}><ContextWindow context={{ limit: 200_000, parts: parts.map((p) => (p.id === "c" ? { ...p, tokens: 119_000 } : p)) }} model="Large" onCompact={() => Promise.reject(new Error("The model is busy. Try again in a minute."))} /></div>
    </Row>
  );
}
