import { useEffect, useRef, useState } from "react";
import { AgentSteering, type SteerNote, type SteerStatus, type SteerStep } from "@/components/ui/agent-steering";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const LONG = 6_000;
const first: SteerStep[] = [
  { id: "cause", title: "Find where the cent comes from", status: "done", startedAt: 0, endedAt: 24_000 },
  { id: "fix", title: "Round once, at the end", status: "running", startedAt: 24_000, notes: [{ id: "n0", text: "Leave the receipts alone", taken: "next", takenAt: 24_000 }] },
  { id: "test", title: "Run the cart suite" },
  { id: "note", title: "Draft the release note" },
  { id: "merge", title: "Open a pull request" },
];

export default function Demo({ still }: { still?: boolean }) {
  const [now, setNow] = useState(27_000);
  const [steps, setSteps] = useState(first);
  const [queue, setQueue] = useState<SteerNote[]>([{ id: "n1", text: "Add a test with two coupons" }, { id: "n2", text: "Mention the 41.61 case in the release note, support asked for it" }]);
  const [status, setStatus] = useState<SteerStatus>("running");
  const [left, setLeft] = useState<SteerNote[]>([{ id: "x", text: "Also check the gift cards" }]);
  const count = useRef(3);
  const make = (text: string): SteerNote => ({ id: `n${count.current++}`, text });

  useEffect(() => {
    if (still || status !== "running") return;
    const id = setInterval(() => setNow((n) => n + 500), 500);
    return () => clearInterval(id);
  }, [still, status]);
  // The next step begins and reads everything that waits
  useEffect(() => {
    const at = steps.findIndex((s) => s.status === "running");
    if (at < 0 || now - steps[at].startedAt! < LONG) return;
    const last = at === steps.length - 1;
    setSteps(steps.map((s, i) => (i === at ? { ...s, status: "done", endedAt: now } : i === at + 1 ? { ...s, status: "running", startedAt: now, notes: queue.map((n) => ({ ...n, taken: "next", takenAt: now })) } : s)));
    if (last) setStatus("done");
    else setQueue([]);
  }, [now, steps, queue]);
  const interrupt = (text: string, id?: string) => {
    const note = queue.find((n) => n.id === id) ?? make(text);
    setQueue((q) => q.filter((n) => n.id !== id));
    setSteps((all) => all.map((s) => (s.status === "running" ? { ...s, notes: [...(s.notes ?? []), { ...note, taken: "now", takenAt: now }] } : s)));
  };
  return (
    <Stack width={460}>
      <AgentSteering
        title="Fix the checkout total" agent={agents[2]} steps={steps} queue={queue} status={status} startedAt={0} endedAt={status === "done" ? now : undefined} now={now} defaultDraft={still ? "Use the shared round helper" : ""}
        onQueue={(text) => setQueue((q) => [...q, make(text)])} onInterrupt={interrupt} onRemove={(id) => setQueue((q) => q.filter((n) => n.id !== id))} onPause={() => setStatus("paused")} onResume={() => setStatus("running")}
      />
      <div><Label>Over, with a note nobody read</Label><AgentSteering title="Close the books for March" agent={agents[4]} status="done" startedAt={0} endedAt={251_000} steps={[{ id: "a", title: "Match 212 invoices to payments", status: "done", startedAt: 0, endedAt: 192_000 }, { id: "b", title: "Write the monthly summary", status: "done", startedAt: 192_000, endedAt: 251_000 }]} queue={left} onQueue={() => {}} onRemove={() => setLeft([])} /></div>
      <div><Label>Nothing yet, and loading</Label><Stack><Empty /><AgentSteering title="Clean up unused flags" steps={[]} queue={[]} loading onQueue={() => {}} /></Stack></div>
    </Stack>
  );
}
function Empty() {
  const [queue, setQueue] = useState<SteerNote[]>([]);
  return <AgentSteering title="Translate the help center" agent={agents[4]} steps={[]} queue={queue} onQueue={(text) => setQueue((q) => [...q, { id: `${q.length}${text}`, text }])} onRemove={(id) => setQueue((q) => q.filter((n) => n.id !== id))} />;
}
