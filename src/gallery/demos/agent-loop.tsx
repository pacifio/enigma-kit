import { useEffect, useState } from "react";
import { AgentLoop, type LoopBack, type LoopStep } from "@/components/ui/agent-loop";
import { Label, Stack } from "../kit";

const STEPS: LoopStep[] = [
  { id: "plan", name: "Plan", status: "done", agent: "Lead", summary: "Four small changes", time: 66_000, tokens: 15_400, tools: ["read_file"] },
  { id: "build", name: "Build", status: "done", agent: "Coder", summary: "Round once, at the end", time: 192_000, tokens: 61_000, tools: ["edit_file", "run_tests"] },
  { id: "qa", name: "Test", status: "running", agent: "Tester", summary: "Running the cart suite", time: 84_000, tokens: 12_100, tools: ["run_tests"] },
  { id: "review", name: "Review", status: "queued", agent: "Lead" },
  { id: "ship", name: "Release", status: "queued", agent: "Writer" },
];
const WHY = ["The total is off by one cent with a coupon", "The button covers the footer at 375px", "One test needs the new column"];
const base: LoopBack[] = [{ from: "qa", to: "build", label: "Checks failed", reasons: WHY }, { from: "qa", to: "plan", label: "The plan was wrong", reasons: ["Coupons can be combined, the plan said they can't"] }, { from: "build", to: "build", label: "Type errors", count: 2 }];
const FAILED = STEPS.map((s): LoopStep => (s.id === "qa" ? { ...s, status: "failed", error: "Gave up after four rounds" } : s));
const EIGHT: LoopStep[] = ["Collect", "Plan", "Draft", "Wettbewerbsvergleich", "Edit", "Check facts", "Translate", "Publish"].map((name, i) => ({
  id: `s${i}`, name, status: i < 5 ? "done" : i === 5 ? "running" : "queued", time: i < 6 ? 30_000 + i * 17_000 : undefined, tokens: i < 6 ? 8_000 + i * 3_100 : undefined,
  summary: i === 3 ? "Every price of the last quarter next to its source, with a note where they differ" : i < 5 ? "Went through" : undefined,
}));

export default function Demo({ still }: { still?: boolean }) {
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setRound((n) => n + 1), 2_500);
    return () => clearInterval(id);
  }, [still]);
  // Build and Test take turns; every other turn it goes back
  const building = round % 2 === 1;
  const steps = STEPS.map((s): LoopStep => (s.id === "build" ? { ...s, status: building ? "running" : "done" } : s.id === "qa" ? { ...s, status: building ? "queued" : "running" } : s));
  const more = Math.ceil(round / 2);
  return (
    <Stack gap={36} width={760}>
      <AgentLoop title="Fix the checkout total" steps={steps} loops={[...base, ...(more ? [{ from: "qa", to: "build", count: more }] : [])]} />
      <Stack gap={8}><Label>Failed</Label><AgentLoop title="Fix the checkout total" steps={FAILED} loops={base.slice(0, 1)} /></Stack>
      <Stack gap={8}><Label>Eight steps, long names, five ways back</Label><AgentLoop title="Quarterly report" steps={EIGHT} loops={[{ from: "s5", to: "s2", label: "A number had no source", count: 3, reasons: ["The growth rate was a guess"] }, { from: "s3", to: "s2", count: 1 }, { from: "s4", to: "s3", count: 2 }, { from: "s5", to: "s4", count: 1204 }, { from: "s4", to: "s0", count: 1 }]} /></Stack>
      <Stack gap={8}><Label>One step</Label><AgentLoop title="Nightly summary" steps={[{ id: "one", name: "Summarize", status: "waiting", summary: "Which week does the report cover?" }]} /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentLoop steps={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentLoop steps={[]} /></Stack>
    </Stack>
  );
}
