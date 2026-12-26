import { RateLimitPlanner, type PlannedRun } from "@/components/ui/rate-limit-planner";
import { Label, Stack } from "../kit";

const H = 60;
const runs: PlannedRun[] = [
  { id: "inbox", name: "Sort the inbox", at: 7 * H + 30, peak: 38_000, rise: 30, hold: 30, halfLife: 45 },
  { id: "tests", name: "Nightly tests, second half", at: 9 * H, peak: 52_000, rise: 20, hold: 60, halfLife: 30 },
  { id: "refunds", name: "Check open refunds", at: 13 * H, peak: 64_000, rise: 45, hold: 45, halfLife: 60 },
  { id: "eu", name: "Recount EU orders", at: 13 * H + 45, peak: 72_000, rise: 60, hold: 30, halfLife: 60 },
  { id: "digest", name: "Write the daily digest", at: 14 * H + 30, peak: 30_000, rise: 20, hold: 10, halfLife: 25 },
];
const many: PlannedRun[] = Array.from({ length: 24 }, (_, i) => ({ id: `m${i}`, name: i === 1 ? "Kundenstammdatenabgleich with the old shop, all of 2019 to 2024" : `Import part ${i + 1}`, at: ((8 * H + i * 35) % 1440), peak: 14_000 + ((i * 37) % 5) * 5000, rise: 20, hold: (i % 4) * 20, halfLife: 40 }));

export default function Demo() {
  return (
    <Stack width={760}>
      <RateLimitPlanner defaultRuns={runs} limit={120_000} />
      <Label>Today at 1:20 PM: what has started stays</Label>
      <RateLimitPlanner title="Today" defaultRuns={runs.map((r) => (r.id === "eu" ? { ...r, at: 16 * H + 30 } : r))} limit={120_000} now={13 * H + 20} />
      <Label>Too much for one day, however it is spread</Label>
      <RateLimitPlanner title="Move the old orders" defaultRuns={[0, 1, 2, 3].map((i) => ({ id: `big${i}`, name: `Move ${2019 + i}`, at: (8 + i * 3) * H, peak: 110_000 - i * 9000, rise: 60, hold: 300, halfLife: 90 }))} limit={120_000} />
      <Label>Far too many, only to read</Label>
      <RateLimitPlanner title="Import" runs={many} limit={120_000} rows={6} />
      <Label>One run, loading, and nothing planned</Label>
      <RateLimitPlanner title="Search index" defaultRuns={[{ id: "index", name: "Rebuild the index", at: 22 * H, peak: 60_000, rise: 30, hold: 60, halfLife: 40 }]} limit={120_000} />
      <RateLimitPlanner limit={120_000} loading />
      <RateLimitPlanner limit={120_000} />
    </Stack>
  );
}
