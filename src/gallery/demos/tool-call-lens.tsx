import { useState } from "react";
import { ToolCallLens, type LensCall } from "@/components/ui/tool-call-lens";
import { Stack } from "../kit";
import { agents } from "../sample-run";

const HOUR = 3_600_000;
const tools: [name: string, share: number, usual: number][] = [["read_file", 0.4, 120], ["search_code", 0.27, 310], ["run_tests", 0.14, 900], ["edit_file", 0.1, 180], ["send_message", 0.06, 260], ["list_branches", 0.03, 90]];
/** The same numbers every time */
const chance = (i: number, k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
/** Calls over some hours. Between 40% and 52% of the way the search service is limited */
const make = (n: number, hours: number): LensCall[] => Array.from({ length: n }, (_, i) => {
  const at = (i + chance(i, 1)) / n;
  const storm = at > 0.4 && at < 0.52;
  let roll = chance(i, 2);
  const [name, , usual] = tools.find(([, share]) => (roll -= share) < 0) ?? tools[0];
  const hit = storm && (name === "search_code" || name === "send_message");
  const took = usual * (0.5 + chance(i, 3) * 1.1 + (chance(i, 4) > 0.97 ? 3 : 0)) * (hit ? 7 : storm ? 1.6 : 1);
  return { id: `c${i}`, name, start: at * hours * HOUR, end: at * hours * HOUR + took, status: (hit && chance(i, 5) > 0.5) || chance(i, 6) > 0.988 ? "failed" : "done" };
});
const day = make(620, 24);
const week = make(3400, 168);
const midnight = new Date(2026, 11, 21).getTime();
const scout = agents[1];
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo() {
  const [period, setPeriod] = useState("24h");
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={720}>
      <ToolCallLens
        title="Scout's tool calls" agent={scout} calls={period === "24h" ? day : week} startedAt={midnight} since={0} until={(period === "24h" ? 24 : 168) * HOUR} slowAfter={2000} defaultWindow={{ from: 9.4 * HOUR, to: 12.8 * HOUR }}
        periods={[{ id: "24h", label: "Day" }, { id: "7d", label: "Week" }]} period={period} onPeriodChange={setPeriod}
        notes={[{ from: 9.6 * HOUR, to: 12.5 * HOUR, text: "The search service answered with “too many requests” from 9:40 AM on. Each search was tried three times, half of them gave up. Everything else was only a little slower." }]}
      />
      <ToolCallLens title="One week, 3,400 calls" calls={week} startedAt={midnight} since={0} until={168 * HOUR} slowAfter={2000} />
      <div style={half}>
        <ToolCallLens title="A run of two minutes" calls={[{ id: "a", name: "look_up_every_customer_that_was_charged_twice", start: 0, end: 700, status: "done" }, { id: "b", name: "run_tests", start: 47_600, end: 55_300, status: "failed" }, { id: "c", name: "run_tests", start: 60_600, end: 76_800, status: "done" }, { id: "d", name: "merge_pull_request", start: 118_000, status: "running" }]} height={120} />
        <ToolCallLens title="Archivist" calls={[]} height={120} />
        <ToolCallLens title="Tester" calls={[]} height={120} loading />
        <ToolCallLens title="Writer" calls={failed ? [] : day.slice(0, 40)} height={120} error={failed ? "The calls couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
