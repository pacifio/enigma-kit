import { useEffect, useState } from "react";
import { ParallelAttempts, type Attempt } from "@/components/ui/parallel-attempts";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const start = Date.now();
const S = 1000;
const TASK = "Fix the checkout test that fails now and then";
const tries: (Attempt & { from: number; to: number; at: number })[] = [
  { id: "wait", title: "Wait for the payment to settle", model: "Small", status: "failed", from: 0, to: 34, at: 0.55, cost: 0.06, step: "Running the suite", error: "The test server ran out of memory after 11 of 20 runs. It starts again by itself in a few minutes." },
  { id: "retry", title: "Retry with a growing pause", model: "Large", status: "done", from: 0, to: 58, at: 1, cost: 0.31, step: "Writing the change", score: 82, note: "17 of 20 runs pass" },
  { id: "mock", title: "Answer payments from a file", model: "Medium", status: "done", from: 0, to: 71, at: 1, cost: 0.18, step: "Recording the answers", score: 96, note: "20 of 20 runs pass" },
  { id: "order", title: "Run the two tests one after the other", model: "Large", status: "done", from: 4, to: 88, at: 1, cost: 0.27, step: "Looking for shared data", score: 90, note: "19 of 20 runs pass" },
];
/** The race as it stood after `t` seconds */
const raceAt = (t: number): Attempt[] => tries.map(({ from, to, at, ...a }) => {
  const share = Math.max(0, Math.min(1, (t - from) / (to - from)));
  if (t < from) return { id: a.id, title: a.title, model: a.model, status: "queued" };
  const base = { ...a, startedAt: start + from * S, cost: a.cost! * share, progress: share * at };
  return share < 1 ? { ...base, status: "running", score: undefined, note: undefined, error: undefined } : { ...base, endedAt: start + to * S };
});
const many: Attempt[] = Array.from({ length: 14 }, (_, i) => ({
  id: `v${i}`, title: i === 1 ? "Übergangsweise Zwischenspeicherung aller Zahlungsbestätigungen in einer eigenen Datenbanktabelle" : `Prompt version ${i + 1}`, model: "Small", status: "done", score: i === 9 ? 91 : 60 + ((i * 7) % 28),
  note: i === 1 ? "14 of 20 runs pass, and the other six fail in a place that has nothing to do with this change" : `${12 + (i % 7)} of 20 runs pass`, startedAt: start, endedAt: start + (30 + i) * S, cost: i === 4 ? undefined : 0.02 + i * 0.003,
}));

export default function Demo({ still }: { still?: boolean }) {
  const [t, setT] = useState(64);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setT((n) => (n >= 130 ? 0 : n + 1)), 300);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack width={560} gap={12}>
      <Label>Racing</Label>
      <ParallelAttempts key={t < 1 ? "again" : "race"} task={TASK} attempts={raceAt(t)} now={start + t * S} onUse={() => wait(700)} />
      <Label>Over. The best one is picked, and any other can be</Label>
      <ParallelAttempts task={TASK} attempts={raceAt(100)} now={start} onUse={() => wait(700)} />
      <Label>In use, against the score</Label>
      <ParallelAttempts task={TASK} attempts={raceAt(100)} now={start} defaultUsed="order" onUse={() => wait(700)} />
      <Label>None worked</Label>
      <ParallelAttempts task={TASK} attempts={raceAt(100).slice(0, 1)} now={start} onUse={() => wait(700)} />
      <Label>Many, long, and one without a price. Using one fails here</Label>
      <ParallelAttempts task="Find the prompt that explains a refund best" attempts={many} now={start} limit={4} onUse={async () => { await wait(700); throw new Error("Someone else changed the prompt a minute ago. Load it again, then use this one."); }} />
      <Label>Loading</Label>
      <ParallelAttempts task={TASK} attempts={[]} loading />
      <Label>Not started</Label>
      <ParallelAttempts task={TASK} attempts={[]} />
    </Stack>
  );
}
