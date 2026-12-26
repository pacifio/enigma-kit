import { useEffect, useState } from "react";
import { ContextRelay, passOn, type RelayHandoff, type RelayInstance, type RelayTask } from "@/components/ui/context-relay";
import { Button } from "@/components/ui/button-clean";
import { Label, Row, Stack } from "../kit";

const K = 1000;
const LIMIT = 200 * K;
const TASKS: [string, string, string, number][] = [
  ["jan", "Read the orders of January", "412 orders", 52 * K],
  ["feb", "Read the orders of February", "388 orders", 49 * K],
  ["mar", "Read the orders of March", "506 orders", 63 * K],
  ["apr", "Read the orders of April", "471 orders", 58 * K],
  ["may", "Read the orders of May", "455 orders", 57 * K],
  ["sum", "List who paid a cent too much", "From all five months", 18 * K],
];
type State = { instances: RelayInstance[]; tasks: RelayTask[]; handoffs: RelayHandoff[] };

/** What happens, one thing after the other: a task ends, or the window is nearly full and the next instance takes over */
function relay(): State[] {
  let s: State = {
    instances: [{ id: "auditor-1", name: "Auditor 1", model: "Large", status: "working", activity: "Reading the orders of January", used: 11 * K, limit: LIMIT }],
    tasks: TASKS.map(([id, title, detail, tokens], i) => ({ id, title, detail, tokens, owner: "auditor-1", status: i ? "queued" : "running" })), handoffs: [],
  };
  const out = [s];
  const set = (to: Partial<RelayInstance>) => { s = { ...s, instances: [...s.instances.slice(0, -1), { ...s.instances[s.instances.length - 1], ...to }] }; };
  const start = () => {
    const next = s.tasks.find((t) => t.status === "queued");
    if (next) { s = { ...s, tasks: s.tasks.map((t) => (t === next ? { ...t, status: "running" } : t)) }; set({ activity: next.title.replace("Read", "Reading").replace("List", "Listing") }); }
  };
  const found = ["", "3 orders off, two coupons each", ""];
  for (;;) {
    const now = s.instances[s.instances.length - 1];
    const task = s.tasks.find((t) => t.status === "running")!;
    s = { ...s, tasks: s.tasks.map((t) => (t === task ? { ...t, status: "done" } : t)) };
    set({ used: now.used + task.tokens! });
    if (s.tasks.every((t) => t.status === "done")) { set({ status: "done", activity: "Everything is read" }); out.push(s); return out; }
    if (now.used + task.tokens! >= LIMIT * 0.8) {
      set({ status: "handing-off", activity: "Writing down what it knows" });
      out.push(s);
      const n = s.instances.length + 1;
      set({ status: "retired", activity: undefined });
      s = { instances: [...s.instances, { ...now, id: `auditor-${n}`, name: `Auditor ${n}`, status: "working", used: 14 * K }], tasks: passOn(s.tasks, now.id, `auditor-${n}`), handoffs: [...s.handoffs, { from: now.id, to: `auditor-${n}`, note: found[n - 1] || "5 orders off, only the list is left", tokens: 3100 }] };
    }
    start();
    out.push(s);
  }
}
const STEPS = relay();

function Live({ still }: { still?: boolean }) {
  const [at, setAt] = useState(still ? 4 : 0);
  useEffect(() => {
    if (still || at >= STEPS.length - 1) return;
    const id = setTimeout(() => setAt(at + 1), 1800);
    return () => clearTimeout(id);
  }, [at, still]);
  return (
    <Stack gap={12}>
      <ContextRelay title="Audit of the coupons" {...STEPS[at]} />
      <Row><Button size="sm" variant="secondary" onClick={() => setAt(0)}>Play again</Button></Row>
    </Stack>
  );
}

const many: RelayInstance[] = Array.from({ length: 7 }, (_, i) => ({ id: `long-${i}`, name: i === 5 ? "Kundenstammdatenabgleich, sixth instance" : `Reader ${i + 1}`, model: "Small", status: i === 6 ? "working" : "retired", used: i === 6 ? 192 * K : (164 + i * 3) * K, limit: LIMIT }));
const manyTasks: RelayTask[] = Array.from({ length: 60 }, (_, i) => ({ id: `l${i}`, title: i === 45 ? "Compare the Rechnungspositionszusammenfassung of every customer who was moved over from the old shop" : `Read part ${i + 1}`, tokens: 12 * K, owner: `long-${Math.min(6, Math.floor(i / 8))}`, status: i === 50 ? "failed" : i === 53 ? "running" : i === 57 ? "waiting" : i < 53 ? "done" : "queued", detail: i === 50 ? "The file ends in the middle of a line" : undefined }));

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={40} width={800}>
      <Live still={still} />
      <div><Label>Full enough: it writes its note and hands over</Label><ContextRelay title="Audit of the coupons" {...STEPS[3]} slots={2} /></div>
      <div><Label>Over, and a handover without a note</Label><ContextRelay title="Audit of the coupons" {...STEPS[STEPS.length - 1]} handoffs={[{ from: "auditor-1", to: "auditor-2" }]} /></div>
      <div><Label>The seventh instance, sixty tasks and very long names</Label><ContextRelay title="Read the archive" instances={many} tasks={manyTasks} handoffs={many.slice(1).map((m, i) => ({ from: `long-${i}`, to: m.id, note: `Parts 1 to ${(i + 1) * 8} are read. Part 51 can't be read, and everything about the customers in Austria is still missing.`, tokens: 2900 }))} limit={4} /></div>
      <div><Label>One that has nothing to do yet, on its way, and nobody</Label><Stack gap={24}><ContextRelay title="Next audit" instances={[{ id: "auditor-9", name: "Auditor 9", status: "idle", used: 0, limit: LIMIT }]} tasks={[]} slots={2} /><ContextRelay title="Next audit" instances={[]} tasks={[]} loading /><ContextRelay title="Next audit" instances={[]} tasks={[]} /></Stack></div>
    </Stack>
  );
}
