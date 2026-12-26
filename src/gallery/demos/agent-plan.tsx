import { useEffect, useState } from "react";
import { AgentPlan, type PlanStatus, type PlanStep } from "@/components/ui/agent-plan";
import { Label, Stack } from "../kit";

const plan: PlanStep[] = [
  { id: "cause", title: "Find where the cent comes from", doing: "Finding where the cent comes from", tool: "Search" },
  { id: "fix", title: "Round once, at the end", doing: "Rounding once, at the end", detail: "Changes src/cart/total.ts" },
  { id: "test", title: "Run the cart suite", doing: "Running the cart suite", tool: "Tests" },
  { id: "note", title: "Draft the release note", doing: "Drafting the release note" },
  { id: "merge", title: "Open a pull request", doing: "Opening a pull request", tool: "Git" },
];
const failed: PlanStep[] = [
  { id: "a", title: "Match invoices to payments", status: "done", startedAt: 0, endedAt: 42_000 },
  { id: "b", title: "Send 14 reminders", status: "failed", startedAt: 42_000, endedAt: 49_000, error: "The mail server refused the login. Nobody got a reminder.", tool: "Mail" },
  { id: "c", title: "Write the monthly summary, with the payments that are still open and who to ask about them", status: "queued" },
];

/** Plays a plan: 3 seconds per step, on the clock of the demo */
function useFakeRun(first: PlanStep[], begin: PlanStatus, still = false) {
  const [steps, setSteps] = useState(first);
  const [status, setStatus] = useState<PlanStatus>(begin);
  const [now, setNow] = useState(60_000);
  const busy = !still && status === "running" && steps.some((s) => s.status === "running");
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => setNow((n) => n + 500), 500);
    return () => clearInterval(id);
  }, [busy]);
  useEffect(() => {
    const at = steps.findIndex((s) => s.status === "running");
    if (at < 0 || now - steps[at].startedAt! < 3_000) return;
    setSteps(steps.map((s, i) => (i === at ? { ...s, status: "done", endedAt: now } : i === at + 1 ? { ...s, status: "running", startedAt: now } : s)));
    if (at === steps.length - 1) setStatus("done");
  }, [now, steps]);
  const start = (from: number, list = steps) => {
    setSteps(list.map((s, i) => (i < from ? s : { ...s, status: i === from ? "running" : "queued", startedAt: i === from ? now : undefined, endedAt: undefined, error: undefined })));
    setStatus("running");
  };
  return { steps, setSteps, status, setStatus, now, start };
}

export default function Demo({ still }: { still?: boolean }) {
  const [key, setKey] = useState(0);
  return <Plans key={key} still={still} onCancel={() => setKey(key + 1)} />;
}
function Plans({ still, onCancel }: { still?: boolean; onCancel: () => void }) {
  const a = useFakeRun(plan, "draft");
  const b = useFakeRun(failed, "running");
  const c = useFakeRun(plan.map((s, i) => ({ ...s, status: i < 2 ? "done" : i === 2 ? "running" : "queued", startedAt: i < 3 ? 40_000 + i * 8_000 : undefined, endedAt: i < 2 ? 48_000 + i * 8_000 : undefined })), "running", still);
  return (
    <Stack width={460}>
      <AgentPlan title="Fix the checkout total" estimate="About 2 minutes" steps={a.steps} onStepsChange={a.setSteps} status={a.status} now={a.now} onRun={(s) => a.start(0, s)} onCancel={onCancel} onRetry={(id) => a.start(a.steps.findIndex((s) => s.id === id))} />
      <AgentPlan title="Fix the checkout total" steps={c.steps} status={c.status} now={c.now} onRun={(s) => c.start(0, s)} />
      <AgentPlan title="Close the books for March" steps={b.steps} status={b.status} now={b.now} onRetry={(id) => b.start(b.steps.findIndex((s) => s.id === id))} onRun={(s) => b.start(0, s)} />
      <div><Label>Empty, and loading</Label><Stack><AgentPlan title="Translate the help center" defaultSteps={[]} onRun={() => {}} /><AgentPlan title="Clean up unused flags" steps={[]} loading /></Stack></div>
    </Stack>
  );
}
