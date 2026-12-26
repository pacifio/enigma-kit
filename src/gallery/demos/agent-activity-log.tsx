import { File01Icon, GithubIcon, SlackIcon, SourceCodeIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { AgentActivityLog, type LogAgent, type LogEntry } from "@/components/ui/agent-activity-log";
import { Button } from "@/components/ui/button-clean";
import { prefersReducedMotion } from "@/kernel";
import { Label, Row, Stack } from "../kit";
import { agents as team } from "../sample-run";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const NOW = Date.UTC(2026, 11, 11, 14, 30);
const ago = (min: number) => NOW - min * 60_000;
const agents: LogAgent[] = [...team, { id: "mara", name: "Mara", person: true }];

const icon = (i: IconSvgElement) => <HugeiconsIcon icon={i} size={12} strokeWidth={1.75} />;
const [file, code, github, slack] = [icon(File01Icon), icon(SourceCodeIcon), icon(GithubIcon), icon(SlackIcon)];
const story: LogEntry[] = [
  { id: "1", group: "Find", agentId: "mara", text: "asked for a fix in", object: { label: "#shop-support", icon: slack }, quote: "Customers with a coupon pay a cent too much. Can this be out before the weekend?", at: ago(24) },
  { id: "2", group: "Find", agentId: "lead", text: "read the bug report and planned four steps", at: ago(23) },
  { id: "3", group: "Find", agentId: "scout", thread: "scout", text: "searched the code for", object: { label: "applyCoupon", icon: code }, after: "11 matches", at: ago(22) },
  { id: "4", group: "Find", agentId: "lead", text: "took over the cause: every item is rounded, then the sum again", merges: ["scout"], at: ago(18) },
  { id: "5", group: "Fix", agentId: "coder", thread: "coder", text: "changed", object: { label: "src/cart/total.ts", icon: file }, after: "+6 −9", at: ago(16) },
  { id: "6", group: "Fix", agentId: "tester", thread: "tester", text: "wrote a test in", object: { label: "cart.test.ts", icon: file }, after: "+22", at: ago(14) },
  { id: "7", group: "Fix", agentId: "lead", text: "started the release note", at: ago(13) },
  { id: "8", group: "Fix", agentId: "coder", thread: "coder", text: "left a note", quote: "Free shipping still rounds up. @mara wanted it that way in March, so I left it alone.", at: ago(11) },
  { id: "9", group: "Fix", agentId: "lead", text: "brought both into", object: { label: "#482", href: "https://example.com/pull/482", icon: github }, merges: ["coder", "tester"], at: ago(9) },
  { id: "10", group: "Check", agentId: "tester", text: "ran the cart suite", status: "failed", result: "1 of 48 failed", error: "cart.test.ts:88 expected 41.60, received 41.61", at: ago(7) },
  { id: "11", group: "Check", agentId: "coder", text: "moved the rounding to the end of", object: { label: "src/cart/total.ts", icon: file }, after: "+2 −1", at: ago(5) },
  { id: "12", group: "Check", agentId: "tester", text: "ran the cart suite again", result: "48 of 48 passed", at: ago(3) },
  { id: "13", group: "Ship", agentId: "lead", text: "wants to merge", object: { label: "#482", href: "https://example.com/pull/482", icon: github }, quote: "Rounds the coupon once, at the end. Nobody is charged again.", status: "waiting", action: "Merge", at: ago(1) },
];
const shipped: LogEntry = { id: "14", group: "Ship", agentId: "lead", text: "merged", object: { label: "#482", icon: github }, after: "into main", at: ago(0) };
/** Two branches at work, and one that failed and that nobody took over */
const running: LogEntry[] = [
  { id: "r1", agentId: "lead", text: "handed the import to three agents", at: ago(9) },
  { id: "r2", agentId: "scout", thread: "scout", text: "read", object: { label: "orders-2026.csv", icon: file }, after: "18,204 rows", at: ago(8) },
  { id: "r3", agentId: "tester", thread: "tester", text: "checked the addresses", status: "failed", result: "No access", error: "The address service answered 403 three times", at: ago(6) },
  { id: "r4", agentId: "coder", thread: "coder", text: "mapped the columns", at: ago(5) },
  { id: "r5", agentId: "scout", thread: "scout", text: "is looking for doubles in", object: { label: "orders-2026.csv", icon: file }, status: "running", at: ago(1) },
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

/** Told step by step: each entry works for a moment, then it is done. Point at the log and it waits */
function Story({ still }: { still?: boolean }) {
  const last = story.length * 2;
  const [tick, setTick] = useState(still || prefersReducedMotion() ? last : 7);
  const [answer, setAnswer] = useState<"approved" | "denied">();
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (tick >= last) return;
    const id = setTimeout(() => setTick((n) => n + 1), tick % 2 ? 1100 : 600);
    return () => clearTimeout(id);
  }, [tick, last]);
  const count = Math.ceil(tick / 2);
  const entries = story.slice(0, count).map((e, i): LogEntry => {
    if (e.status === "waiting") return answer ? { ...e, status: answer === "approved" ? "done" : "stopped", answer } : e;
    return i === count - 1 && tick % 2 ? { ...e, status: "running", result: undefined, error: undefined } : e;
  });
  return (
    <>
      <AgentActivityLog
        key={round} task="Fix the checkout total" status={answer ? undefined : tick < last ? "running" : "waiting"} agents={agents} maxHeight={still ? 900 : 440}
        entries={answer === "approved" ? [...entries, shipped] : entries} onAnswer={(_, a) => wait(500).then(() => setAnswer(a))}
      />
      {!still && <Row><Button size="sm" variant="secondary" onClick={() => { setAnswer(undefined); setTick(7); setRound((n) => n + 1); }}>Play again</Button></Row>}
    </>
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
  return <AgentActivityLog title="Nightly check" status="running" entries={Array.from({ length: count }, (_, i) => step(i))} agents={agents} limit={20} maxHeight={200} />;
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={560}>
      <Story still={still} />
      <AgentActivityLog title="Order import" entries={running} agents={agents} />
      <AgentActivityLog title="Release note" entries={over} agents={agents} time="ago" now={NOW} />
      <Growing still={still} />
      <AgentActivityLog
        title="Payments" agents={agents} onAnswer={() => wait(500).then(() => { throw new Error("The run has ended. Start it again to answer."); })}
        entries={[{ id: "p", agentId: "coder", text: "wants to change the account that receives every payment made in Swiss francs, euros and British pounds from next month on, in", object: { label: "config/payments/accounts-by-currency-and-country.production.yaml" }, status: "waiting", at: ago(4) }]}
      />
      <Label>Loading, and nothing yet</Label>
      <AgentActivityLog entries={[]} agents={agents} loading />
      <AgentActivityLog entries={[]} agents={agents} />
    </Stack>
  );
}
