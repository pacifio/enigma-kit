import { AgentTiming } from "@/components/ui/agent-timing";
import type { Agent, Handoff, Run, Span } from "@/kernel";
import { Label, Stack } from "../kit";
import { agents, sampleRun, useSampleRun } from "../sample-run";

const SEC = 1000;
const handoffs: Handoff[] = [
  { id: "h1", from: "lead", to: "scout", at: 6_600, task: "Find where the cent comes from" },
  { id: "h2", from: "scout", to: "lead", at: 30_400, task: "It is rounded twice, in total.ts" },
  { id: "h3", from: "lead", to: "coder", at: 31_400, task: "Round once, at the end" },
  { id: "h4", from: "coder", to: "tester", at: 47_200, task: "Prove it with the suite" },
  { id: "h5", from: "lead", to: "writer", at: 48_000, task: "Draft the release note" },
  { id: "h6", from: "tester", to: "coder", at: 77_400, task: "48 tests pass" },
  { id: "h7", from: "coder", to: "lead", at: 84_000, task: "Six lines, ready to merge" },
];

const span = (id: string, agentId: string, kind: Span["kind"], name: string, from: number, to?: number, more: Partial<Span> = {}): Span => ({ id, agentId, kind, name, start: from * SEC, end: to === undefined ? undefined : to * SEC, status: to === undefined ? "running" : "done", ...more });
const readers: Agent[] = Array.from({ length: 19 }, (_, i) => ({ id: `r${i}`, name: i === 2 ? "Rechnungsprüfungsassistent" : `Reader ${i + 1}` }));
const many: Run = {
  id: "many", title: "Read 57 supplier contracts and note every change in price", status: "running", startedAt: 0, agents: [agents[0], ...readers],
  spans: [
    span("p", "lead", "llm", "Split the pile", 0, 14),
    ...readers.flatMap((r, i) => [0, 1, 2].flatMap((n) => {
      const from = 16 + (i % 7) + n * (60 + (i % 5) * 6);
      if (n === 2 && i !== 12 && i !== 4) return [];
      return [span(`${r.id}/${n}`, r.id, "tool", "read_pdf", from, from + 9), span(`${r.id}/${n}/t`, r.id, "llm", "Compare the prices", from + 9, n === 2 ? undefined : from + 38 + (i % 4) * 5)];
    })),
  ],
};

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 62_000, play: !still });
  return (
    <Stack width={760}>
      <AgentTiming run={{ ...run, handoffs }} now={now} onOpen={() => {}} />
      <Label>Waits for a person</Label>
      <AgentTiming run={{ ...sampleRun(89_000), handoffs }} now={89_000} />
      <Label>20 agents: eight fit, and whoever works or failed is among them</Label>
      <AgentTiming run={many} now={192 * SEC} onShowAll={() => {}} />
      <Label>One agent, over</Label>
      <AgentTiming run={{ title: "Sort the inbox", status: "done", startedAt: 0, agents: [agents[1]], spans: [span("a", "scout", "llm", "Read the subjects", 0, 3), span("b", "scout", "tool", "move_to_folder", 3.4, 4.1), span("c", "scout", "tool", "send_reply", 4.6, 6.2, { status: "failed", error: "The address does not exist." }), span("d", "scout", "llm", "Write a summary", 6.6, 9)] }} />
      <Label>Loading, and nothing yet</Label>
      <AgentTiming run={{ title: "Sort the inbox", status: "queued", startedAt: 0, agents: [], spans: [] }} loading />
      <AgentTiming run={{ title: "Sort the inbox", status: "queued", startedAt: 0, agents: [agents[1]], spans: [] }} />
    </Stack>
  );
}
