import { useState } from "react";
import { AgentIncidentCard, type IncidentChange } from "@/components/ui/agent-incident-card";
import { Stack, Text } from "../kit";

const MIN = 60_000;
const at = (h: number, m = 0) => new Date(2026, 0, 14, h, m).getTime();
const now = at(14, 48);
// Every five minutes: calm since ten, wrong from 14:24
const calm = [2, 1.6, 2.4, 2, 1.2, 2.2, 2.8, 1.8, 2, 2.4, 1.6, 2, 2.2, 1.4, 2.6, 2];
const series = (from: number, tail: number[]) => [...Array.from({ length: 29 }, (_, i) => calm[(i * 7) % calm.length]), ...tail].map((v, i) => ({ time: from + i * 5 * MIN, value: v / 100 }));
const rising = series(at(12), [4, 11, 23, 31, 34]);
const changes: IncidentChange[] = [{ id: "tool", time: at(12, 40), label: "Refund tool 2.3" }, { id: "v14", time: at(14, 21), label: "Prompt v14" }];
const agent = { id: "support", name: "Support agent", color: "var(--ds-agent-1)" };
const runs = [
  { id: "4821", label: "Refund order 4821", error: "Amount is missing" },
  { id: "4826", label: "Refund order 4826", error: "Amount is missing" },
  { id: "4830", label: "Refund two items of order 4830 and send a new label to the customer", error: "The refund tool answered with 422: amount must be a number" },
  { id: "4831", label: "Refund order 4831", error: "Amount is missing" },
];
const base = { title: "Refunds are failing", agent, points: rising, usual: 0.02, startedAt: at(14, 23), now, changes, affected: 41, total: 380, runs, action: { label: "Roll back to v13", busy: "Rolling back", done: "Rolled back to v13" } };
const wait = (ms: number, error?: string) => new Promise((yes, no) => setTimeout(() => (error ? no(new Error(error)) : yes(null)), ms));

export default function Demo({ still }: { still?: boolean }) {
  const [said, setSaid] = useState("The second card's rollback fails once.");
  const [tries, setTries] = useState(0);
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={440}>
      <AgentIncidentCard {...base} defaultOpen defaultIndex={still ? 31 : null} onViewRuns={() => setSaid("Opened the 41 failed runs.")} onAction={() => wait(1600)} />
      <AgentIncidentCard {...base} title="Replies take the wrong tone" agent={{ id: "writer", name: "Writer", color: "var(--ds-agent-3)" }} affected={3} total={undefined} runs={runs.slice(0, 1)} onAction={() => { setTries(tries + 1); return wait(1200, tries ? undefined : "Prompt v13 was deleted last week. Restore it or pick another version."); }} />
      <AgentIncidentCard {...base} status="recovering" points={series(at(12, 25), [6, 24, 33, 31, 17, 8])} startedAt={at(14, 46)} changes={[{ id: "v14", time: at(14, 40), label: "Prompt v14" }, { id: "fix", time: at(15, 6), label: "Back to v13", kind: "fix" }]} now={at(15, 20)} title="Refunds are failing again, this time only for orders that were paid with two different cards" />
      <AgentIncidentCard {...base} status="resolved" points={series(at(9), [18, 27, 12, 3, 2, 2.2])} startedAt={at(11, 23)} endedAt={at(11, 40)} changes={undefined} title="Search found nothing" agent={{ id: "scout", name: "Scout", color: "var(--ds-agent-2)" }} affected={12} />
      <AgentIncidentCard title="Tests time out" agent={{ id: "tester", name: "Tester", color: "var(--ds-agent-5)" }} points={[]} loading />
      <AgentIncidentCard title="Drafts are empty" agent={{ id: "writer", name: "Writer", color: "var(--ds-agent-3)" }} points={failed ? [] : rising} usual={0.02} startedAt={at(14, 23)} now={now} error={failed ? "The numbers couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      <Text muted>{said}</Text>
    </Stack>
  );
}
