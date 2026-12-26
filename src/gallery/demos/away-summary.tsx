import { useState } from "react";
import type { InboxTask } from "@/components/ui/agent-inbox";
import { AwaySummary } from "@/components/ui/away-summary";
import { Label, Stack, Text } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const agent = { lead: { id: "lead", name: "Lead", color: "var(--ds-agent-1)" }, scout: { id: "scout", name: "Scout", color: "var(--ds-agent-2)" }, writer: { id: "writer", name: "Writer", color: "var(--ds-agent-3)" }, coder: { id: "coder", name: "Coder", color: "var(--ds-agent-4)" } };
const until = Date.UTC(2026, 4, 12, 14, 0);
const since = until - 134 * 60_000;
const tasks: InboxTask[] = [
  { id: "notes", title: "Release notes for 2.4", detail: "23 changes, sorted by what users notice", agent: agent.writer, status: "done", endedAt: until - 4e6 },
  { id: "merge", title: "Merge the checkout fix", detail: "Wants to merge #482 into main. All 48 tests pass", agent: agent.lead, status: "waiting" },
  { id: "sync", title: "Sync customer addresses from the old shop to the new one", error: "The old shop refused the login. Its key ran out yesterday.", agent: agent.scout, status: "failed", endedAt: until - 2e6 },
  { id: "types", title: "Tighten types in the cart", detail: "Changed 6 files, opened #485", agent: agent.coder, status: "done", endedAt: until - 5e6 },
  { id: "digest", title: "Weekly numbers", detail: "Sent to the team channel", agent: agent.writer, status: "done", endedAt: until - 6e6 },
  { id: "links", title: "Check the help pages for dead links", detail: "2 of 340 are dead", agent: agent.scout, status: "done", endedAt: until - 7e6 },
];

export default function Demo() {
  const [list, setList] = useState(tasks);
  const [open, setOpen] = useState(true);
  return (
    <Stack width={520} gap={12}>
      <Text muted>You: I'll be back after lunch. Keep going with the checkout.</Text>
      <AwaySummary
        tasks={list} since={since} until={until} open={open} onOpenChange={setOpen} onOpen={() => {}} onReview={(t) => setList((l) => l.map((x) => (x.id === t.id ? { ...x, status: "running", detail: "Merging #482 into main" } : x)))}
        onRetry={async () => { await wait(700); throw new Error("Still no access. Add a new key in Settings first."); }}
      />
      <Text>Lead: The fix is ready. I need your OK before I merge it.</Text>
      <Label>Seen</Label>
      <AwaySummary tasks={tasks} since={since} until={until} defaultOpen={false} onOpen={() => {}} />
      <Label>Loading</Label>
      <AwaySummary tasks={[]} since={since} until={until} loading />
      <Label>Nothing happened</Label>
      <AwaySummary tasks={[]} since={until - 25 * 60_000} until={until} />
    </Stack>
  );
}
