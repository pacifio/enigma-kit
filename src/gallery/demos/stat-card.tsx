import { MoreHorizontalIcon, RepeatIcon } from "@hugeicons/core-free-icons";
import { useState } from "react";
import { IconButton } from "@/components/ui/icon-button-clean";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { StatCard } from "@/components/ui/stat-card";
import { TrendChart } from "@/components/ui/trend-chart";
import { formatCost, formatDuration, formatPercent } from "@/kernel";
import { Label, Stack, Text } from "../kit";

const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const weeks = {
  now: { runs: 3240, runsUp: 0.124, cost: 211.4, costUp: 0.083, failed: 0.021, failedUp: -0.316, perDay: [512, 565, 498, 640, 612, 190, 223], costs: [36, 34, 29, 41, 48, 9, 14.4], fails: [4, 3, 3, 2, 2, 1, 1] },
  before: { runs: 2883, runsUp: 0, cost: 195.2, costUp: -0.041, failed: 0.0307, failedUp: 0.052, perDay: [456, 520, 498, 551, 505, 170, 183], costs: [32, 35, 31, 39, 37, 8, 13.2], fails: [3, 3, 4, 3, 4, 4, 5] },
};
const spark = (label: string, values: number[], format?: (n: number) => string) => <TrendChart label={label} variant="sparkline" labels={days} format={format} series={[{ label, values, color: "var(--ds-slate)" }]} />;
const wide = { display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };
const grid = { display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", alignItems: "start" };

export default function Demo() {
  const [week, setWeek] = useState<keyof typeof weeks>("now");
  const [picked, setPicked] = useState("runs");
  const [said, setSaid] = useState("Nothing pressed yet");
  const w = weeks[week];
  const compared = "vs the week before";
  return (
    <Stack width={720} gap={20}>
      <SegmentedControl aria-label="Week" options={[{ value: "now", label: "This week" }, { value: "before", label: "Last week" }]} value={week} onChange={setWeek} />
      <div style={grid}>
        <StatCard label="Runs" value={w.runs} change={w.runsUp} changeLabel={compared} chart={spark("Runs per day", w.perDay)} selected={picked === "runs"} onClick={() => setPicked("runs")} />
        <StatCard label="Cost" value={w.cost} format={formatCost} change={w.costUp} changeLabel={compared} lowerIsBetter chart={spark("Cost per day", w.costs, formatCost)} selected={picked === "cost"} onClick={() => setPicked("cost")} />
        <StatCard label="Failed runs" value={w.failed} format={(n) => formatPercent(n, 1)} change={w.failedUp} changeLabel={compared} lowerIsBetter chart={spark("Failed runs per day", w.fails, (n) => `${n}%`)} selected={picked === "failed"} onClick={() => setPicked("failed")} />
      </div>
      <Label>Loading, no data, failed. All as tall as the ones above</Label>
      <div style={grid}>
        <StatCard label="Runs" value={null} loading changeLabel={compared} chart={spark("Runs per day", [])} />
        <StatCard label="Runs by Archivist" value={null} change={null} chart={<TrendChart label="Runs per day" variant="sparkline" labels={[]} series={[]} emptyText="" />} />
        <StatCard label="Cost" value={195.2} format={formatCost} error="Not updated since 9:40" chart={spark("Cost per day", weeks.before.costs, formatCost)} action={<IconButton size="sm" icon={RepeatIcon} label="Load cost again" onClick={() => setSaid("Loading cost again")} />} />
      </div>
      <Label>A link with a menu, beside its chart, a number without a past, and long words</Label>
      <div style={wide}>
        <StatCard label="Time to a merged fix" value={1_104_000} format={formatDuration} change={-0.18} changeLabel="vs May" lowerIsBetter layout="inline" chart={spark("Time to a merged fix", [31, 29, 30, 26, 22, 20, 18], (n) => `${n}m`)} href="#stat-card" onClick={() => setSaid("Opened the detail page")} action={<IconButton size="sm" icon={MoreHorizontalIcon} label="More for time to a merged fix" onClick={() => setSaid("Opened the menu")} />} />
        <StatCard label="Busiest agent" value="Scout" />
        <StatCard label="Durchschnittliche Bearbeitungszeit je Kundenanfrage im Rechnungswesen" value={128_400_000} change={12.4} changeLabel="gegenüber dem gleichen Zeitraum des Vorjahres" />
      </div>
      <Text muted>{said}</Text>
    </Stack>
  );
}
