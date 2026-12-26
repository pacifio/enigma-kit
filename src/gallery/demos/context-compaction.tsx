import { useEffect, useState } from "react";
import { ContextCompaction, type ContextEntry } from "@/components/ui/context-compaction";
import type { ContextPart } from "@/kernel";
import { Row } from "../kit";

const base: ContextEntry[] = [
  { id: "s", kind: "system", label: "System prompt", tokens: 4_200 },
  { id: "t", kind: "tools", label: "14 tools", tokens: 12_800 },
];
const early: ContextPart[] = [
  { id: "u1", kind: "chat", label: "Customers with a coupon pay a cent too much", tokens: 900 },
  { id: "r1", kind: "results", label: "search_code: applyCoupon", tokens: 11_400 },
  { id: "f1", kind: "files", label: "src/cart/total.ts", tokens: 19_400 },
  { id: "f2", kind: "files", label: "src/cart/cart.test.ts", tokens: 31_300 },
  { id: "c1", kind: "chat", label: "Compared the rounding steps", tokens: 14_800 },
  { id: "r2", kind: "results", label: "run_tests: 47 passed, 1 failed", tokens: 38_900 },
];
const late: ContextEntry[] = [
  { id: "c2", kind: "chat", label: "Round once, at the end", tokens: 9_600 },
  { id: "r3", kind: "results", label: "run_tests: 48 passed", tokens: 24_100 },
];
const summary: ContextEntry = {
  id: "sum", kind: "summary", label: "The search for the cent", tokens: 5_100, replaces: early,
  kept: "The coupon is rounded per item in `applyCoupon`, and `cartTotal` rounds the sum again. With three items that adds up to a cent.\n\n- The failing test is `cart.test.ts:88`\n- Prices stay in cents, no new dependency",
};
const compacted = [...base, summary, ...late];
const long: ContextEntry[] = [...base, ...Array.from({ length: 240 }, (_, i): ContextEntry => ({ id: `m${i}`, kind: (["chat", "results", "files"] as const)[(i * 7) % 3], label: i === 239 ? "docs/how-we-round-prices-and-why-it-is-harder-than-it-looks.md" : `Step ${i + 1}`, tokens: 260 + ((i * 97) % 900) }))];

/** Fills up step by step, compacts, and goes on */
const story = (t: number): { entries: ContextEntry[]; compacting?: string[] } =>
  t < 6 ? { entries: [...base, ...early.slice(0, t + 1)] } : t < 8 ? { entries: [...base, ...early, ...late], compacting: early.map((e) => e.id) } : { entries: compacted };

export default function Demo({ still }: { still?: boolean }) {
  const [t, setT] = useState(still ? 6 : 0);
  const [mine, setMine] = useState([...base, ...early]);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setT((n) => (n + 1) % 13), 1500);
    return () => clearInterval(id);
  }, [still]);
  const box = { width: 340, maxWidth: "100%" };
  return (
    <Row gap={16} style={{ alignItems: "flex-start", justifyContent: "center" }}>
      <div style={box}><ContextCompaction {...story(t)} limit={200_000} threshold={0.75} model="Large" rows={10} /></div>
      <div style={box}><ContextCompaction entries={compacted} limit={200_000} threshold={0.75} model="Large" defaultOpen={["sum"]} rows={16} /></div>
      <div style={box}>
        <ContextCompaction
          title="Compact by hand" entries={mine} limit={200_000} threshold={null}
          onCompact={async () => { await new Promise((r) => setTimeout(r, 1500)); if (mine.some((e) => e.id === "sum")) throw new Error("There is nothing left to summarize."); setMine([...base, summary]); }}
        />
      </div>
      <div style={box}><ContextCompaction title="A long run" entries={long} limit={200_000} onCompact={() => Promise.reject(new Error("The model is busy. Try again in a minute."))} /></div>
      <div style={box}><ContextCompaction title="Archivist" entries={[]} limit={200_000} /></div>
      <div style={box}><ContextCompaction title="Writer" entries={[]} limit={200_000} loading /></div>
    </Row>
  );
}
