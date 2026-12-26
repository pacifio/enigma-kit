import { useEffect, useState } from "react";
import { AgentActivityLog, type LogAgent, type LogEntry } from "@/components/ui/agent-activity-log";
import { Label, Stack } from "../kit";
import { agents as team } from "../sample-run";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const NOW = Date.UTC(2026, 11, 11, 14, 30);
const ago = (min: number) => NOW - min * 60_000;
const agents: LogAgent[] = [...team, { id: "mara", name: "Mara", person: true }];

const running: LogEntry[] = [
  { id: "1", agentId: "mara", text: "asked for a fix", quote: "Customers with a coupon pay a cent too much. Can this be out before the weekend?", at: ago(24) },
  { id: "2", agentId: "lead", text: "read the bug report and planned four steps", at: ago(23) },
  { id: "3", agentId: "scout", thread: "scout", text: "searched the code for", object: { label: "applyCoupon" }, after: "11 matches", at: ago(22) },
  { id: "4", agentId: "scout", thread: "scout", text: "ran the cart suite in", object: { label: "src/cart" }, after: "47 of 48", at: ago(20) },
  { id: "5", agentId: "lead", text: "took over the cause: every item is rounded, then the sum again", merges: ["scout"], at: ago(18) },
  { id: "6", agentId: "coder", thread: "coder", text: "changed", object: { label: "src/cart/total.ts" }, after: "+6 −9", at: ago(16) },
  { id: "7", agentId: "tester", thread: "tester", text: "ran the cart suite", status: "failed", error: "cart.test.ts:88 expected 41.60, received 41.61", at: ago(12) },
  { id: "8", agentId: "coder", thread: "coder", text: "is moving the rounding to the end of", object: { label: "src/cart/total.ts" }, status: "running", at: ago(1) },
  { id: "9", agentId: "lead", text: "wants to merge", object: { label: "#482", href: "https://example.com/pull/482" }, quote: "Rounds the coupon once, at the end. Nobody is charged again.", status: "waiting", action: "Merge", at: ago(0) },
];
const over: LogEntry[] = [
  { id: "a", agentId: "lead", text: "split the release note into two parts", at: ago(190) },
  { id: "b", agentId: "writer", thread: "note", text: "drafted", object: { label: "release-418.md" }, after: "+14", at: ago(180) },
  { id: "c", agentId: "lead", text: "took over the draft", merges: ["note"], at: ago(170) },
  { id: "d", agentId: "scout", thread: "check", text: "compared every number with", object: { label: "changes.csv" }, at: ago(160) },
  { id: "e", agentId: "lead", text: "took over the corrections", merges: ["check"], at: ago(150) },
  { id: "f", agentId: "lead", text: "asked to send it to 3,812 people", status: "stopped", answer: "denied", at: ago(140) },
  { id: "g", agentId: "lead", text: "published it on the status page instead", at: ago(120) },
];
const STEPS: [string, string, string][] = [["scout", "read", "src/cart/coupon.ts"], ["scout", "searched for", "roundToCent"], ["coder", "changed", "src/cart/total.ts"], ["tester", "ran", "cart.test.ts"], ["writer", "added a line to", "CHANGELOG.md"]];
const step = (i: number): LogEntry => ({ id: `s${i}`, agentId: STEPS[i % 5][0], text: STEPS[i % 5][1], object: { label: STEPS[i % 5][2] }, at: ago(60) + i * 60_000 });

function Asking() {
  const [entries, setEntries] = useState(running);
  return (
    <AgentActivityLog
      task="Fix the checkout total" entries={entries} agents={agents} now={NOW} maxHeight={560}
      onAnswer={(e, answer) => wait(500).then(() => setEntries((all) => all.map((x) => (x.id === e.id ? { ...x, status: answer === "approved" ? "done" : "stopped", answer } : x))))}
    />
  );
}
/** New steps keep coming: scroll up or point at it, and it stands still */
function Growing({ still }: { still?: boolean }) {
  const [count, setCount] = useState(30);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setCount((n) => (n < 60 ? n + 1 : n)), 2500);
    return () => clearInterval(id);
  }, [still]);
  return <AgentActivityLog title="Nightly check" status="running" entries={Array.from({ length: count }, (_, i) => step(i))} agents={agents} now={NOW} limit={20} maxHeight={200} />;
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={560}>
      <Asking />
      <AgentActivityLog title="Release note" entries={over} agents={agents} now={NOW} />
      <Growing still={still} />
      <AgentActivityLog
        title="Payments" agents={agents} now={NOW} onAnswer={() => wait(500).then(() => { throw new Error("The run has ended. Start it again to answer."); })}
        entries={[{ id: "p", agentId: "coder", text: "wants to change the account that receives every payment made in Swiss francs, euros and British pounds from next month on, in", object: { label: "config/payments/accounts-by-currency-and-country.production.yaml" }, status: "waiting", at: ago(4) }]}
      />
      <Label>Loading, and nothing yet</Label>
      <AgentActivityLog entries={[]} agents={agents} loading />
      <AgentActivityLog entries={[]} agents={agents} />
    </Stack>
  );
}
