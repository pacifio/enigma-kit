import { useState } from "react";
import { ApprovalGates, type ApprovalGate } from "@/components/ui/approval-gates";
import { Button } from "@/components/ui/button-clean";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lead = { id: "lead", name: "Lead" };
const coder = { id: "coder", name: "Coder" };
const writer = { id: "writer", name: "Writer" };
const start = Date.now();
const MIN = 60_000;
const gates: ApprovalGate[] = [
  { id: "branch", agent: coder, title: "create the branch fix/coupon-cent", status: "approved", at: start - 21 * MIN, decidedAt: start - 20 * MIN, decidedBy: "Mara", input: { name: "fix/coupon-cent", from: "main" } },
  { id: "key", agent: coder, title: "read the live payment key", detail: "To repeat the rounding against real orders", status: "denied", at: start - 16 * MIN, decidedAt: start - 14 * MIN, decidedBy: "Jon" },
  {
    id: "round", agent: coder, title: "round the coupon once, at the end", detail: "Customers with a coupon pay a cent too much", risk: "medium", status: "pending", at: start - 4 * MIN, holds: ["Merge #482", "Post the release note"],
    files: [
      { path: "src/cart/total.ts", before: "const lines = items.map((i) => round(i.price * i.count));\nreturn round(sum(lines) * (1 - coupon));", after: "const lines = items.map((i) => i.price * i.count);\nreturn round(sum(lines) * (1 - coupon));" },
      { path: "src/cart/cart.test.ts", before: "expect(total(cart, 0.2)).toBe(41.61);", after: "expect(total(cart, 0.2)).toBe(41.60);" },
    ],
  },
  { id: "refund", agent: lead, title: "refund 11 customers", detail: "One cent each, to the card they paid with. It can't be taken back", risk: "high", status: "pending", at: start - 3 * MIN, input: { orders: 11, amount: 0.01, currency: "USD", reason: "rounding" } },
  { id: "note", agent: writer, title: "post the release note to #launch", detail: "212 people read it", risk: "low", status: "pending", at: start - MIN, input: "Coupon totals are right again. Until this morning, some orders with a coupon were charged one cent too much. Everyone affected gets it back today." },
];
const late: ApprovalGate = { id: "cache", agent: coder, title: "clear the price cache in all regions", detail: "Pages load slower for about 2 minutes", risk: "medium", status: "pending", at: start, input: "npx cache purge --tag prices --regions all", language: "bash" };
const long: ApprovalGate[] = [
  { id: "l1", agent: { id: "db", name: "Database agent for the accounting department" }, title: "change the Grundstücksverkehrsgenehmigungszuständigkeitsübertragungsverordnung column in invoices_2026_archive to a longer type", detail: "14 million rows are written again. Reports stand still for about 20 minutes, and nobody can post an invoice in that time", risk: "high", status: "pending", at: start - 190 * MIN, language: "sql", input: Array.from({ length: 24 }, (_, i) => `ALTER TABLE invoices_2026_archive_${i + 1} ALTER COLUMN note TYPE text;`).join("\n") },
  ...Array.from({ length: 41 }, (_, i): ApprovalGate => ({ ...late, id: `m${i}`, at: start - (180 - i) * MIN })),
  ...Array.from({ length: 9 }, (_, i): ApprovalGate => ({ id: `d${i}`, agent: coder, title: `delete the old index number ${9 - i}`, status: i === 8 ? "expired" : "approved", at: start - (400 - i) * MIN, decidedAt: start - (390 - i * 9) * MIN, ...(i < 8 && { decidedBy: "Mara" }) })),
];

export default function Demo({ still }: { still?: boolean }) {
  const [list, setList] = useState(gates);
  const now = still ? start : undefined;
  return (
    <Stack width={520} gap={28}>
      <div>
        <ApprovalGates gates={list} now={now} onUndo={() => wait(400)} onDecide={async (gate, decision) => { await wait(600); if (gate.id === "refund" && decision === "approved") throw new Error("The payment service didn't answer. No refund was sent."); }} />
        {!still && (
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <Button size="sm" variant="secondary" onClick={() => setList((l) => [...l, { ...late, id: `late${l.length}`, at: Date.now() }])}>An agent asks for something</Button>
            <Button size="sm" variant="secondary" onClick={() => setList((l) => { const next = l.find((g) => g.status === "pending"); return l.map((g) => (g === next ? { ...g, status: "approved", decidedBy: "Mara", decidedAt: Date.now() } : g)); })}>Mara answers the oldest</Button>
          </div>
        )}
      </div>
      <div><Label>Changed before it was approved</Label><Decided now={now} /></div>
      <div><Label>Far too many, and very long</Label><ApprovalGates gates={long} now={now} limit={2} onDecide={() => {}} /></div>
      <div><Label>On its way</Label><ApprovalGates gates={[]} loading /></div>
      <div><Label>Nothing yet</Label><ApprovalGates gates={[]} /></div>
    </Stack>
  );
}

/** One that was edited, opened to look it up */
const Decided = ({ now }: { now?: number }) => (
  <div ref={(el) => { const row = el?.querySelector<HTMLElement>("li [aria-expanded]"); if (row?.ariaExpanded === "false") row.click(); }}>
    <ApprovalGates
      gates={[gates[4]]} now={now}
      defaultDecisions={{ note: { status: "approved", at: start - MIN / 2, by: "you", edits: { input: "Coupon totals are right again. Until this morning, some orders with a coupon were charged one cent too much. Everyone affected gets it back by Friday." } } }}
    />
  </div>
);
