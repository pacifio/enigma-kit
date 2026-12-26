import { useState } from "react";
import { RunningNow, type RunningTask } from "@/components/ui/running-now";
import { Label, Row, Stack, Text } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const agent = { lead: { id: "lead", name: "Lead" }, scout: { id: "scout", name: "Scout" }, writer: { id: "writer", name: "Writer" }, coder: { id: "coder", name: "Coder" } };
const steps = (done: string[], now?: string, status: RunningTask["status"] = "running") => [...done.map((label, i) => ({ id: String(i), label })), ...(now ? [{ id: "now", label: now, status }] : [])];
const tasks: RunningTask[] = [
  { id: "notes", title: "Release notes for 2.4", agent: agent.writer, status: "running", startedAt: 3, total: 4, steps: steps(["Read 23 merged changes", "Sorted them"], "Writing two sentences per change") },
  { id: "merge", title: "Merge the checkout fix", detail: "Wants to merge #482 into main", agent: agent.lead, status: "waiting", startedAt: 1, total: 5, steps: steps(["Found the double rounding", "Changed total.ts", "Ran the cart suite"], "Merge", "waiting") },
  { id: "sync", title: "Sync customer addresses from the old shop to the new one", agent: agent.scout, status: "paused", startedAt: 2, total: 8, steps: steps(["Read 1,204 of 3,812 addresses"], "Matching names that are spelled differently in both shops", "paused") },
  { id: "digest", title: "Weekly numbers", detail: "Sent to the team channel", agent: agent.writer, status: "done", endedAt: 4 },
];
const one = (id: string, status: RunningTask["status"]): RunningTask => ({ id, title: "Weekly numbers", agent: agent.writer, status });

export default function Demo() {
  const [list, setList] = useState(tasks);
  const to = (id: string, status: RunningTask["status"]) => setList((l) => l.map((t) => (t.id === id ? { ...t, status } : t)));
  return (
    <Stack width={520} gap={16}>
      <Row gap={16}><Label>Quiet to loud</Label></Row>
      <Row gap={8}>
        <RunningNow align="start" tasks={[]} onOpen={() => {}} />
        <RunningNow align="start" tasks={[one("1", "paused"), one("2", "paused")]} onOpen={() => {}} />
        <RunningNow align="start" tasks={[one("1", "running"), one("2", "running"), one("3", "running")]} onOpen={() => {}} />
        <RunningNow align="start" tasks={[one("1", "running"), one("2", "failed")]} onOpen={() => {}} />
      </Row>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 320, alignContent: "start", flexWrap: "wrap" }}>
        <Text>Checkout</Text>
        <RunningNow
          defaultOpen tasks={list} onOpen={() => {}} onOpenAll={() => {}} onPause={async (t) => { await wait(500); to(t.id, "paused"); }}
          onResume={async (t) => { await wait(500); if (t.id === "sync") throw new Error("The old shop is closed for maintenance. Try again after 6 pm."); to(t.id, "running"); }}
        />
      </div>
    </Stack>
  );
}
