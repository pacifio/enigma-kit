import { useState } from "react";
import { AgentFleet, type AgentFleetProps } from "@/components/ui/agent-fleet";
import { Button } from "@/components/ui/button-clean";
import type { Agent, RunStatus, Span } from "@/kernel";
import { Label, Stack } from "../kit";
import { useSampleRun } from "../sample-run";

type Job = [id: string, parentId: string | undefined, name: string, task: string, status: RunStatus, start: number, end: number | undefined, cost: number, model?: string];
/** One agent per line, with a span for its job and one for what it does */
function fleet(jobs: Job[]): Pick<AgentFleetProps["run"], "agents" | "spans"> {
  return {
    agents: jobs.map(([id, parentId, name, , , , , , model]): Agent => ({ id, parentId, name, model })),
    spans: jobs.flatMap(([id, , , task, status, start, end, cost]): Span[] => [
      { id: `${id}-job`, agentId: id, kind: "agent", name: task, status: status === "waiting" ? "running" : status, start, end },
      { id: `${id}-step`, agentId: id, kind: status === "waiting" ? "human" : "llm", name: status === "waiting" ? "Asks for an OK" : "Works on it", status, start, end, cost, error: status === "failed" ? "The help desk answered with 503 three times" : undefined },
    ]),
  };
}
const OTHERS = fleet([
  ["support", undefined, "Support lead", "Answer the open tickets", "running", 0, undefined, 0.12, "Large"],
  ["sort", "support", "Sorter", "Sort 214 tickets by topic", "done", 2_000, 21_000, 0.018],
  ["reply", "support", "Writer", "Refund for order 1093", "waiting", 22_000, undefined, 0.043],
  ["crm", "support", "Records", "Update the customer records", "failed", 24_000, 41_000, 0.006],
  ["check", "reply", "Checker", "Check the refund against the policy", "queued", 0, undefined, 0],
  ["docs", undefined, "Docs lead", "Rewrite the coupon page", "done", 0, 51_000, 0.09],
  ["draft", "docs", "Drafter", "First draft", "done", 1_000, 30_000, 0.05],
  ["watch", undefined, "Watcher", "Watch the error rate", "running", 0, undefined, 0.002, "Small"],
]);
const MANY = fleet(Array.from({ length: 14 }, (_, i): Job[] => [
  [`m${i}`, undefined, i === 1 ? "Rechnungsprüfung für alle Niederlassungen" : `Region ${i + 1}`, i === 1 ? "Compare every invoice of the last quarter with its order and list what doesn't match" : "Compare price lists", "running", 0, undefined, 0.01 * i],
  ...Array.from({ length: i === 1 ? 9 : 2 }, (_, j): Job => [`m${i}-${j}`, `m${i}`, `Reader ${j + 1}`, "Read price lists", j % 3 ? "running" : "done", 1_000, j % 3 ? undefined : 9_000, 0.004]),
]).flat());

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 66_000, play: !still });
  const [answered, setAnswered] = useState(false);
  const [open, setOpen] = useState<string | null>("support");
  const others = answered ? OTHERS.spans.map((s) => (s.id === "reply-step" ? { ...s, status: "running" as const, name: "Sends the refund" } : s)) : OTHERS.spans;
  return (
    <Stack gap={36} width={760}>
      <AgentFleet
        title="Today" run={{ agents: [...run.agents, ...OTHERS.agents], spans: [...run.spans, ...others], startedAt: 0 }} now={now} open={open} onOpenChange={setOpen}
        renderExtra={(a, status) => status === "waiting" && a.id === "reply" && <Button size="sm" onClick={() => setAnswered(true)}>Approve</Button>}
      />
      <Stack gap={8}><Label>Far too many, long texts</Label><AgentFleet title="Prices" run={{ ...MANY, startedAt: 0 }} now={66_000} defaultOpen="m1" /></Stack>
      <Stack gap={8}><Label>All folded</Label><AgentFleet title="Support" run={{ agents: OTHERS.agents.slice(0, 7), spans: OTHERS.spans, startedAt: 0 }} now={66_000} defaultOpen={null} /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentFleet run={{ agents: [], spans: [], startedAt: 0 }} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentFleet run={{ agents: [], spans: [], startedAt: 0 }} /></Stack>
    </Stack>
  );
}
