import { useState } from "react";
import { TrendChart } from "@/components/ui/trend-chart";
import { formatCost } from "@/kernel";
import { Label, Stack } from "../kit";

const days = ["Mon 5", "Tue 6", "Wed 7", "Thu 8", "Fri 9", "Sat 10", "Sun 11", "Mon 12", "Tue 13", "Wed 14"];

export default function Demo({ still }: { still?: boolean }) {
  const [index, setIndex] = useState<number | null>(still ? 6 : null);
  return (
    <Stack width={620} gap={28}>
      <div><Label>Runs per day</Label><TrendChart label="Runs per day" variant="area" labels={days} index={index} onIndexChange={setIndex} series={[{ label: "This week", values: [412, 455, 398, 470, 612, 240, 190, 540, 588, 631] }, { label: "Week before", values: [356, 380, null, null, 402, 210, 180, 450, 470, 492], previous: true }]} /></div>
      <div><Label>Cost per day, moves with the chart above</Label><TrendChart label="Cost per day" variant="bar" height={140} format={formatCost} axisFormat={(v) => `$${v}`} labels={days} index={index} onIndexChange={setIndex} series={[{ label: "Cost", values: [21.4, 24.1, 19.9, 26.2, 38.8, 12.5, 9.7, 30.1, 33.4, 35.2], color: "var(--ds-purple)" }]} /></div>
      <div><Label>Answers without a correction, in percent</Label><TrendChart label="Answers without a correction" zero={false} height={140} format={(v) => `${v}%`} labels={days} series={[{ label: "Scout", values: [91, 92, 92, 94, 93, 95, 95, 96, 96, 97] }, { label: "Coder", values: [84, 85, 88, 87, 90, 91, 90, 93, 94, 94] }, { label: "Writer", values: [88, 87, 89, 90, 90, 92, 93, 93, 95, 94] }]} /></div>
      <div style={{ width: 120 }}><TrendChart label="Errors" variant="sparkline" labels={days} series={[{ label: "Errors", values: [4, 3, 5, 2, 2, 1, 1, 9, 2, 1], color: "var(--ds-red)" }]} /></div>
    </Stack>
  );
}
