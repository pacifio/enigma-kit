import { AgentFlameGraph } from "@/components/ui/agent-flame-graph";
import type { Agent, Run, Span } from "@/kernel";
import { Label, Stack } from "../kit";
import { RUN_LENGTH, sampleRun, useSampleRun } from "../sample-run";

/** Invented, but the same every time */
function crowd(count: number): Pick<Run, "agents" | "spans" | "startedAt"> {
  const agents: Agent[] = [{ id: "lead", name: "Lead" }, ...Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, name: `Reader ${i + 1}`, parentId: "lead" }))];
  const spans: Span[] = [{ id: "run", agentId: "lead", kind: "agent", name: "Read 12 supplier contracts", status: "done", start: 0, end: 3_600_000 }];
  let seed = 7;
  const dice = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const each = Math.floor((count - 1) / 12);
  for (let a = 0; a < 12; a++) {
    const from = 20_000 + Math.floor(a / 3) * 880_000 + (a % 3) * 9000;
    spans.push({ id: `a${a}`, parentId: "run", agentId: `r${a}`, kind: "agent", name: `Contract ${a + 1}`, status: "done", start: from, end: from + 850_000 });
    const calls = Math.floor((each - 1) / 5);
    const slot = 850_000 / calls;
    for (let c = 0; c < calls; c++) {
      const at = from + c * slot;
      spans.push({ id: `a${a}c${c}`, parentId: `a${a}`, agentId: `r${a}`, kind: "llm", name: "Read a page", status: "done", start: at, end: at + slot * (0.5 + dice() * 0.48), cost: 0.002 + dice() * 0.02, tokensIn: Math.round(800 + dice() * 4000) });
      for (let t = 0; t < 4; t++) spans.push({ id: `a${a}c${c}t${t}`, parentId: `a${a}c${c}`, agentId: `r${a}`, kind: "tool", name: t ? "look_up_clause" : "read_file", status: dice() > 0.997 ? "failed" : "done", error: "The page is a scan without text", start: at + slot * t * 0.12, end: at + slot * (t * 0.12 + 0.1) });
    }
  }
  return { agents, spans: spans.map(({ error, ...s }) => (s.status === "failed" ? { ...s, error } : s)), startedAt: 0 };
}
const many = crowd(5000);
const over = sampleRun(RUN_LENGTH);

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 72_000, play: !still });
  return (
    <Stack width={760}>
      <AgentFlameGraph run={run} now={now} />
      <Label>Zoomed into one agent, with a failed step</Label>
      <AgentFlameGraph run={over} defaultZoomId="tester" onRetry={() => new Promise((_, no) => setTimeout(() => no(new Error("The run is over. Start a new one to try again.")), 900))} />
      <Label>By cost, with a search</Label>
      <AgentFlameGraph run={over} defaultMeasure="cost" defaultQuery="coder" />
      <Label>Almost 5,000 steps</Label>
      <AgentFlameGraph run={many} title="Read 12 supplier contracts" />
      <Label>One step, loading, and nothing yet</Label>
      <AgentFlameGraph run={{ agents: over.agents, startedAt: 0, spans: [{ id: "x", agentId: "writer", kind: "llm", name: "Betriebskostenabrechnungen der nördlichen Lager zusammenfassen und die Abweichungen erklären", status: "done", start: 0, end: 4200, cost: 0.02, tokensIn: 3100, model: "Small" }]}} />
      <AgentFlameGraph run={{ agents: [], spans: [], startedAt: 0 }} loading />
      <AgentFlameGraph run={{ agents: [], spans: [], startedAt: 0 }} />
    </Stack>
  );
}
