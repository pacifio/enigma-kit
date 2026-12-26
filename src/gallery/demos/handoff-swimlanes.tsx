import { useState } from "react";
import { HandoffSwimlanes, type SwimLane, type SwimStep } from "@/components/ui/handoff-swimlanes";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SEC = 1000;
const you: SwimLane = { id: "you", name: "You", role: "Owns the shop", kind: "person" };
const lanes: SwimLane[] = [you, agents[0], agents[2], agents[3], agents[4], { id: "repo", name: "Repository", role: "Merges", kind: "tool" }];
const step = (id: string, agentId: string, name: string, status: SwimStep["status"], from: number, to: number | undefined, more: Partial<SwimStep> = {}): SwimStep => ({ id, agentId, name, status, start: from * SEC, end: to === undefined ? undefined : to * SEC, ...more });
const first: SwimStep[] = [
  { id: "start", agentId: "you", name: "A cent too much", kind: "start", status: "done", dependsOn: [] },
  step("plan", "lead", "Plan the fix", "done", 0, 6),
  step("fix", "coder", "Round once, at the end", "done", 6, 46),
  step("test", "tester", "Run the suite", "failed", 47, 55, { error: "cart.test.ts:88 expected 41.60, received 41.61" }),
  step("again", "coder", "Round the coupon too", "done", 56, 70),
  step("note", "writer", "Draft the release note", "done", 48, 64, { dependsOn: ["fix"] }),
  step("retest", "tester", "Run the suite again", "done", 71, 87, { dependsOn: ["again"] }),
  { id: "ok", agentId: "you", name: "Merge to main?", kind: "human", status: "waiting", dependsOn: ["retest", "note"], detail: "It rounds the coupon once, at the end. Six lines added, nine removed." },
  { id: "merge", agentId: "repo", name: "Merge #482", status: "queued" },
  { id: "send", agentId: "writer", name: "Send the note to 3,812 people", status: "queued", dependsOn: ["merge", "note"] },
  { id: "end", agentId: "you", name: "Fixed", kind: "end", status: "queued", dependsOn: ["send"] },
];

function Decide({ fails }: { fails?: boolean }) {
  const [steps, setSteps] = useState(first);
  const answer = (ok: boolean) => () => wait(500).then(() => {
    if (fails) throw new Error("The run was stopped in the meantime.");
    setSteps((all) => all.map((s) => (s.id === "ok" ? { ...s, status: ok ? "done" : "stopped" } : s.id === "merge" && ok ? { ...s, status: "running" } : !ok && s.status === "queued" ? { ...s, status: "skipped" } : s)));
  });
  return <HandoffSwimlanes title="Fix the checkout total" lanes={lanes} steps={steps} onApprove={answer(true)} onReject={answer(false)} onOpen={() => {}} />;
}

const crowd: SwimLane[] = [agents[0], ...Array.from({ length: 8 }, (_, i): SwimLane => ({ id: `w${i}`, name: i === 2 ? "Rechnungsprüfungsassistent" : `Worker ${i + 1}` }))];
const busy: SwimStep[] = [
  { id: "split", agentId: "lead", name: "Split the archive", status: "done", dependsOn: [] },
  ...Array.from({ length: 8 }, (_, i): SwimStep => ({ id: `r${i}`, agentId: `w${i}`, name: `Read part ${i + 1}`, status: i === 5 ? "failed" : i > 5 ? "running" : "done", dependsOn: ["split"], error: i === 5 ? "The file is empty." : undefined })),
  ...Array.from({ length: 4 }, (_, i): SwimStep => ({ id: `c${i}`, agentId: `w${i * 2}`, name: `Compare parts ${i * 2 + 1} and ${i * 2 + 2}`, status: i < 2 ? "running" : "queued", dependsOn: [`r${i * 2}`, `r${i * 2 + 1}`] })),
  { id: "sum", agentId: "lead", name: "Write the summary", status: "queued", dependsOn: ["c0", "c1", "c2", "c3", "split"] },
];

export default function Demo() {
  return (
    <Stack width={780}>
      <Decide />
      <Label>Too many lanes, and a failure nobody took over</Label>
      <HandoffSwimlanes title="Read the archive" lanes={crowd} steps={busy} maxHeight={420} />
      <Label>A step failed, and a person took over</Label>
      <HandoffSwimlanes title="Refund a double charge" lanes={[you, agents[2], agents[3]]} steps={[step("a", "coder", "Find both charges", "done", 0, 4), step("b", "tester", "Match them to an order", "failed", 4, 9, { error: "Two orders fit." }), { id: "c", agentId: "you", name: "Refund $18.40?", kind: "human", status: "done" }]} />
      <Label>Loading, and nothing yet</Label>
      <HandoffSwimlanes lanes={[]} steps={[]} loading />
      <HandoffSwimlanes lanes={[]} steps={[]} />
    </Stack>
  );
}
