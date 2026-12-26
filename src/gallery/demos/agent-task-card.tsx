import { Archive02Icon, Copy01Icon, StopIcon } from "@hugeicons/core-free-icons";
import { useState } from "react";
import { AgentTaskCard, type TaskSubtask } from "@/components/ui/agent-task-card";
import type { Run, RunStatus } from "@/kernel";
import { Label, Stack, Text } from "../kit";
import { agents, useSampleRun } from "../sample-run";

/* The plan is known before the run starts; the run says how far each part is */
const plan = [
  { id: "scout", title: "Find where the cent comes from", agentId: "scout" },
  { id: "coder", title: "Round once, at the end", agentId: "coder" },
  { id: "tester", title: "Prove it with the cart suite", agentId: "tester" },
  { id: "writer", title: "Draft the release note", agentId: "writer" },
  { id: "merge", title: "Merge to main", agentId: "lead" },
];
const doing: Record<string, string> = { s1: "Searching for applyCoupon", s2: "Reading src/cart/total.ts", s3: "Comparing the rounding steps", s4: "Running the cart suite", c1: "Writing the change", c2: "Editing src/cart/total.ts", t1: "Running the cart suite", t2: "Reading the failure", t3: "Running the cart suite, 48 tests", w1: "Writing two sentences", merge: "Merging #482" };

function subtasksOf(run: Run): TaskSubtask[] {
  return plan.map((p) => {
    const own = run.spans.filter((s) => (p.id === "merge" ? s.id === "ask" || s.id === "merge" : s.id === p.id));
    const steps = run.spans.filter((s) => (p.id === "merge" ? s.id === "merge" : s.parentId === p.id && s.kind !== "agent"));
    const first = own[0];
    const last = own.at(-1);
    const status: RunStatus = !first ? "queued" : own.find((s) => s.status === "waiting" || s.status === "running")?.status ?? "done";
    const over = status === "done";
    const tries = Math.max(1, ...steps.map((s) => s.attempt ?? 1));
    const finished = steps.filter((s) => s.end !== undefined && s.status !== "failed").length;
    return {
      ...p, status, startedAt: first?.start, endedAt: over ? last?.end : undefined, attempt: tries, retryReason: tries > 1 ? "expected 41.60, received 41.61" : undefined,
      progress: over ? 1 : finished / 4, activity: steps.filter((s) => s.end === undefined).map((s) => doing[s.id]).filter(Boolean),
    };
  });
}

const billing: TaskSubtask[] = [
  { id: "a", title: "Match 212 invoices to payments", status: "done", agentId: "scout", startedAt: 0, endedAt: 192_000 },
  { id: "b", title: "Send reminders to 14 customers", status: "failed", agentId: "writer", attempt: 3, retryReason: "the mail server didn't answer", error: "The mail server refused the login. Nobody got a reminder.", startedAt: 192_000, endedAt: 251_000 },
  { id: "c", title: "Write the monthly summary", status: "queued", agentId: "writer" },
];

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 66_000, play: !still });
  const [picked, setPicked] = useState("");
  const subtasks = subtasksOf(run);
  const menu = [{ label: "Copy link", icon: Copy01Icon, onSelect: () => setPicked("Copied the link") }, { label: "Stop", icon: StopIcon, onSelect: () => setPicked("Stopped") }, { label: "Archive", icon: Archive02Icon, divider: true, onSelect: () => setPicked("Archived") }];
  return (
    <Stack width={420}>
      <AgentTaskCard
        title={run.title} agents={agents} subtasks={subtasks} startedAt={0} endedAt={run.endedAt} now={now} defaultOpen menu={menu}
        status={run.status === "done" ? "done" : now < 6_600 ? "todo" : "in-progress"}
      />
      <AgentTaskCard title="Close the books for March" status="in-progress" agents={agents} subtasks={billing} startedAt={0} endedAt={251_000} defaultOpen />
      <AgentTaskCard title="Move every price to the new catalog, including the ones that only exist in the old shop" status="in-review" agents={agents} subtasks={[{ id: "a", title: "Move the prices", status: "done", agentId: "coder" }]} startedAt={0} endedAt={1_240_000} />
      <AgentTaskCard title="Clean up unused feature flags" agents={agents.slice(1, 2)} subtasks={[]} />
      <div><Label>Loading, opened</Label><AgentTaskCard title="Translate the help center" status="in-progress" agents={agents.slice(2, 4)} subtasks={[]} startedAt={0} now={8_000} loading defaultOpen /></div>
      {picked && <Text muted>{picked}</Text>}
    </Stack>
  );
}
