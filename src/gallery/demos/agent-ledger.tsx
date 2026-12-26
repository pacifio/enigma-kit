import { useState } from "react";
import { AgentLedger, type LedgerEntry } from "@/components/ui/agent-ledger";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lead = { id: "lead", name: "Lead", color: "var(--ds-agent-1)" };
const writer = { id: "writer", name: "Writer", color: "var(--ds-agent-3)" };
const coder = { id: "coder", name: "Coder", color: "var(--ds-agent-4)" };
const now = Date.now();
const MIN = 60_000;
const entries: LedgerEntry[] = [
  { id: "price", title: "Raised the price of the Pro plan", system: "Billing", change: ["$29 a month", "$34 a month"], agent: lead, at: now - 42 * MIN },
  { id: "deals", title: "Updated 212 renewals that are due before the end of the year", system: "Sales", change: ["$29 a seat", "$34 a seat"], agent: lead, at: now - 38 * MIN, dependsOn: ["price"] },
  { id: "page", title: "Changed the pricing page", system: "Website", detail: "3 blocks and the comparison table", agent: writer, at: now - 31 * MIN, dependsOn: ["price"] },
  { id: "email", title: "Emailed 3,812 customers", system: "Mail", detail: "The new price and when it starts", agent: writer, at: now - 24 * MIN, dependsOn: ["price"], reversible: false },
  { id: "round", title: "Rounded the coupon once, at the end", system: "Code", change: ["per item", "per order"], agent: coder, at: now - 6 * MIN },
  { id: "flag", title: "Turned on the new checkout", system: "Settings", change: ["10% of visitors", "everyone"], agent: coder, at: now - 2 * MIN, dependsOn: ["round"] },
];

export default function Demo({ still }: { still?: boolean }) {
  const [list, setList] = useState(entries);
  return (
    <Stack width={520} gap={12}>
      <AgentLedger entries={list} now={still ? now : undefined} defaultUndone={["flag"]} onUndo={() => wait(700)} onRedo={async (ids) => { await wait(700); if (ids.includes("flag")) throw new Error("The settings are locked by a release. Try again when it is out."); }} />
      {!still && <button type="button" onClick={() => setList((l) => [...l, { id: `n${l.length}`, title: "Closed 4 tickets about the coupon", system: "Support", agent: writer, at: Date.now() }])}>An agent changes something</button>}
      <Label>Before the click: what goes along, and what stays</Label>
      <Pressed />
      <Label>Loading</Label>
      <AgentLedger entries={[]} loading />
      <Label>Nothing yet</Label>
      <AgentLedger entries={[]} />
    </Stack>
  );
}

/** Opens the question about the price, as a press on Undo does */
const Pressed = () => (
  <div ref={(el) => { if (el && !el.querySelector("[aria-expanded=true]")) el.querySelector<HTMLElement>('[aria-label^="Undo 3"]')?.click(); }}>
    <AgentLedger entries={entries.slice(0, 4)} now={now} onUndo={() => wait(700)} onRedo={() => wait(700)} />
  </div>
);
