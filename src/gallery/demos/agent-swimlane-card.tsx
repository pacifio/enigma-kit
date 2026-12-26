import { useEffect, useState } from "react";
import { AgentSwimlaneCard } from "@/components/ui/agent-swimlane-card";
import type { Span } from "@/kernel";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const SEC = 1000;
type Plan = [id: string, agentId: string, name: string, from: number, to: number, after?: string[]];
const plan: Plan[] = [
  ["plan", "lead", "Plan the fix", 0, 7], ["find", "scout", "Find the cent", 8.5, 20, ["plan"]], ["fix", "coder", "Round once", 21.5, 36, ["find"]],
  ["note", "writer", "Draft the note", 22, 31, ["find"]], ["test", "tester", "Run the suite", 37.5, 50, ["fix"]], ["merge", "lead", "Merge the fix", 52, 58, ["test", "note"]],
];
const END = 58;
const at = (now: number): Span[] => plan.map(([id, agentId, name, from, to, dependsOn]) => ({
  id, agentId, name, kind: "agent", dependsOn, start: from * SEC, end: now >= to || now < from ? to * SEC : undefined, status: now >= to ? "done" : now >= from ? "running" : "queued",
}));
const team = agents;
const menu = [{ label: "Pause the run" }, { label: "Copy the link" }, { label: "Stop the run", danger: true, divider: true }];

/** Plays in real time, so that the lanes can be seen sliding under now */
function Live({ still, open }: { still?: boolean; open?: boolean }) {
  const [now, setNow] = useState(34);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setNow((t) => (t > END + 6 ? 0 : t + 0.1)), 100);
    return () => clearInterval(id);
  }, [still]);
  return <AgentSwimlaneCard run={{ title: "Fix the checkout total", status: now >= END ? "done" : "running", startedAt: 0, agents: team, spans: at(now) }} now={Math.min(now, END) * SEC} defaultOpen={open} menu={menu} onOpenStep={() => {}} />;
}

const step = (id: string, agentId: string, name: string, from: number, to: number | undefined, more: Partial<Span> = {}): Span => ({ id, agentId, name, kind: "agent", status: to === undefined ? "running" : "done", start: from * SEC, end: to === undefined ? undefined : to * SEC, ...more });
const asks: Span[] = [
  step("a", "lead", "Sort the requests", 0, 240), step("b", "writer", "Answer 12 customers", 250, 900, { dependsOn: ["a"] }), step("c", "coder", "Look up the invoices", 300, 720, { dependsOn: ["a"], status: "failed", error: "The archive didn't answer." }),
  step("d", "writer", "Send the replies", 910, undefined, { kind: "human", status: "waiting", detail: "Twelve emails. They can't be taken back.", dependsOn: ["b"] }),
];

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={600}>
      <Live still={still} open />
      <Label>The same run, folded</Label>
      <Live still={still} />
      <Label>Needs you, on a scale of minutes</Label>
      <AgentSwimlaneCard defaultOpen scale={3600} now={1310 * SEC} run={{ title: "Answer everybody who paid a cent too much since the update of the third of December", status: "waiting", startedAt: 0, agents: [team[0], team[4], team[2]], spans: asks }} />
      <Label>One agent, done</Label>
      <AgentSwimlaneCard run={{ title: "Nightly export", status: "done", startedAt: 0, agents: [team[2]], spans: [step("x", "coder", "Export the orders", 0, 41)] }} />
      <Label>Loading, and nothing yet</Label>
      <AgentSwimlaneCard run={{ title: "", status: "queued", startedAt: 0, agents: [], spans: [] }} loading />
      <AgentSwimlaneCard run={{ title: "Compare last month's invoices", status: "queued", startedAt: 0, agents: [], spans: [] }} />
    </Stack>
  );
}
