import { useState } from "react";
import { AgentRecap, tasksOf, type RecapTask } from "@/components/ui/agent-recap";
import { sampleRun } from "../sample-run";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lead = { id: "lead", name: "Lead", color: "var(--ds-agent-1)" };
const scout = { id: "scout", name: "Scout", color: "var(--ds-agent-2)" };
const writer = { id: "writer", name: "Writer", color: "var(--ds-agent-3)" };
const coder = { id: "coder", name: "Coder", color: "var(--ds-agent-4)" };
const since = new Date(2026, 4, 11, 18, 20).getTime();
const until = new Date(2026, 4, 12, 8, 5).getTime();
const at = (hour: number, min = 0) => new Date(2026, 4, hour > 12 ? 11 : 12, hour, min).getTime();
const night: RecapTask[] = [
  { id: "merge", title: "Merge the checkout fix", detail: "All 48 tests pass", agent: lead, status: "waiting", at: at(2, 14), action: "Merge", did: "Merged" },
  { id: "refund", title: "Refund $240 to a customer", detail: "Over the limit of $200", agent: writer, status: "waiting", at: at(6, 40) },
  { id: "sync", title: "Sync customer addresses", error: "The old shop refused the login after 1,284 of 3,900 addresses", agent: scout, status: "failed", endedAt: at(3, 2) },
  { id: "tickets", title: "Answer the support tickets", detail: "38 answered, 2 left for you", agent: writer, status: "done", endedAt: at(19, 5) },
  { id: "notes", title: "Release notes for 2.4", detail: "23 changes", agent: writer, status: "done", endedAt: at(19, 40) },
  { id: "links", title: "Check the help pages for dead links", detail: "2 of 340 are dead", agent: scout, status: "done", endedAt: at(23, 30) },
  { id: "types", title: "Tighten types in the cart", detail: "6 files, #485 is open", agent: coder, status: "done", endedAt: at(2, 40) },
  { id: "digest", title: "Weekly numbers", detail: "Sent to the team channel", agent: writer, status: "done", endedAt: at(7, 0) },
];
const long = "Rechnungsprüfungsautomatisierung für alle Kundinnen und Kunden in Österreich und der Schweiz";
const wall: RecapTask[] = Array.from({ length: 240 }, (_, i) => ({
  id: `w${i}`, title: i === 5 ? long : `Invoice ${4100 + i}`, detail: i === 5 ? "Wants to send 212 letters by post, because these customers never gave an email address" : "Checked and filed", agent: [lead, scout, writer, coder][i % 4],
  status: i % 48 === 5 ? "waiting" : i % 60 === 7 ? "failed" : "done", at: i === 5 ? since + 60_000 : undefined, endedAt: since + (((i * 37) % 240) / 240) ** 1.5 * (until - since), error: "The archive didn't answer",
}));

export default function Demo() {
  const [tasks, setTasks] = useState(night);
  const say = (t: RecapTask, status: RecapTask["status"]) => setTasks((l) => l.map((x) => (x.id === t.id ? { ...x, status } : x)));
  const handlers = { onOpen: () => {}, onUndo: () => wait(500) };
  return (
    <Stack width={760} gap={12}>
      <AgentRecap tasks={tasks} since={since} until={until} now={until} {...handlers} onApprove={async (t) => { await wait(700); say(t, "running"); }} onUndo={async (t) => { await wait(500); say(t, "waiting"); }} onRetry={async () => { await wait(700); throw new Error("Still no access. Add a new key in Settings first."); }} />
      <Label>A wall of finished work, and a very long title</Label>
      <AgentRecap tasks={wall} since={since} until={until} now={until} {...handlers} onApprove={() => wait(700)} onRetry={() => wait(700)} />
      <Label>One run, one thing to do</Label>
      <AgentRecap title="Fix the checkout total" tasks={tasksOf(sampleRun(88_000)).slice(0, 1)} since={0} until={88_000} now={88_000} {...handlers} onApprove={() => wait(700)} />
      <Label>Only the curve, with a moment picked from outside</Label>
      <AgentRecap tasks={night} since={since} until={until} now={until} lanes={false} defaultCursor={at(2, 20)} />
      <Label>Loading</Label>
      <AgentRecap tasks={[]} since={since} until={until} now={until} loading />
      <Label>Nothing happened</Label>
      <AgentRecap tasks={[]} since={since} until={until} now={until} />
    </Stack>
  );
}
