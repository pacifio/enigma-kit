import { useEffect, useState } from "react";
import { AgentLanes } from "@/components/ui/agent-lanes";
import type { Handoff, RunStatus, Span } from "@/kernel";
import { Label, Stack } from "../kit";
import { agents as team } from "../sample-run";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MIN = 60_000;
const NINE = new Date(2026, 11, 11, 9).getTime();
const NOW = 94 * MIN + 20_000;
const agents = [...team, { id: "keeper", name: "Archive keeper of the northern warehouse", color: "var(--ds-agent-6)" }];
let n = 0;
const task = (agentId: string, name: string, from: number, to?: number, more: Partial<Span> = {}): Span => ({ id: `t${n++}`, agentId, kind: "agent", name, status: to === undefined ? "running" : "done", start: from * MIN, end: to === undefined ? undefined : to * MIN, ...more });
const start: Span[] = [
  task("lead", "Plan the fix", 62, 70), task("lead", "Merge #482 into main", 81.2, undefined, { kind: "human", status: "waiting", detail: "It rounds the coupon once, at the end. Six lines added, nine removed." }),
  task("scout", "Find where the cent comes from", 70.4, 78, { detail: "Every item is rounded, then the sum again. Both happen in total.ts." }), task("scout", "Check last month's orders", 86),
  task("coder", "Round once, at the end", 78.6, 81), task("coder", "Clean up the helpers", 88.2),
  task("tester", "Run the cart suite", 66, 72.4, { status: "failed", error: "cart.test.ts:88 expected 41.60, received 41.61" }), task("tester", "Run it again", 81.6, 85.6),
  task("writer", "Draft the release note", 73, 79), task("writer", "Send it to 3,812 people", 91, undefined, { kind: "human", status: "waiting", detail: "The email can't be taken back." }),
];
const handoffs: Handoff[] = [{ id: "h1", from: "lead", to: "scout", at: 70 * MIN }, { id: "h2", from: "scout", to: "coder", at: 78 * MIN }, { id: "h3", from: "coder", to: "tester", at: 81 * MIN }];
const STATUSES: RunStatus[] = ["done", "done", "failed", "done"];
const crowd = Array.from({ length: 16 }, (_, i) => ({ id: `w${i}`, name: `Worker ${i + 1}` }));
const busy: Span[] = crowd.flatMap((a, i) => Array.from({ length: 5 }, (_, k) => task(a.id, "Sort a batch", 62 + k * 7 + (i % 5), k === 4 && i % 3 ? undefined : Math.min(94, 66 + k * 7 + (i % 4)), k === 4 && i % 3 ? {} : { status: STATUSES[(i + k) % 4] })));

/** Plays at 20 times the speed, so that the lanes can be seen moving */
function Live({ still }: { still?: boolean }) {
  const [now, setNow] = useState(NOW);
  const [spans, setSpans] = useState(start);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setNow((t) => t + 5_000), 250);
    return () => clearInterval(id);
  }, [still]);
  const end = (status: RunStatus) => (t: Span) => wait(500).then(() => setSpans((all) => all.map((s) => (s.id === t.id ? { ...s, status, end: now } : s))));
  return <AgentLanes run={{ agents, spans, handoffs, startedAt: NINE }} now={now} onApprove={end("done")} onReject={end("stopped")} onOpen={() => {}} />;
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={760}>
      <Live still={still} />
      <Label>Too many agents</Label>
      <AgentLanes title="Night shift" run={{ agents: crowd, spans: busy, startedAt: NINE }} now={NOW} limit={6} />
      <Label>One agent, five minutes, an answer that doesn't arrive</Label>
      <AgentLanes
        title="Payments" span={5 * MIN} now={8 * MIN} run={{ agents: team.slice(2, 3), startedAt: NINE, spans: [task("coder", "Compare the invoices", 3.6, 5.2), task("coder", "Refund 12 customers", 5.4, undefined, { status: "waiting", detail: "$1,084.20 goes back. It can't be taken back." })] }}
        onApprove={() => wait(500).then(() => { throw new Error("The run was stopped in the meantime."); })}
      />
      <Label>Loading, and nothing yet</Label>
      <AgentLanes run={{ agents: [], spans: [], startedAt: NINE }} now={0} loading />
      <AgentLanes run={{ agents: [], spans: [], startedAt: NINE }} now={0} />
    </Stack>
  );
}
