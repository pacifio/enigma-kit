import { useEffect, useState } from "react";
import { AgentStateMachine, type MachineState, type MachineTransition } from "@/components/ui/agent-state-machine";
import { Button } from "@/components/ui/button-clean";
import { Label, Row, Stack } from "../kit";

const STATES: MachineState[] = [
  { id: "plan", name: "Planning", description: "Decides what to do next" },
  { id: "ask", name: "Waiting for you", kind: "waiting", description: "Before it changes anything" },
  { id: "tool", name: "Calling a tool" },
  { id: "check", name: "Checking" , description: "Is the answer in there?" },
  { id: "stuck", name: "Gave up", kind: "error" },
  { id: "done", name: "Answered", kind: "final" },
];
const WAYS: MachineTransition[] = [
  { from: "plan", to: "ask", label: "changes data" }, { from: "plan", to: "tool", label: "only reads" }, { from: "ask", to: "tool", label: "approved" }, { from: "ask", to: "plan", label: "declined" },
  { from: "tool", to: "tool", label: "timeout", detail: "The order service answers slowly around noon." }, { from: "tool", to: "check", label: "result" }, { from: "tool", to: "stuck", label: "3 timeouts" }, { from: "check", to: "plan", label: "not enough" }, { from: "check", to: "done", label: "found it" },
];
const PATH = ["plan", "tool", "tool", "check", "plan", "ask", "tool", "check", "done"];
/** Counts and times as they stand after `step` moves */
const after = (step: number) => {
  const been = Array.from({ length: step + 1 }, (_, i) => PATH[i % PATH.length]);
  const moves = been.slice(1).map((to, i) => [been[i], to]);
  return {
    current: been[step], previous: step ? been[step - 1] : undefined,
    states: STATES.map((s): MachineState => { const visits = been.filter((b) => b === s.id).length; return { ...s, visits, time: visits * 3_200 }; }),
    transitions: WAYS.map((w) => ({ ...w, count: moves.filter(([a, b]) => a === w.from && b === w.to).length })),
  };
};
const WAITS = after(5);
const LONG: MachineState[] = Array.from({ length: 18 }, (_, i) => ({ id: `s${i}`, name: i === 1 ? "Zahlungseingangsbestätigung wird abgeglichen" : `Step ${i + 1}`, description: i === 1 ? "Compares every incoming payment with the invoice it names, including partial payments and reminders" : undefined, visits: i < 3 ? 1 : 0 }));

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(7);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setStep((n) => n + 1), 2_000);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack gap={36} width={760}>
      <AgentStateMachine title="Order helper" {...after(step)} />
      <Stack gap={8}><Label>Waits for a person</Label><AgentStateMachine
        title="Order helper" states={WAITS.states.filter((s) => s.id !== "stuck")} transitions={WAITS.transitions} current="ask" previous="plan"
        renderDetails={(s) => s.id === "ask" && <Row gap={6}><Button size="sm" onClick={() => setNote("Approved")}>{note === "Approved" ? "Approved" : "Approve"}</Button><Button size="sm" variant="secondary" onClick={() => setNote("Rejected")}>{note === "Rejected" ? "Rejected" : "Reject"}</Button></Row>}
      /></Stack>
      <Stack gap={8}><Label>A move the machine doesn't know</Label><AgentStateMachine title="Summarizer" states={[STATES[0], STATES[3], STATES[5]]} transitions={[{ from: "plan", to: "check", label: "draft ready" }, { from: "check", to: "done", label: "fine" }]} current="done" previous="plan" /></Stack>
      <Stack gap={8}><Label>Too many for a diagram</Label><AgentStateMachine title="Payments" states={LONG} transitions={LONG.slice(1).map((s, i) => ({ from: `s${i}`, to: s.id, label: i === 1 ? "every line is matched with an invoice or marked as open" : "next", count: i < 2 ? 1 : 0 }))} current="s2" limit={5} /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentStateMachine states={[]} transitions={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentStateMachine states={[]} transitions={[]} /></Stack>
    </Stack>
  );
}
