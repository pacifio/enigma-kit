import { useEffect, useState } from "react";
import { AgentCrew, type CrewAgent } from "@/components/ui/agent-crew";
import { Button } from "@/components/ui/button-clean";
import type { Handoff } from "@/kernel";
import { Label, Row, Stack } from "../kit";
import { agents } from "../sample-run";

const more: Record<string, Partial<CrewAgent> & Pick<CrewAgent, "status">> = {
  lead: { status: "running", activity: "Reading the test report", context: 0.29, task: "Fix the checkout total", cost: 0.031, start: 0, tools: ["plan", "merge_pull_request"] },
  scout: { status: "done", activity: "Found the second rounding", context: 0.52, task: "Find where the cent comes from", cost: 0.012, start: 6_600, end: 31_000, tools: ["search_code", "read_file", "run_tests"] },
  coder: { status: "running", activity: "Editing cart/total.ts", context: 0.83, task: "Round once, at the end", cost: 0.084, start: 31_400, tools: ["edit_file"] },
  tester: { status: "running", activity: "Running the cart suite", context: 0.18, task: "Prove it with the suite", cost: 0.006, start: 47_200, tools: ["run_tests"] },
  writer: { status: "queued", activity: "Waits for the change", context: 0.04, task: "Draft the release note" },
};
const CREW: CrewAgent[] = agents.map((a) => ({ ...a, contextLimit: 200_000, ...more[a.id] }));
const STORY: [from: string, to: string, task: string][] = [["lead", "scout", "Where does the cent come from?"], ["scout", "tester", "The order that fails"], ["tester", "writer", "All 48 tests pass"], ["writer", "lead", "Two sentences for the release note"]];
const story = (n: number): Handoff[] => Array.from({ length: n }, (_, i) => ({ id: `h${i}`, from: STORY[i % 4][0], to: STORY[i % 4][1], task: STORY[i % 4][2], at: i * 3_000 }));

const TROUBLE: CrewAgent[] = [
  { ...CREW[0], context: 0.96, activity: "Merging what came back" },
  { ...CREW[1], status: "waiting", activity: "May it read the customer's orders?", context: 0.41 },
  { ...CREW[2], status: "failed", activity: "The branch is protected", context: 0.8 },
  { ...CREW[4], status: "paused", activity: "Paused before the second paragraph", context: 0.12 },
];
const MANY: CrewAgent[] = [
  { id: "l", name: "Research lead", model: "Large", status: "running", activity: "Collecting what the regions found", context: 0.44 },
  ...Array.from({ length: 17 }, (_, i): CrewAgent => ({
    id: `r${i}`, name: i === 1 ? "Wettbewerbsbeobachtung für den deutschsprachigen Raum" : `Region ${i + 1}`, model: "Small", parentId: i % 4 === 2 ? `r${i - 1}` : "l", status: i === 12 ? "waiting" : i % 3 ? "running" : "done",
    activity: i === 1 ? "Comparing the prices of forty-one shops line by line, including shipping and returns" : "Reading price lists", context: i === 4 ? undefined : 0.1 + i / 30,
  })),
];

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(2);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setStep((n) => n + 1), 3_000);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack gap={36} width={760}>
      <AgentCrew
        title="Fix the checkout total" agents={CREW} handoffs={story(step)} now={66_000}
        renderDetails={(a) => <Row gap={6}><Button size="sm" variant="secondary" onClick={() => setNote(`Paused ${a.name}`)}>{note === `Paused ${a.name}` ? "Paused" : "Pause"}</Button></Row>}
      />
      <Stack gap={8}><Label>One needs you, one failed, one is almost out of context</Label><AgentCrew title="Fix the checkout total" agents={TROUBLE} now={66_000} /></Stack>
      <Stack gap={8}><Label>Too many for a tree</Label><AgentCrew title="Compare prices" agents={MANY} limit={6} /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentCrew agents={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentCrew agents={[]} /></Stack>
    </Stack>
  );
}
