import { useState } from "react";
import { AgentIssueStack, type AgentIssue } from "@/components/ui/agent-issue-stack";
import { Button } from "@/components/ui/button-clean";
import { Label, Stack, Text } from "../kit";
import { agents } from "../sample-run";

const [lead, scout, coder, tester, writer] = agents;
const start = Date.now();
const MIN = 60_000;
const issues: AgentIssue[] = [
  { id: "cent", kind: "bug", title: "Coupons charge a cent too much", text: "Each line is rounded before the coupon comes off. Coder rounds once at the end now and is running the suite.", ref: { kind: "pr", label: "#482" }, priority: "urgent", users: 11, at: start - 4 * MIN, agent: coder },
  { id: "export", kind: "feature", title: "Export invoices as a spreadsheet", text: "The accountants copy them by hand today. The table is there, the download is not.", ref: { kind: "branch", label: "feat/invoice-export" }, priority: "medium", diff: { add: 214, del: 12 }, at: start - 18 * MIN, agent: lead, status: "waiting" },
  { id: "flaky", kind: "bug", title: "The cart test fails one time in twenty", text: "It depends on the clock. Three tries to pin it down did not hold, so the test is still in the suite.", ref: { kind: "branch", label: "fix/cart-clock" }, priority: "high", at: start - 52 * MIN, agent: tester, status: "failed" },
  { id: "guide", kind: "docs", title: "Explain how two coupons add up", text: "Support answers this about nine times a day.", ref: { kind: "merged", label: "#471" }, priority: "low", diff: { add: 38, del: 4 }, at: start - 130 * MIN, agent: writer, status: "done" },
  { id: "node", kind: "upgrade", title: "Move the build to the new Node version", priority: "low", at: start - 300 * MIN },
];
const long: AgentIssue = {
  id: "long", kind: "upgrade", title: "Rechnungspositionszusammenfassungsberechnung throws when a customer has more than ninety discounts", text: "It only happens to customers who were moved over from the old shop, have never changed their address since and pay by invoice. The numbers on the invoice are right, but the page that shows them never finishes loading.",
  ref: { kind: "branch", label: "fix/rechnungspositionszusammenfassungsberechnung-discounts" }, priority: "high", users: 1_240_000, diff: { add: 12_400, del: 9800 }, at: start - 9 * MIN, agent: { ...scout, name: "Database agent for the accounting department" },
};
const many = Array.from({ length: 240 }, (_, i): AgentIssue => ({ ...issues[(i + 2) % 5], id: `m${i}` }));

export default function Demo({ still }: { still?: boolean }) {
  const [list, setList] = useState(issues);
  const [opened, setOpened] = useState("");
  const now = still ? start : undefined;
  return (
    <Stack width={400} gap={28}>
      <div>
        <AgentIssueStack issues={list} now={now} autoPlay={!still} onOpen={(i) => setOpened(i.title)} />
        {!still && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12 }}>
            <Button size="sm" variant="secondary" onClick={() => setList((l) => [{ ...long, id: `new${l.length}`, at: Date.now() }, ...l])}>Find another one</Button>
            {opened && <Text muted>Opened: {opened}</Text>}
          </div>
        )}
      </div>
      <div><Label>As a cycle, far too many</Label><AgentIssueStack variant="cycle" issues={many} now={now} autoPlay={!still} /></div>
      <div><Label>One, and very long</Label><AgentIssueStack issues={[long]} now={now} /></div>
      <div><Label>On its way</Label><AgentIssueStack issues={[]} loading /></div>
      <div><Label>Nothing yet</Label><AgentIssueStack issues={[]} /></div>
    </Stack>
  );
}
