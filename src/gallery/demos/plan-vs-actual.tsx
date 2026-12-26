import { useEffect, useState } from "react";
import { PlanVsActual, type PlanStep } from "@/components/ui/plan-vs-actual";
import type { RunStatus, Span } from "@/kernel";
import { Label, Stack } from "../kit";

const SEC = 1000;
const plan: PlanStep[] = [
  { id: "read", name: "Read the report", length: 40 * SEC },
  { id: "find", name: "Find where the cent comes from", length: 100 * SEC, dependsOn: ["read"] },
  { id: "fix", name: "Round once, at the end", length: 120 * SEC, dependsOn: ["find"] },
  { id: "note", name: "Draft the release note", length: 60 * SEC, dependsOn: ["find"] },
  { id: "test", name: "Run the cart suite", length: 90 * SEC, dependsOn: ["fix"] },
  { id: "merge", name: "Merge and tell the 3,812 people who paid a cent too much", length: 50 * SEC, dependsOn: ["test", "note"] },
];
/** What really happens: start, end, how it ends */
const real: Record<string, [number, number, RunStatus?]> = { read: [0, 32], find: [33, 290], fix: [291, 420], note: [292, 345], test: [421, 515], merge: [516, 560] };
const at = (now: number, times = real): Span[] => plan.flatMap((p) => {
  const [from, to, end = "done"] = times[p.id] ?? [Infinity, Infinity];
  return from * SEC > now ? [] : [{ id: p.id, agentId: "lead", kind: "agent" as const, name: p.name, start: from * SEC, end: to * SEC <= now ? to * SEC : undefined, status: to * SEC <= now ? end : ("running" as const), error: to * SEC <= now && end === "failed" ? "cart.test.ts:88 expected 41.60, received 41.61" : undefined }];
});

/** Plays at 8 times the speed, so that the finish can be seen moving away */
function Live({ still }: { still?: boolean }) {
  const [now, setNow] = useState(340 * SEC);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setNow((t) => (t > 590 * SEC ? 0 : t + 2 * SEC)), 250);
    return () => clearInterval(id);
  }, [still]);
  return <PlanVsActual plan={plan} run={{ spans: at(now), startedAt: 0, status: now >= 560 * SEC ? "done" : "running" }} now={Math.min(now, 560 * SEC)} onOpen={() => {}} />;
}

const long: PlanStep[] = Array.from({ length: 24 }, (_, i) => ({ id: `b${i}`, name: `Move batch ${i + 1}`, length: 300 * SEC, dependsOn: i > 1 ? [`b${i - 2}`] : [] }));
const longSpans: Span[] = long.slice(0, 17).map((p, i) => ({ id: p.id, agentId: "lead", kind: "tool", name: p.name, status: i > 14 ? (i === 16 ? "waiting" : "running") : "done", start: Math.floor(i / 2) * 310 * SEC, end: i > 14 ? undefined : (Math.floor(i / 2) * 310 + (i === 4 ? 420 : 300)) * SEC }));

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={760}>
      <Live still={still} />
      <Label>A step failed, so nobody can say when it finishes</Label>
      <PlanVsActual title="Second try" plan={plan} run={{ spans: at(300 * SEC, { read: [0, 38], find: [39, 128], fix: [129, 236], note: [262, 330], test: [237, 282, "failed"] }), startedAt: 0, status: "running" }} now={300 * SEC} />
      <Label>Finished early</Label>
      <PlanVsActual title="Nightly export" plan={[{ id: "a", name: "Export the orders", length: 1800 * SEC }]} run={{ status: "done", startedAt: 0, spans: [{ id: "a", agentId: "x", kind: "tool", name: "Export the orders", status: "done", start: 0, end: 1340 * SEC }] }} />
      <Label>Too many steps: whoever waits, runs or took too long stays</Label>
      <PlanVsActual title="Move the archive" plan={long} run={{ spans: longSpans, startedAt: 0, status: "waiting" }} now={2700 * SEC} limit={6} />
      <Label>Not started, loading, and no plan</Label>
      <PlanVsActual plan={plan.slice(0, 4)} run={{ spans: [], startedAt: 0, status: "queued" }} />
      <PlanVsActual plan={[]} run={{ spans: [], startedAt: 0, status: "queued" }} loading />
      <PlanVsActual plan={[]} run={{ spans: [], startedAt: 0, status: "queued" }} />
    </Stack>
  );
}
