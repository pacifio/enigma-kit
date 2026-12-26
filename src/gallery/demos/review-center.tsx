import { useState } from "react";
import { Button } from "@/components/ui/button-clean";
import { ReviewCenter, type Reviewed, type ReviewItem } from "@/components/ui/review-center";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const support = { id: "support", name: "Support agent", color: "var(--ds-agent-3)" };
const coder = { id: "coder", name: "Coder", color: "var(--ds-agent-4)" };
const billing = { id: "billing", name: "Billing agent", color: "var(--ds-agent-1)" };
const start = Date.now();
const MIN = 60_000;
const items: ReviewItem[] = [
  {
    id: "refund", title: "refund order 4821", agent: support, risk: "high", type: "Refund", confidence: 0.62, at: start - 41 * MIN, reason: "The blender arrived cracked. Damaged items are covered for 30 days",
    fields: [{ label: "Amount", value: [{ text: "$184.00", note: "This includes $20 for express shipping. The policy doesn't say if that is paid back.", source: "Refund policy, section 4" }] }, { label: "Goes to", value: "The card ending in 4410" }],
    bodyLabel: "Reply to the customer",
    body: ["Hi,\n\nI'm sorry the blender arrived cracked. You get the full amount back, and ", { text: "you don't have to send it in", note: "Usual for damaged glass, but I found no rule for orders above $150." }, ".\n\nThe money is on your card in about 5 days."],
  },
  { id: "delete", title: "delete 1,204 accounts that were never used", agent: billing, risk: "high", type: "Clean-up", confidence: 0.91, at: start - 26 * MIN, reason: "Created more than two years ago, without a login since", fields: [{ label: "Created", value: "before 26 December 2024" }, { label: "Kept", value: "38 accounts with an invoice" }] },
  {
    id: "round", title: "round the coupon once, at the end", agent: coder, risk: "medium", type: "Code change", confidence: 0.88, at: start - 18 * MIN, reason: "Customers with a coupon pay a cent too much",
    files: [{ path: "src/cart/total.ts", before: "const lines = items.map((i) => round(i.price * i.count));\nreturn round(sum(lines) * (1 - coupon));", after: "const lines = items.map((i) => i.price * i.count);\nreturn round(sum(lines) * (1 - coupon));" }, { path: "src/cart/cart.test.ts", before: "expect(total(cart, 0.2)).toBe(41.61);", after: "expect(total(cart, 0.2)).toBe(41.60);" }],
  },
  { id: "remind", title: "remind 14 customers of an open invoice", agent: billing, risk: "medium", type: "Email", confidence: 0.58, at: start - 9 * MIN, reason: "Due for more than two weeks", bodyLabel: "Message", body: ["Your invoice ", { text: "from November", note: "Two of the 14 are from October." }, " is still open. If you have paid it in the last days, please ignore this message."] },
  { id: "tag", title: "tag 62 tickets as “coupon”", agent: support, risk: "low", type: "Tickets", confidence: 0.97, at: start - 6 * MIN, reason: "So that everyone affected can be told when it is fixed", fields: [{ label: "Tickets", value: "62, all from the last 3 days" }] },
  { id: "close", title: "close 9 tickets without an answer for 30 days", agent: support, risk: "low", type: "Tickets", confidence: 0.94, at: start - 2 * MIN, fields: [{ label: "Note", value: "Closed for now. Write to us and it opens again." }] },
];
const decided: Reviewed[] = [
  { item: { ...items[5], id: "d1", title: "answer 3 questions about delivery" }, decision: "approved", at: start - 12 * MIN },
  { item: { ...items[3], id: "d2", title: "offer 20% to a customer who wants to leave", type: "Email", body: "We would hate to see you go. Stay, and the next three months are 20% cheaper." }, decision: "denied", reason: "Not allowed", at: start - 7 * MIN },
  { item: { ...items[3], id: "d3", title: "tell 11 customers about the refund", reason: "They paid one cent too much with a coupon", bodyLabel: "Message", body: "You get one cent back today." }, decision: "approved", edits: { body: "We charged you one cent too much. You get it back today." }, at: start - 4 * MIN },
];
const many: ReviewItem[] = Array.from({ length: 240 }, (_, i) => ({ ...items[3 + (i % 3)], id: `m${i}`, risk: i < 3 ? "high" : i < 90 ? "medium" : "low", title: i ? items[3 + (i % 3)].title : "move the Grundstücksverkehrsgenehmigungszuständigkeitsübertragungsverordnung folder and the 14,200 documents in it to the archive in Frankfurt", at: start - (4000 - i * 16) * MIN }));

export default function Demo({ still }: { still?: boolean }) {
  const [list, setList] = useState(items);
  const now = still ? start : undefined;
  const save = async (r: Reviewed) => { await wait(900); if (r.item.id === "refund" && r.decision === "approved") throw new Error("The payment service didn't answer. Nothing was refunded."); };
  return (
    <Stack width={780} gap={28}>
      <div>
        <ReviewCenter items={list} now={now} waitLimit={30 * MIN} onDecide={save} onUndo={() => wait(300)} />
        {!still && <div style={{ marginTop: 12 }}><Button size="sm" variant="secondary" onClick={() => setList((l) => [...l, { ...items[0], id: `n${l.length}`, title: `refund order ${4800 + l.length}`, at: Date.now() }])}>An agent asks for something</Button></div>}
      </div>
      <div><Label>What was decided, with its undo</Label><ReviewCenter items={items} now={now} defaultReviewed={decided} defaultFilter="decided" onDecide={save} onUndo={() => wait(300)} /></div>
      <div><Label>Far too many, and very long</Label><ReviewCenter items={many} now={now} onDecide={() => {}} onUndo={() => {}} /></div>
      <div><Label>On its way</Label><ReviewCenter items={[]} loading /></div>
      <div style={{ "--review-height": "180px" } as React.CSSProperties}><Label>Nothing yet</Label><ReviewCenter items={[]} /></div>
    </Stack>
  );
}
