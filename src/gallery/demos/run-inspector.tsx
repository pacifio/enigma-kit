import { useState } from "react";
import { RunInspector, type RunInspectorProps } from "@/blocks/run-inspector";
import type { Agent, Span } from "@/kernel";
import { Label, Stack } from "../kit";
import { RUN_LENGTH, sampleRun, useSampleRun } from "../sample-run";

const auditor: Agent = { id: "auditor", name: "Auditor", model: "Small", role: "Stops what costs too much" };
/** The sample run, watched by somebody who is no part of it */
function watched(now: number): RunInspectorProps["run"] {
  const run = sampleRun(now);
  const checks = [12_000, 38_000, 58_500, 79_000].filter((at) => at <= now).map((at, i): Span => {
    const over = at + 3_000 <= now;
    return { id: `check${i}`, parentId: "audit", agentId: "auditor", kind: "llm", name: "Compare the cost with the budget", model: "Small", status: over ? "done" : "running", start: at, end: over ? at + 3_000 : undefined, cost: 0.001, tokensIn: 700, tokensOut: 40, output: over ? "Within the budget" : undefined };
  });
  const over = now >= RUN_LENGTH;
  return { ...run, agents: [...run.agents, auditor], spans: [...run.spans, { id: "audit", agentId: "auditor", kind: "agent", name: "Keep the run under $1", status: over ? "done" : "running", start: 0, end: over ? RUN_LENGTH : undefined }, ...checks] };
}
function Live({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 58_000, speed: 1, play: !still });
  return <RunInspector run={{ ...watched(now), status: run.status, endedAt: run.endedAt }} supervisor="auditor" now={now} />;
}

const long = "Rechnungsprüfungsautomatisierung für alle Niederlassungen in Österreich und der Schweiz";
const crowd: Agent[] = Array.from({ length: 24 }, (_, i) => ({ id: `r${i}`, name: i === 0 ? "Region lead" : i === 3 ? "Rechtsschutzversicherungsspezialist" : `Reader ${i}`, model: "Small", parentId: i === 0 ? undefined : i < 5 ? "r0" : `r${1 + ((i - 5) % 4)}` }));
const many: RunInspectorProps["run"] = {
  id: "many", title: long, status: "failed", startedAt: 0, endedAt: 900_000, agents: crowd,
  spans: crowd.flatMap((a, i): Span[] => [
    { id: a.id, parentId: a.parentId, agentId: a.id, kind: "agent", name: i === 3 ? `${long}, Rechnung für Rechnung` : `Read the price lists of region ${i + 1}`, status: i === 0 || i === 9 ? "failed" : "done", start: i * 9_000, end: 900_000 - i * 8_000 },
    ...Array.from({ length: 9 }, (_, c): Span => ({ id: `${a.id}-${c}`, parentId: a.id, agentId: a.id, kind: c % 3 ? "tool" : "llm", name: c % 3 ? "read_file" : "Compare the prices", status: i % 9 === 0 && c === 8 ? "failed" : "done", start: i * 9_000 + c * 60_000 + 2_000, end: i * 9_000 + c * 60_000 + 2_000 + 12_000 * ((c + i) % 4 + 1), cost: 0.002, tokensIn: 1_200, tokensOut: 80, error: i % 9 === 0 && c === 8 ? `The price list of region ${i + 1} is empty` : undefined })),
  ]),
};
const one: RunInspectorProps["run"] = { id: "one", title: "Sort the open tickets", status: "running", startedAt: 0, agents: [{ id: "s", name: "Sorter", model: "Small" }], spans: [{ id: "j", agentId: "s", kind: "agent", name: "Sort the open tickets", status: "running", start: 0 }, { id: "t", parentId: "j", agentId: "s", kind: "tool", name: "list_tickets", status: "running", start: 1_000 }] };
const none: RunInspectorProps["run"] = { id: "none", title: "Launch the new pricing page", status: "queued", startedAt: 0, agents: [], spans: [] };

function Failed() {
  const [again, setAgain] = useState("");
  return <><RunInspector run={sampleRun(RUN_LENGTH)} now={RUN_LENGTH} defaultSelected="coder" defaultCall="t1" onRetry={setAgain} />{again && <Label>Started {again} again</Label>}</>;
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={1040} gap={40}>
      <Live still={still} />
      <Stack><Label>A branch is chosen, and its error is open</Label><Failed /></Stack>
      <Stack><Label>Twenty-four agents, 240 steps, long names, and it failed</Label><RunInspector run={many} now={900_000} /></Stack>
      <Stack><Label>One agent</Label><RunInspector run={one} now={4_000} /></Stack>
      <Stack><Label>Loading, failed to load, and nothing yet</Label><RunInspector run={none} now={0} loading /><RunInspector run={none} now={0} error="The run couldn't be loaded." onReload={() => {}} /><RunInspector run={none} now={0} /></Stack>
    </Stack>
  );
}
