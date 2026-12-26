import { useState } from "react";
import { KpiChart } from "@/components/ui/kpi-chart";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { formatCost } from "@/kernel";
import { Stack } from "../kit";
import { agents } from "../sample-run";

const color = (name: string) => agents.find((a) => a.name === name)?.color;
const days = ["Mon 5", "Tue 6", "Wed 7", "Thu 8", "Fri 9", "Sat 10", "Sun 11"];
const weeks = {
  now: { value: 211.4, change: 0.083, labels: days, series: [
    { label: "Coder", color: color("Coder"), values: [14.2, 16.8, 12.1, 19.4, 24.6, 3.1, 6] },
    { label: "Scout", color: color("Scout"), values: [9.8, 8.1, 9.4, 11.2, 12.9, 4.4, 5.3] },
    // Nothing was recorded for two days
    { label: "Tester", color: color("Tester"), values: [6.1, 6.6, null, null, 11.8, 2.2, 2.9] },
  ] },
  before: { value: 195.2, change: -0.041, labels: ["Mon 29", "Tue 30", "Wed 31", "Thu 1", "Fri 2", "Sat 3", "Sun 4"], series: [
    { label: "Coder", color: color("Coder"), values: [12.2, 13.8, 15.1, 14.4, 17.6, 4.1, 5] },
    { label: "Scout", color: color("Scout"), values: [10.8, 11.1, 9.9, 12.2, 14.1, 3.4, 4.3] },
    { label: "Tester", color: color("Tester"), values: [5.1, 5.6, 8.4, 6.2, 9.8, 1.2, 1.9] },
  ] },
};
const tools = ["read_file", "search_code", "run_tests", "edit_file", "open_pull_request", "send_email", "list_branches", "read_calendar", "look_up_every_customer_that_was_charged_twice"];
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [week, setWeek] = useState<keyof typeof weeks>("now");
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={720}>
      <KpiChart
        title="Cost" format={formatCost} axisFormat={(n) => `$${n}`} changeLabel="vs the week before" lowerIsBetter {...weeks[week]} defaultIndex={still ? 4 : null}
        action={<SegmentedControl size="sm" aria-label="Week" options={[{ value: "now", label: "This week" }, { value: "before", label: "Last week" }]} value={week} onChange={setWeek} />}
        footer="Tester wasn't measured on Wednesday and Thursday."
      />
      <div style={half}>
        <KpiChart title="Tool calls" value={6480} change={0.124} changeLabel="vs last week" height={140} labels={days} series={tools.map((label, i) => ({ label, values: [5, 6, 5.4, 7, 8, 2, 2.4].map((v) => Math.round((v * 60) / (i + 1))) }))} max={5} />
        <KpiChart title="Runs that needed a person" value={0} change={-1} changeLabel="vs last week" lowerIsBetter height={140} labels={days} series={[{ label: "Runs", values: [0, 0, 0, 0, 0, 0, 0] }]} />
        <KpiChart title="Runs by Archivist" value={null} height={140} labels={[]} series={[]} emptyText="No runs yet. They show up here from the first day." />
        <KpiChart title="Runs" value={null} height={140} labels={[]} series={[]} loading />
        <KpiChart title="Runs" value={3240} change={0.124} changeLabel="vs last week" variant="area" height={140} labels={days} series={[{ label: "Runs", values: [512, 565, 498, 640, 612, 190, 223] }]} />
        <KpiChart title="Tokens" value={failed ? null : 1_240_000} height={140} labels={days} series={failed ? [] : [{ label: "Tokens", values: [210, 240, 190, 260, 280, 20, 40].map((v) => v * 1000) }]} error={failed ? "The numbers couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
