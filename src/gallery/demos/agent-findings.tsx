import { useEffect, useState } from "react";
import { AgentFindings, type Finding, type FindingAgent } from "@/components/ui/agent-findings";
import { Label, Stack } from "../kit";

const start = Date.now();
const MIN = 60_000;
const AGENTS: (FindingAgent & { total: number; steps: string[] })[] = [
  { id: "scout", name: "Scout", total: 24, color: "var(--ds-agent-2)", steps: ["Reading the coupon rules", "Following a refund to the ledger", "Comparing both price lists"] },
  { id: "tester", name: "Tester", total: 40, color: "var(--ds-agent-5)", steps: ["Buying with an expired card", "Buying with two coupons", "Paying in yen"] },
  { id: "coder", name: "Coder", total: 16, color: "var(--ds-agent-4)", steps: ["Looking for old calls to round()", "Checking who writes to orders"] },
  { id: "writer", name: "Writer", total: 12, color: "var(--ds-agent-3)", steps: ["Reading every error message", "Checking the receipts"] },
];
const FOUND: (Omit<Finding, "id" | "at"> & { after: number })[] = [
  { after: 4, agentId: "scout", title: "A coupon is rounded per item, not per order", severity: "critical", location: "src/cart/total.ts:41" },
  { after: 9, agentId: "writer", title: "The receipt says VAT where the shop says tax", severity: "note", location: "emails/receipt.html:12" },
  { after: 13, agentId: "tester", title: "Two coupons at once go through without a warning", severity: "warning", location: "Checkout, step 2" },
  { after: 19, agentId: "scout", title: "Refunds over 30 days old skip the ledger", severity: "critical", location: "src/refunds/post.ts:88" },
  { after: 26, agentId: "tester", title: "Yen amounts show two decimals", severity: "warning", location: "Checkout, step 3" },
  { after: 31, agentId: "writer", title: "An error message still names the old payment provider", severity: "note", location: "src/pay/errors.ts:19" },
];

/** Where everyone stood after `t` checks. Coder finds nothing */
const agentsAt = (t: number): FindingAgent[] => AGENTS.map(({ steps, ...a }) => ({ ...a, done: Math.min(a.total, t), step: steps[Math.floor(t / 6) % steps.length] }));
const foundAt = (t: number): Finding[] => FOUND.filter((f) => f.after <= t).map(({ after, ...f }) => ({ ...f, id: `f${after}`, at: start - 14 * MIN + after * 0.5 * MIN }));

const many: FindingAgent[] = Array.from({ length: 9 }, (_, i) => ({ id: `a${i}`, name: i === 1 ? "Rechnungsprüfungsautomatisierung für Österreich" : `Checker ${i + 1}`, done: 12 + i * 3, total: 120, step: "Reading the invoices of the last quarter, one country after the other", ...(i === 2 ? { status: "failed" as const, error: "Lost access to the archive after 18 invoices" } : i === 3 ? { status: "waiting" as const, step: "Wants to read the payroll folder" } : i === 8 ? { status: "failed" as const } : {}) }));
const lots: Finding[] = Array.from({ length: 212 }, (_, i) => ({ id: `m${i}`, agentId: `a${i % 9}`, title: i === 211 ? "The invoice number appears twice, once with the old prefix and once with the new one, on 34 invoices" : `Invoice ${4100 + i} has no tax number`, severity: i % 7 === 0 ? "warning" : "note", location: i === 211 ? "Archive/2026/Q3/Austria/invoices-with-corrections-final.csv" : "Archive, Q3", at: start - (212 - i) * MIN }));

export default function Demo({ still }: { still?: boolean }) {
  const [t, setT] = useState(20);
  const [opened, setOpened] = useState<string | null>(null);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setT((n) => (n >= 56 ? 0 : n + 1)), 900);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack width={520} gap={12}>
      <Label>{opened ? `Opened: ${opened}` : "At work"}</Label>
      <AgentFindings key={t < 1 ? "again" : "run"} title="Checkout, before the release" agents={agentsAt(t)} findings={foundAt(t)} now={start} onOpen={(f) => setOpened(f.title)} />
      <Label>One agent alone. The feed keeps its height</Label>
      <AgentFindings title="Checkout, before the release" agents={agentsAt(40)} findings={foundAt(40)} now={start} defaultSelected="scout" onOpen={(f) => setOpened(f.title)} />
      <Label>Too many, too long, and some in trouble</Label>
      <AgentFindings title="Invoices of the third quarter" agents={many} findings={lots} now={start} onOpen={(f) => setOpened(f.title)} />
      <Label>Done, and nothing found</Label>
      <AgentFindings agents={agentsAt(40).slice(2, 3)} findings={[]} now={start} />
      <Label>Loading</Label>
      <AgentFindings agents={[]} findings={[]} loading />
      <Label>Not started</Label>
      <AgentFindings agents={[]} findings={[]} />
    </Stack>
  );
}
