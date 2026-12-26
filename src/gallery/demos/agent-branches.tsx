import { AgentBranches, AgentBranchesReplay } from "@/components/ui/agent-branches";
import { prefersReducedMotion, type Agent, type Run, type Span } from "@/kernel";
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

/** Two rounds of helpers: the second one uses the lanes of the first */
const report: Run = {
  id: "report", title: "Compare three suppliers", status: "done", startedAt: 0, endedAt: 64 * SEC,
  agents: ["Lead", "Prices", "Delivery", "Reviews", "Facts", "Style"].map((name, i): Agent => ({ id: name.toLowerCase(), name, parentId: i ? "lead" : undefined })),
  spans: [
    branch("r", "lead", undefined, 0, 64), step("l1", "lead", "Plan", 0, 6, { parentId: "r", tokensIn: 5_000, tokensOut: 900 }),
    branch("b1", "prices", "r", 8, 26), step("p1", "prices", "Read 12 price lists", 8, 19, { parentId: "b1", tokensIn: 71_000, tokensOut: 800 }), step("p2", "prices", "Sum up", 19.5, 26, { parentId: "b1", tokensIn: 74_000, tokensOut: 1_200 }),
    branch("b2", "delivery", "r", 8, 32), step("d1", "delivery", "Ask 3 depots", 8, 17, { parentId: "b2", kind: "tool" }), step("d2", "delivery", "Compare the times", 17.5, 32, { parentId: "b2", tokensIn: 48_000, tokensOut: 2_000 }),
    branch("b3", "reviews", "r", 8, 23), step("v1", "reviews", "Sort 940 reviews", 8, 23, { parentId: "b3", tokensIn: 118_000, tokensOut: 1_500 }),
    step("l2", "lead", "Write the draft", 33.5, 44, { parentId: "r", tokensIn: 16_000, tokensOut: 3_000 }),
    branch("b4", "facts", "r", 46, 55), step("f1", "facts", "Check 18 claims", 46, 55, { parentId: "b4", tokensIn: 30_000, tokensOut: 700 }),
    branch("b5", "style", "r", 46, 52), step("y1", "style", "Tone", 46, 52, { parentId: "b5", tokensIn: 11_000, tokensOut: 300 }),
    step("l3", "lead", "Final edit", 56.5, 64, { parentId: "r", tokensIn: 24_000, tokensOut: 2_600 }),
  ],
};

const alone: Run = { ...sampleRun(5 * SEC), title: "Sort the inbox", status: "done", spans: [branch("r", "lead", undefined, 0, 9), step("a", "lead", "Sort 14 mails", 0, 9, { parentId: "r" })] };

export default function Demo({ still }: { still?: boolean }) {
  const { now } = useSampleRun({ from: 58 * SEC, play: !still });
  return (
    <Stack width={760}>
      <AgentBranchesReplay run={report} defaultAt={still ? 41 * SEC : 16 * SEC} window={48 * SEC} contextLimit={200_000} autoPlay={!still && !prefersReducedMotion()} loop />
      <Label>The whole run on the axis, while it goes on</Label>
      {/* The run as it ended, seen at `now`: so the card has its full height from the start, and the page stands still */}
      <AgentBranches run={sampleRun(RUN_LENGTH)} now={now} contextLimit={32_000} onOpen={() => {}} />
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
