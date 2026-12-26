import { useEffect, useState } from "react";
import { AgentTrail, type TrailStep } from "@/components/ui/agent-trail";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const work: TrailStep[] = [
  { id: "read", title: "Read the bug report", status: "done", startedAt: 0, endedAt: 8_000 },
  { id: "find", title: "Find where the cent comes from", status: "done", startedAt: 8_000, endedAt: 32_000, steps: [{ id: "1", title: "Searched for applyCoupon", detail: "11 matches" }, { id: "2", title: "Compared the rounding steps", detail: "src/cart/total.ts" }] },
  {
    id: "fix", title: "Round once, at the end", status: "running", doing: "Testing", startedAt: 32_000,
    steps: [{ id: "1", title: "Wrote the change", detail: "+6 −9" }, { id: "2", title: "Added a test for coupons", detail: "+14 −0" }, { id: "3", title: "Running the cart suite", detail: "31 of 48", status: "running" }, { id: "4", title: "Check the receipts", status: "queued" }],
  },
  { id: "note", title: "Draft the release note", status: "queued" },
  { id: "merge", title: "Merge to main", status: "queued", gate: true, ask: "Merge #482 into main: 2 files, 48 tests pass" },
];
const asks: TrailStep[] = [
  { id: "a", title: "Pick everyone who paid twice", status: "done", startedAt: 0, endedAt: 41_000 },
  { id: "b", title: "Send 12 refunds", status: "waiting", gate: true, ask: "$1,084.20 goes back to 12 customers. It can't be taken back." },
  { id: "c", title: "Tell them by email, in the language they ordered in, with the amount and the day it arrives", status: "queued" },
];
const over: TrailStep[] = [
  { id: "a", title: "Update the price list", status: "done", gate: true, startedAt: 0, endedAt: 64_000 },
  { id: "b", title: "Publish it to the shop", status: "failed", startedAt: 64_000, endedAt: 66_400, error: "The shop is locked for the sale. Try again after Monday." },
  { id: "c", title: "Post it on the blog", status: "stopped", gate: true },
];

export default function Demo({ still }: { still?: boolean }) {
  const [now, setNow] = useState(66_000);
  const [steps, setSteps] = useState(asks);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setNow((n) => n + 1000), 1000);
    return () => clearInterval(id);
  }, [still]);
  const answer = (id: string, yes: boolean) => setSteps((all) => all.map((s) => (s.id === id ? { ...s, status: yes ? "done" : "stopped", startedAt: 0, endedAt: yes ? 3_200 : undefined } : s)));
  return (
    <Stack width={420}>
      <AgentTrail title="Fix the checkout total" agent={agents[2]} steps={work} now={now} />
      <AgentTrail
        title="Refund the double charges" agent={agents[0]} steps={steps}
        onApprove={async (s) => { await wait(900); answer(s.id, true); }} onDecline={(s) => answer(s.id, false)}
      />
      <AgentTrail title="New prices for spring" agent={agents[4]} steps={over} />
      <div><Label>Loading, and nothing yet</Label><Stack><AgentTrail title="Translate the help center" steps={[]} loading /><AgentTrail title="Clean up unused flags" steps={[]} /></Stack></div>
    </Stack>
  );
}
