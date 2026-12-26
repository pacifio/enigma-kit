import { useState } from "react";
import { BreakdownChart, type BreakdownDimension, type BreakdownMeasure, type BreakdownRecord } from "@/components/ui/breakdown-chart";
import { formatCost } from "@/kernel";
import { Stack, Text } from "../kit";
import { agents } from "../sample-run";

const pick = <T,>(list: T[], i: number, by: number) => list[(i * by + ((i * i) % 7)) % list.length];
const runs: BreakdownRecord[] = Array.from({ length: 248 }, (_, i) => ({
  agent: pick(["Coder", "Scout", "Coder", "Tester", "Scout", "Writer", "Coder", "Lead"], i, 3),
  result: pick(["Done", "Done", "Done", "Needed you", "Done", "Failed", "Done", "Stopped"], i, 5),
  model: pick(["Large", "Small", "Small"], i, 1),
  tokens: 4000 + ((i * 7919) % 90) * 1000,
  // Two runs ended before anybody priced them
  cost: i === 40 || i === 41 ? undefined : 0.02 + ((i * 31) % 47) / 100,
}));
const dimensions: BreakdownDimension[] = [
  { key: "agent", label: "Agent", colors: Object.fromEntries(agents.map((a) => [a.name, a.color!])) },
  { key: "result", label: "Result", values: ["Done", "Needed you", "Stopped", "Failed"], colors: { Done: "var(--ds-green)", "Needed you": "var(--ds-orange)", Stopped: "var(--ds-slate)", Failed: "var(--ds-red)" } },
  { key: "model", label: "Model" },
];
const measures: BreakdownMeasure[] = [{ key: "runs", label: "Runs", unit: "runs" }, { key: "cost", label: "Cost", field: "cost", format: formatCost }, { key: "tokens", label: "Tokens", field: "tokens", unit: "tokens" }];
const tools = ["read_file", "search_code", "run_tests", "edit_file", "send_email", "list_branches", "read_calendar", "open_pull_request", "look_up_every_customer_that_was_charged_twice"];
const calls: BreakdownRecord[] = Array.from({ length: 900 }, (_, i) => ({ team: `Team ${1 + ((i * 7 + ((i * i) % 11)) % (i % 3 ? 23 : 9))}`, tool: tools[Math.floor(((i * 37) % 81) / 9) % (1 + (i % 9))] }));
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [said, setSaid] = useState("Change a picker and watch the bars. Click one to pick it.");
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={720}>
      <BreakdownChart title="Runs this week" records={runs} dimensions={dimensions} measures={measures} defaultIndex={still ? 2 : null} onPick={(s) => setSaid(`Picked ${s ?? "the rest"}.`)} />
      <Text muted>{said}</Text>
      <BreakdownChart title="Cost by result" records={runs} dimensions={dimensions} measures={measures} defaultView={{ measure: "cost", slice: "result", segment: null }} />
      <BreakdownChart title="Tool calls of 23 teams with nine tools" records={calls} dimensions={[{ key: "team", label: "Team" }, { key: "tool", label: "Tool" }]} measures={[{ key: "calls", label: "Calls", unit: "calls" }]} />
      <div style={half}>
        <BreakdownChart title="Archivist" records={[]} dimensions={dimensions} measures={measures} height={140} emptyText="No runs yet. They are counted here from the first one." />
        <BreakdownChart title="Writer" records={[]} dimensions={dimensions} measures={measures} height={140} loading />
        <BreakdownChart title="Scout" records={failed ? [] : runs.filter((r) => r.agent === "Scout")} dimensions={dimensions} measures={measures} defaultView={{ slice: "result", segment: "model" }} height={140} error={failed ? "The runs couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
