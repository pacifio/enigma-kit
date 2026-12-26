import { useEffect, useState } from "react";
import { ReasoningSummary, type ReasonModel, type ReasonSource, type ReasonStep } from "@/components/ui/reasoning-summary";
import { Label, Stack, Text } from "../kit";

const plan: (ReasonStep & { doing: string; ms: number })[] = [
  { id: "a", kind: "search", title: "Searched the repository for applyCoupon", doing: "Searching the repository for applyCoupon", ms: 1_900, model: "small" },
  { id: "b", kind: "read", title: "Read 7 files", doing: "Reading 7 files", ms: 2_300, model: "small" },
  { id: "c", kind: "analyze", title: "Compared the rounding steps", doing: "Comparing the rounding steps", ms: 4_100, model: "large" },
  { id: "d", kind: "search", title: "Looked up how receipts have to round", doing: "Looking up how receipts have to round", ms: 1_200, model: "small" },
  { id: "e", kind: "code", title: "Moved the rounding to the end", doing: "Moving the rounding to the end", ms: 2_600, model: "large" },
  { id: "f", kind: "test", title: "Ran the cart tests", doing: "Running the cart tests", ms: 5_400, model: "small" },
];
const TOTAL = plan.reduce((t, s) => t + s.ms, 0);
const models: ReasonModel[] = [
  { id: "large", name: "Large", role: "Analyzing and coding", effort: "high", tokensIn: 18_200, tokensOut: 2_400, cost: 0.084, note: "Picked because the change touches prices." },
  { id: "small", name: "Small", role: "Searching and testing", effort: "low", tokensIn: 31_600, tokensOut: 900, cost: 0.006 },
];
const sources: ReasonSource[] = [
  { id: "1", label: "IEEE 754", href: "https://example.com/ieee", title: "Why 0.1 + 0.2 isn't 0.3" },
  { id: "2", label: "rounding.md", href: "https://example.com/rounding", title: "How the cart rounds, and since when" },
  { id: "3", label: "total.ts" },
  { id: "4", label: "Receipts", href: "https://example.com/receipts", title: "What has to be on a receipt, and to which digit it is rounded" },
];

/** What the backend has reported at `ms` */
function at(ms: number): ReasonStep[] {
  let start = 0;
  return plan.flatMap((s): ReasonStep[] => {
    const from = start;
    start += s.ms;
    if (from > ms) return [];
    return ms >= start ? [{ ...s }] : [{ ...s, ms: undefined, startedAt: from, status: "running" as const }];
  });
}
const many: ReasonStep[] = Array.from({ length: 180 }, (_, i) => ({ id: `${i}`, kind: ["search", "read", "analyze", "Negotiating with the supplier"][(i * 7) % 4], title: i === 3 ? "Compared every price of every supplier in every currency since the shop was opened" : `Checked supplier ${i + 1}`, ms: 700 + ((i * 131) % 900) }));

export default function Demo({ still }: { still?: boolean }) {
  const [ms, setMs] = useState(still ? 9_000 : 0);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setMs((n) => (n > TOTAL + 8_000 ? 0 : n + 250)), 250);
    return () => clearInterval(id);
  }, [still]);
  const over = ms >= TOTAL;
  return (
    <Stack width={420} gap={24}>
      <ReasoningSummary steps={at(ms)} status={over ? "done" : "running"} now={ms} estimate={17_000} models={models} defaultOpen />
      <div><Label>Over, folded, with the answer below</Label><ReasoningSummary steps={plan} status="done" models={models} sources={sources} /><div style={{ padding: "4px 12px" }}><Text>The cent comes from rounding twice: once per item, and again on the sum.</Text></div></div>
      <div><Label>Over, opened</Label><ReasoningSummary steps={plan} status="done" models={models} sources={sources} sourceCount={24} defaultOpen /></div>
      <div><Label>Under a second</Label><ReasoningSummary steps={[{ id: "a", kind: "read", title: "Read the cart", ms: 480 }]} status="done" /></div>
      <div><Label>Just started</Label><ReasoningSummary steps={[]} /></div>
      <div><Label>Failed</Label><ReasoningSummary steps={[plan[0], { ...plan[1], title: "Open the staging shop", ms: 30_000, status: "failed" }]} status="failed" error="The staging shop didn't answer. What was found so far is kept." defaultOpen /></div>
      <div><Label>180 steps, and a kind of its own</Label><ReasoningSummary steps={many} status="done" defaultOpen /></div>
    </Stack>
  );
}
