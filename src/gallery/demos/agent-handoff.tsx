import { useState } from "react";
import { AgentHandoff, type HandoffAgent, type HandoffStep } from "@/components/ui/agent-handoff";
import { Button } from "@/components/ui/button-clean";
import { agents } from "../sample-run";
import { Label, Row, Stack } from "../kit";

const crew: HandoffAgent[] = [
  { ...agents[1], status: "done", activity: "Found the second rounding" },
  { ...agents[2], status: "running", activity: "Rounding once, at the end" },
  { ...agents[3], status: "running", activity: "Running the cart suite" },
];
const steps: HandoffStep[] = [
  { id: "cause", from: "scout", to: "coder", at: 31_400, task: "Fix the rounding", carried: [{ id: "file", label: "src/cart/total.ts" }, { id: "why", label: "The coupon is rounded twice" }, { id: "log", label: "Log of the failing test" }], lost: [{ id: "order", label: "Order 4790, where it shows", why: "Over the context limit" }, { id: "eu", label: "EU orders round per line", why: "Left out of the summary" }] },
  { id: "tests", from: "scout", to: "coder", at: 12_800, task: "Add a test for coupons", carried: [{ id: "a", label: "cart.test.ts" }, { id: "b", label: "11 places that call applyCoupon" }], lost: [] },
  { id: "change", from: "coder", to: "tester", at: 47_200, task: "Prove the change", carried: [{ id: "diff", label: "The change, 2 files" }, { id: "cmd", label: "How to run the suite" }, { id: "exp", label: "Expected total: $41.60" }, { id: "br", label: "Branch fix/round-once" }], lost: [] },
];
const late = [{ id: "note", from: "tester", to: "coder", at: 55_400, task: "One test still fails", carried: [{ id: "line", label: "cart.test.ts:88" }], lost: [{ id: "trace", label: "The stack trace", why: "It was longer than the message" }] }];

/** Cards can be given to another agent, and what got lost can be added back. The last agent hands work back */
function Relay({ still }: { still?: boolean }) {
  const [list, setList] = useState(steps);
  const edit = (id: string, to: (h: HandoffStep) => HandoffStep) => setList((l) => l.map((h) => (h.id === id ? to(h) : h)));
  const wait = () => new Promise((r) => setTimeout(r, 700));
  return (
    <Stack gap={16}>
      <AgentHandoff
        title="Fix the checkout total" agents={crew} handoffs={list}
        onReassign={async (id, to) => { await wait(); edit(id, (h) => ({ ...h, to })); }}
        onRestore={async (id, item) => { await wait(); edit(id, (h) => ({ ...h, lost: h.lost?.filter((x) => x.id !== item), carried: [...(h.carried ?? []), ...(h.lost ?? []).filter((x) => x.id === item)] })); }}
      />
      {!still && <Row><Button size="sm" variant="secondary" onClick={() => setList((l) => [...l, ...late.map((h) => ({ ...h, id: `${h.id}${l.length}`, at: h.at + l.length * 1000 }))])}>Tester hands back</Button></Row>}
    </Stack>
  );
}

const many: HandoffAgent[] = ["Intake", "Kundenstammdatenabgleich for the old shop", "Pricing", "Stock", "Delivery", "Writer", "Reviewer"].map((name, i) => ({ id: `m${i}`, name, status: i < 5 ? "done" : i === 5 ? "waiting" : "queued", activity: i === 5 ? "May it promise a refund?" : undefined, role: "Checks one part of the order" }));
const flood: HandoffStep[] = many.slice(1, 6).flatMap((a, i) => Array.from({ length: i === 1 ? 41 : 2 }, (_, k): HandoffStep => ({
  id: `${a.id}-${k}`, from: many[k === 1 && i > 1 ? 0 : i].id, to: a.id, at: (i * 60 + k * 9) * 1000, task: k ? `Order ${4700 + k}` : "Rechnungspositionszusammenfassung for every customer who was moved over",
  carried: Array.from({ length: 12 }, (_, n) => ({ id: `c${n}`, label: `Attachment ${n + 1}` })),
  lost: k % 4 === 0 ? Array.from({ length: 5 }, (_, n) => ({ id: `l${n}`, label: n ? `Photo ${n}` : "Everything the customer wrote before the shop was moved to the new address", why: n ? undefined : "The old shop keeps it in a format nobody here can read any more" })) : [],
})));

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={40} width={800}>
      <Relay still={still} />
      <div><Label>Nothing got lost, the way back, and nobody wrote it down</Label><AgentHandoff agents={crew.map((a) => ({ ...a, status: "done" as const }))} handoffs={[{ ...steps[2] }, { id: "back", from: "tester", to: "coder", at: 55_400, task: "One test still fails", carried: [{ id: "line", label: "cart.test.ts:88" }], lost: [] }, { id: "old", from: "scout", to: "tester", at: 9000, task: "Set up the suite" }]} /></div>
      <div><Label>Far too many, and very long</Label><AgentHandoff agents={many} handoffs={flood} limit={2} onReassign={() => {}} onRestore={() => Promise.reject(new Error("The old shop is switched off. Ask the customer again."))} /></div>
      <div><Label>One, before the first handoff</Label><AgentHandoff agents={[crew[1], { ...crew[2], status: "queued", activity: "Waits for the change" }]} handoffs={[]} /></div>
      <div><Label>On its way</Label><AgentHandoff agents={[]} handoffs={[]} loading /></div>
      <div><Label>Empty</Label><AgentHandoff agents={[]} handoffs={[]} /></div>
    </Stack>
  );
}
