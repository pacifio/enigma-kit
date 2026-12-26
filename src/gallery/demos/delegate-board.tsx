import { useState } from "react";
import { DelegateBoard, type DelegateAgent, type DelegateBoardProps, type DelegateTask } from "@/components/ui/delegate-board";
import { Button } from "@/components/ui/button-clean";
import { agents as crew } from "../sample-run";
import { Label, Row, Stack } from "../kit";

const START = Date.now();
const MIN = 60_000;
// Pictures shouldn't change with the time of day
const NOON = new Date(2026, 2, 3, 14, 6).getTime();
const team = (now: number): DelegateAgent[] => [
  { ...crew[1], current: { title: "Find where the cent comes from", until: now + 8 * MIN } },
  { ...crew[2], current: { title: "Round once, at the end", until: now + 21 * MIN } },
  { ...crew[4] },
];
const tasks: DelegateTask[] = [
  { id: "note", title: "Write the release note", estimate: 12 * MIN },
  { id: "eu", title: "Check how EU orders round", estimate: 25 * MIN },
  { id: "refund", title: "List who paid a cent too much", estimate: 15 * MIN },
  { id: "docs", title: "Update the help page on coupons", estimate: 10 * MIN },
  { id: "log", title: "Read last week's checkout log", estimate: 18 * MIN, agentId: "scout" },
  { id: "test", title: "Add a test for two coupons", estimate: 9 * MIN, agentId: "coder" },
];
const MORE = ["Answer the three open tickets", "Look for other places that round", "Draft a mail to the customers", "Clean up the feature flag"];

/** Assigning takes a moment, as with a real backend. "New task" gives Auto something to do */
function Dispatch({ first = tasks, fail, ...rest }: { first?: DelegateTask[]; fail?: string } & Partial<DelegateBoardProps>) {
  const [list, setList] = useState(first);
  return (
    <Stack gap={12}>
      <DelegateBoard
        agents={team(rest.now ?? START)} tasks={list} {...rest}
        onAssign={async (id, agentId) => {
          await new Promise((r) => setTimeout(r, 350));
          if (id === fail) throw new Error("This task needs access to orders. Give the agent that first.");
          setList((l) => { const t = l.find((x) => x.id === id)!; return [...l.filter((x) => x !== t), { ...t, agentId: agentId ?? undefined }]; });
        }}
      />
      {rest.now === undefined && <Row><Button size="sm" variant="secondary" onClick={() => setList((l) => [...l, { id: `n${l.length}`, title: MORE[l.length % MORE.length], estimate: (6 + (l.length % 4) * 5) * MIN }])}>New task</Button></Row>}
    </Stack>
  );
}

const many: DelegateAgent[] = ["Kundenstammdatenabgleich for the old shop", "Pricing", "Stock", "Delivery", "Writer", "Reviewer", "Archive", "Refunds", "Search", "Night shift"].map((name, i) => ({ id: `m${i}`, name, model: i % 2 ? "Small" : "Large", current: i % 3 ? { title: "Reading the orders of last week, one customer after the other, from the oldest to the newest", until: NOON + (i * 13 + 5) * MIN } : undefined }));
const flood: DelegateTask[] = Array.from({ length: 64 }, (_, i) => ({ id: `t${i}`, title: i % 9 ? `${MORE[i % 4]} (${i})` : "Rechnungspositionszusammenfassung for every customer who was moved over from the old shop", estimate: (5 + (i % 7) * 9) * MIN, agentId: i > 40 ? `m${i % 4}` : undefined }));

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={40} width={800}>
      <Dispatch title="Checkout" fail="refund" now={still ? NOON : undefined} />
      <div><Label>Auto, about to hand out the first one</Label>{still ? <DelegateBoard agents={team(NOON)} tasks={tasks.slice(0, 3)} mode="auto" onAssign={() => {}} now={NOON} /> : <Dispatch first={tasks.slice(0, 3)} defaultMode="auto" />}</div>
      <div><Label>Far too many, and very long</Label><DelegateBoard agents={many.slice(0, 4)} tasks={flood} onAssign={() => {}} limit={5} now={NOON} /></div>
      <div><Label>One of each, only to read</Label><DelegateBoard agents={[{ ...crew[4] }]} tasks={[tasks[0]]} now={NOON} /></div>
      <div><Label>On its way</Label><DelegateBoard agents={[]} tasks={[]} loading now={NOON} /></div>
      <div><Label>Nothing yet</Label><DelegateBoard agents={[]} tasks={[]} now={NOON} /></div>
    </Stack>
  );
}
