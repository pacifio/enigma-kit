import { AgentBranches, AgentBranchesReplay } from "@/components/ui/agent-branches";
import type { Agent, Run, Span } from "@/kernel";
import { Label, Stack } from "../kit";
import { RUN_LENGTH, sampleRun, useSampleRun } from "../sample-run";

const SEC = 1000;
const step = (id: string, agentId: string, name: string, from: number, to?: number, more: Partial<Span> = {}): Span => ({ id, agentId, kind: "llm", name, status: to === undefined ? "running" : "done", start: from * SEC, end: to === undefined ? undefined : to * SEC, ...more });
const branch = (id: string, agentId: string, parentId: string | undefined, from: number, to?: number, more: Partial<Span> = {}) => step(id, agentId, id, from, to, { kind: "agent", parentId, ...more });

/** The writer is still busy when the lead has already answered */
const late: Run = {
  id: "late", title: "Answer the customer now, file the rest later", status: "done", startedAt: 0, endedAt: 70 * SEC,
  agents: [{ id: "lead", name: "Lead", color: "var(--ds-agent-1)" }, { id: "scout", name: "Scout", parentId: "lead", color: "var(--ds-agent-2)" }, { id: "writer", name: "Writer", parentId: "lead", color: "var(--ds-agent-3)" }],
  spans: [
    branch("r", "lead", undefined, 0, 42), step("p", "lead", "Read the mail", 0, 6, { parentId: "r" }), step("a", "lead", "Answer the customer", 25, 42, { parentId: "r" }),
    branch("s", "scout", "r", 7, 24), step("s1", "scout", "Look up the order", 7, 24, { parentId: "s" }),
    branch("w", "writer", "r", 9, 70), step("w1", "writer", "File the complaint", 9, 38, { parentId: "w", status: "failed", error: "The archive didn't answer within 30 seconds" }), step("w2", "writer", "Try again", 39, 70, { parentId: "w" }),
  ],
};

const readers: Agent[] = [{ id: "lead", name: "Lead" }, ...Array.from({ length: 22 }, (_, i): Agent => ({ id: `r${i}`, name: i === 3 ? "Betriebskostenabrechnungsprüfer für die nördlichen Lager" : `Reader ${i + 1}`, parentId: "lead" }))];
const crowd: Run = {
  id: "crowd", title: "Read 22 supplier contracts", status: "running", startedAt: 0, agents: readers,
  spans: [branch("r", "lead", undefined, 0), step("p", "lead", "Split the pile", 0, 14, { parentId: "r" }), ...readers.slice(1).flatMap((a, i): Span[] => {
    const to = i === 17 || i === 20 ? undefined : 40 + ((i * 37) % 60);
    return [branch(`b${i}`, a.id, "r", 15, to), step(`s${i}`, a.id, `Contract ${i + 1}`, 16, to, { parentId: `b${i}`, ...(i === 20 && { kind: "human", status: "waiting", name: "Which of the two versions counts?" }) })];
  })],
};

const alone: Run = { ...sampleRun(5 * SEC), title: "Sort the inbox", status: "done", spans: [branch("r", "lead", undefined, 0, 9), step("a", "lead", "Sort 14 mails", 0, 9, { parentId: "r" })] };

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 58 * SEC, play: !still });
  return (
    <Stack width={760}>
      <AgentBranches run={run} now={now} contextLimit={32_000} onOpen={() => {}} />
      <Label>A finished run, played again</Label>
      <AgentBranchesReplay run={sampleRun(RUN_LENGTH)} defaultAt={88 * SEC} />
      <Label>The writer came back when the lead was long done</Label>
      <AgentBranches run={late} />
      <Label>Too many agents: whoever works, waits or failed stays</Label>
      <AgentBranches run={crowd} now={128 * SEC} limit={6} />
      <Label>One agent, loading, and nothing yet</Label>
      <AgentBranches run={alone} />
      <AgentBranches run={{ ...alone, spans: [] }} loading />
      <AgentBranches run={{ ...alone, spans: [], status: "queued" }} />
    </Stack>
  );
}
