import { RewindBranches, RewindBranchesReplay, type RewindAttempt } from "@/components/ui/rewind-branches";
import type { Span } from "@/kernel";
import { Label, Stack } from "../kit";

const S = 1000;
const step = (id: string, name: string, from: number, to: number | undefined, more: Partial<Span> = {}): RewindAttempt["steps"][number] => ({ id, name, kind: "tool", status: to === undefined ? "running" : "done", start: from * S, end: to === undefined ? undefined : to * S, ...more });

/** Three attempts, the way they happened: 20s, back to 14, then back to 21, and so on */
const billing: RewindAttempt[] = [
  {
    id: "a1", name: "Attempt 1", result: { ok: false, label: "12 tests fail" },
    steps: [step("read", "Read schema", 0, 6, { tokensIn: 18_000 }), step("write", "Write migration", 6, 14, { tokensIn: 9000, tokensOut: 3000 }), step("drop", "Drop old table", 14, 20, { status: "failed", tokensIn: 7000, error: "12 tests still read from the old table" })],
    checkpoints: [{ id: "c0", title: "Schema read", at: 6 * S }, { id: "c1", title: "Migration written", at: 14 * S }],
  },
  {
    id: "a2", name: "Attempt 2", parentId: "a1", checkpointId: "c1", result: { ok: false, label: "Too slow" },
    steps: [step("fill", "Add backfill", 23, 30, { tokensIn: 8000 }), step("run", "Run it on a copy", 30, 41, { status: "failed", tokensIn: 4000, error: "Stopped after 40 minutes of real time. The limit is 10." })],
    checkpoints: [{ id: "c2", title: "Backfill added", at: 30 * S }],
  },
  {
    id: "a3", name: "Attempt 3", parentId: "a2", checkpointId: "c2", result: { ok: true, label: "Tests pass" },
    steps: [step("batch", "Do it in batches", 43, 49, { tokensIn: 6000 }), step("test", "Run the tests", 49, 56, { tokensIn: 12_000 }), step("drop2", "Drop old table", 56, 59, { tokensIn: 2000 })],
  },
];
const running: RewindAttempt[] = [
  billing[0],
  { id: "b2", name: "Zweiter Versuch mit Rückwärtskompatibilitätsprüfung", parentId: "a1", checkpointId: "c0", steps: [step("b21", "Read the callers", 25, 31), step("b22", "Can the old table stay for a week?", 31, undefined, { kind: "human", status: "waiting", detail: "Three services still read from it." })] },
];
/** Goes back to the same checkpoint again and again */
const many: RewindAttempt[] = Array.from({ length: 24 }, (_, i) => ({
  id: `m${i}`, name: `Attempt ${i + 1}`, ...(i && { parentId: "m0", checkpointId: "start" }),
  result: i === 23 ? { ok: true, label: "Found a price" } : { ok: false, label: i === 2 ? "The supplier's website asked for a customer number that nobody has" : "No price" },
  steps: i === 0 ? [step("m0a", "Open the site", 0, 5), step("m0b", "Search", 5, 14, { status: "failed" })] : [step(`m${i}a`, "Search", i * 20, i * 20 + 5 + ((i * 7) % 9), i === 23 ? {} : { status: "failed" })],
  checkpoints: i === 0 ? [{ id: "start", title: "Site is open", at: 5 * S }] : [],
}));

export default function Demo() {
  return (
    <Stack width={760}>
      <RewindBranchesReplay title="Move billing to the new API" attempts={billing} />
      <Label>Halfway through: back at the checkpoint, the first future is gone</Label>
      <RewindBranchesReplay title="Move billing to the new API" attempts={billing} defaultAt={34 * S} />
      <Label>The second attempt needs somebody</Label>
      <RewindBranches title="Remove the old table" attempts={running} now={44 * S} onOpen={() => {}} />
      <Label>24 attempts</Label>
      <RewindBranches title="Find the price of a spare part" attempts={many} limit={4} />
      <Label>One attempt, loading, and nothing yet</Label>
      <RewindBranches title="Rename a column" attempts={[{ id: "o", name: "Attempt 1", steps: [step("o1", "Rename it", 0, 5), step("o2", "Run the tests", 5, 9)] }]} />
      <RewindBranches title="Rename a column" attempts={[]} loading />
      <RewindBranches title="Rename a column" attempts={[]} />
    </Stack>
  );
}
