import { useState } from "react";
import { WorkflowRunTimeline, type WorkflowRun } from "@/components/ui/workflow-run-timeline";
import type { Span, SpanKind } from "@/kernel";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const [SEC, MIN, HOUR, DAY] = [1000, 60_000, 3_600_000, 86_400_000];
const now = new Date(2026, 11, 3, 14, 20).getTime();

type Phase = [name: string, kind: SpanKind, length: number | null, more?: Partial<Span>];
/** Phases one after the other; the last one goes on when it has no length */
function run(id: number, subject: string, startedAt: number, status: WorkflowRun["status"], phases: Phase[]): WorkflowRun {
  let t = 0;
  const spans = phases.map(([name, kind, length, more], i): Span => {
    const start = t;
    t += length ?? 0;
    return { id: `${i}`, agentId: "flow", kind, name, start, end: length === null ? undefined : t, status: length === null ? (status === "waiting" ? "waiting" : "running") : "done", ...more };
  });
  return { id: `r${id}`, title: `Renewal #${id}`, subject, status, startedAt, endedAt: status === "done" || status === "failed" ? startedAt + t : undefined, spans };
}
const day: WorkflowRun[] = [
  { id: "r1290", title: "Renewal #1290", subject: "Harbor Dental", status: "queued", startedAt: now + 3.2 * HOUR, endedAt: now + 5 * HOUR },
  run(1289, "Vela Freight", now - 50 * MIN, "running", [["Look up the contract", "tool", 12 * MIN], ["Write the offer", "agent", null]]),
  run(1288, "Northwind Bakery", now - 4 * HOUR, "waiting", [["Look up the contract", "tool", 20 * MIN], ["Write the offer", "agent", 70 * MIN], ["Approve 18% off", "human", null, { detail: "Renew for two years at 18% off? That is 3% more than usual." }]]),
  run(1287, "Oak and Pine", now - 7.5 * HOUR, "failed", [["Look up the contract", "tool", 25 * MIN], ["Write the offer", "agent", 55 * MIN], ["Send it", "tool", 30 * MIN, { status: "failed", error: "The mailbox doesn't exist." }]]),
  run(1286, "Lumen Studio", now - 12 * HOUR, "done", [["Look up the contract", "tool", 15 * MIN], ["Write the offer", "agent", 80 * MIN], ["Wait for the reply", "human", 3 * HOUR], ["Sign", "tool", 20 * MIN]]),
  run(1281, "Tidewater Insurance and Partners", now - 3.4 * DAY, "waiting", [["Look up the contract", "tool", 20 * MIN], ["Approve the discount", "human", null]]),
];

function Decide() {
  const [runs, setRuns] = useState(day);
  const answer = (r: WorkflowRun) => wait(500).then(() => setRuns((all) => all.map((x) => (x.id === r.id ? { ...x, status: "done", endedAt: now, spans: x.spans?.map((s) => (s.status === "waiting" ? { ...s, status: "done", end: now - x.startedAt } : s)) } : x))));
  return <WorkflowRunTimeline title="Contract renewals" runs={runs} now={now} onApprove={answer} onReject={answer} onOpen={() => {}} />;
}

const many = Array.from({ length: 40 }, (_, i): WorkflowRun => run(1300 - i, "", now - i * 5.1 * HOUR - 20 * MIN, i === 11 ? "failed" : i === 0 ? "running" : "done", i ? [["Export", "tool", 30 * MIN], ["Compare", "llm", (1 + (i % 5)) * HOUR]] : [["Export", "tool", null]])).map((r) => ({ ...r, title: r.title.replace("Renewal", "Export") })).concat({ id: "next", title: "Export #1301", status: "queued", startedAt: now + 1.3 * DAY });
const quick = [0, 1, 2, 3].map((i) => run(80 + i, "", now - (i * 9 + 6) * SEC, i ? "done" : "running", i ? [["Look up", "tool", 2 * SEC], ["Sort", "llm", (4 + i) * SEC]] : [["Look up", "tool", 2 * SEC], ["Sort", "llm", null]])).map((r) => ({ ...r, title: r.title.replace("Renewal", "Inbox") }));

export default function Demo() {
  return (
    <Stack width={760}>
      <Decide />
      <Label>A week, and too many runs</Label>
      <WorkflowRunTimeline title="Nightly export" runs={many} now={now} span={8 * DAY} limit={6} />
      <Label>A minute</Label>
      <WorkflowRunTimeline title="Sort the mail" runs={quick} now={now} span={MIN} />
      <Label>A range without a run</Label>
      <WorkflowRunTimeline runs={quick} now={now} defaultRange={[now - 70 * DAY, now - 14 * DAY]} />
      <Label>Loading, and nothing yet</Label>
      <WorkflowRunTimeline runs={[]} now={now} loading />
      <WorkflowRunTimeline runs={[]} now={now} />
    </Stack>
  );
}
