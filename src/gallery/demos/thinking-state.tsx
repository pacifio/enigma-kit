import { useEffect, useState } from "react";
import { ThinkingState, type ThinkingStep } from "@/components/ui/thinking-state";
import { Label, Stack, Text } from "../kit";

const read = [
  { id: "1", label: "IEEE 754", href: "https://example.com/ieee", title: "Why 0.1 + 0.2 isn't 0.3" },
  { id: "2", label: "total.ts" },
  { id: "3", label: "rounding.md", href: "https://example.com/rounding", title: "How the cart rounds, and since when" },
  { id: "4", label: "coupon.ts" },
  { id: "5", label: "cart.test.ts" },
  { id: "6", label: "round.ts" },
  { id: "7", label: "receipt.ts" },
];
const plan: (ThinkingStep & { from: number; to: number })[] = [
  { id: "a", from: 1_500, to: 4_000, title: "Searched the repository for applyCoupon", doing: "Searching the repository for applyCoupon", detail: "11 matches" },
  { id: "b", from: 4_000, to: 8_000, title: "Read 7 files and pages", doing: "Reading 7 files and pages", sources: read },
  { id: "c", from: 8_000, to: 12_000, title: "Compared the rounding steps", doing: "Comparing the rounding steps", text: "The coupon is rounded per item, and the cart rounds the sum once more. With three items that can add up to a cent." },
];
const END = 12_000;
/** What the backend has reported at `ms`: a step is in the list once it has begun */
const at = (ms: number): ThinkingStep[] => plan.filter((s) => s.from <= ms).map(({ from: _, to, ...s }) => ({ ...s, status: to <= ms ? "done" : "running" }));

export default function Demo({ still }: { still?: boolean }) {
  const [ms, setMs] = useState(still ? 9_000 : 0);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setMs((n) => (n > 20_000 ? 0 : n + 250)), 250);
    return () => clearInterval(id);
  }, [still]);
  const [failedOpen, setFailedOpen] = useState(true);
  const over = ms >= END;
  return (
    <Stack width={460} gap={28}>
      <div style={{ minHeight: 250 }}>
        <ThinkingState key={Math.min(ms, 1)} steps={at(ms)} status={over ? "done" : "running"} startedAt={0} endedAt={over ? END : undefined} now={ms} />
        {over && <div data-answer style={{ padding: "4px 12px" }}><Text>The cent comes from rounding twice: once per item, and again on the sum.</Text></div>}
      </div>
      <div><Label>Just started</Label><ThinkingState steps={[]} startedAt={0} now={2_000} /></div>
      <div><Label>Over, folded, with the answer below</Label><ThinkingState steps={at(END)} status="done" startedAt={0} endedAt={END} /><div style={{ padding: "4px 12px" }}><Text>The cent comes from rounding twice: once per item, and again on the sum.</Text></div></div>
      <div><Label>Failed, opened</Label><ThinkingState steps={[...at(5_000).slice(0, 1), { id: "x", title: "Open the staging shop", status: "failed", detail: "Timed out" }]} status="failed" error="The staging shop didn't answer. What was found so far is kept." startedAt={0} endedAt={34_000} open={failedOpen} onOpenChange={setFailedOpen} /></div>
    </Stack>
  );
}
