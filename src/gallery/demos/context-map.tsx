import { useEffect, useState } from "react";
import { ContextMap, type ContextMapProps } from "@/components/ui/context-map";
import type { ContextPart } from "@/kernel";
import { Stack } from "../kit";

type Entry = ContextMapProps["entries"][number];
const base: Entry[] = [
  { id: "s", kind: "system", label: "System prompt", tokens: 4_200 },
  { id: "t", kind: "tools", label: "14 tools", tokens: 12_800 },
  { id: "m", kind: "memory", label: "Prefers small pull requests", tokens: 310, detail: "Learned on December 3" },
];
const early: ContextPart[] = [
  { id: "u1", kind: "chat", label: "Customers with a coupon pay a cent too much", tokens: 900 },
  { id: "r1", kind: "results", label: "search_code: applyCoupon", tokens: 11_400 },
  { id: "f1", kind: "files", label: "src/cart/total.ts", tokens: 19_400 },
  { id: "f2", kind: "files", label: "src/cart/cart.test.ts", tokens: 31_300 },
  { id: "c1", kind: "chat", label: "Compared the rounding steps", tokens: 14_800 },
  { id: "r2", kind: "results", label: "run_tests: 47 passed, 1 failed", tokens: 38_900 },
];
const late: Entry[] = [
  { id: "c2", kind: "chat", label: "Round once, at the end", tokens: 9_600 },
  { id: "f3", kind: "files", label: "docs/how-we-round-prices-and-why-it-is-harder-than-it-looks.md", tokens: 6_100, detail: "Read once, 4 minutes ago" },
  { id: "r3", kind: "results", label: "run_tests: 48 passed", tokens: 24_100 },
];
const summary: Entry = { id: "sum", kind: "summary", label: "The search for the cent", tokens: 5_100, replaces: early, kept: "The coupon is rounded per item in `applyCoupon`, and `cartTotal` rounds the sum again." };
const compacted = [...base, summary, ...late];
const long: Entry[] = [...base, ...Array.from({ length: 240 }, (_, i): Entry => ({ id: `m${i}`, kind: (["chat", "results", "files"] as const)[(i * 7) % 3], label: `Step ${i + 1}`, tokens: 60 + (((i * 97) % 90) ** 2) / 4 }))];
/** Grows, is summarized, and grows again */
const story = (t: number): { entries: Entry[]; compacting?: string[] } =>
  t < 7 ? { entries: [...base, ...early.slice(0, t).map((e, i) => (i === t - 1 ? { ...e, tokens: e.tokens * 0.6 } : e))] } : t < 9 ? { entries: [...base, ...early, ...late], compacting: early.map((e) => e.id) } : { entries: compacted };
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [t, setT] = useState(still ? 8 : 0);
  const [failed, setFailed] = useState(true);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setT((n) => (n + 1) % 14), 1600);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack width={720}>
      <ContextMap title="Coder's context" entries={compacted} limit={200_000} model="Large" />
      <ContextMap title="A run as it goes" {...story(t)} limit={200_000} model="Large" height={220} rows={4} />
      <ContextMap title="A long run, over its limit" entries={long} limit={120_000} rows={4} />
      <ContextMap title="One part, and one of unknown size" entries={[{ id: "a", kind: "system", label: "System prompt", tokens: 196_400 }, { id: "b", kind: "files", label: "Ein Lebenslauf mit einem ausgesprochen langen Dateinamen.pdf", tokens: NaN }]} limit={200_000} height={120} />
      <div style={half}>
        <ContextMap title="Archivist" entries={[]} limit={200_000} height={140} />
        <ContextMap title="Writer" entries={[]} limit={200_000} height={140} loading />
        <ContextMap title="Scout" entries={failed ? [] : compacted} limit={200_000} height={140} error={failed ? "The context couldn't be read." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
