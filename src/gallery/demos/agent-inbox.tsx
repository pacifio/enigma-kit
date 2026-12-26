import { useState } from "react";
import { AgentInbox, type InboxTask } from "@/components/ui/agent-inbox";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const agent = { lead: { id: "lead", name: "Lead", color: "var(--ds-agent-1)" }, scout: { id: "scout", name: "Scout", color: "var(--ds-agent-2)" }, writer: { id: "writer", name: "Writer", color: "var(--ds-agent-3)" }, coder: { id: "coder", name: "Coder", color: "var(--ds-agent-4)" } };
const start = Date.now();
const tasks: InboxTask[] = [
  { id: "digest", title: "Weekly numbers", agent: agent.writer, status: "done", startedAt: start - 9e6, endedAt: start - 72e5 },
  { id: "notes", title: "Release notes for 2.4", agent: agent.writer, status: "running", startedAt: start - 80_000, steps: [{ id: "1", label: "Read 23 merged changes" }, { id: "2", label: "Sorting them by what users notice", status: "running" }] },
  { id: "merge", title: "Merge the checkout fix", detail: "All 48 tests pass. Rounds the coupon once, at the end", agent: agent.lead, status: "waiting", startedAt: start - 340_000, steps: [{ id: "1", label: "Found the double rounding" }, { id: "2", label: "Changed total.ts" }, { id: "3", label: "Ran the cart suite" }, { id: "4", label: "Wants to merge #482 into main", status: "waiting" }] },
  { id: "sync", title: "Sync customer addresses from the old shop to the new one", agent: agent.scout, status: "failed", startedAt: start - 26e5, endedAt: start - 24e5, error: "The old shop refused the login. Its key ran out yesterday.", steps: [{ id: "1", label: "Read 1,204 of 3,812 addresses" }, { id: "2", label: "Login refused", status: "failed" }] },
  { id: "types", title: "Tighten types in the cart", agent: agent.coder, status: "running", startedAt: start - 12_000 },
];

export default function Demo({ still }: { still?: boolean }) {
  const [list, setList] = useState(tasks);
  const to = (id: string, status: InboxTask["status"]) => setList((l) => l.map((t) => (t.id === id ? { ...t, status, startedAt: Date.now(), endedAt: status === "stopped" ? Date.now() : undefined } : t)));
  return (
    <Stack width={520} gap={24}>
      <AgentInbox
        tasks={list} now={still ? start : undefined} onOpen={() => {}} onApprove={async (t) => { await wait(700); to(t.id, "running"); }} onReject={(t) => to(t.id, "stopped")}
        onRetry={async (t) => { await wait(700); if (t.id === "sync") throw new Error("Still no access. Add a new key in Settings first."); to(t.id, "running"); }} onUndo={(t) => setList((l) => l.map((x) => (x.id === t.id ? tasks.find((y) => y.id === t.id)! : x)))}
      />
      <div><Label>Nothing yet</Label><AgentInbox tasks={[]} defaultView="you" /></div>
    </Stack>
  );
}
