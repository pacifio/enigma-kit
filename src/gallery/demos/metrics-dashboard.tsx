import { useState } from "react";
import { MetricsDashboard, type SalesExport, type SalesRow } from "@/blocks/metrics-dashboard";
import { addDays, plural, weekdayOf } from "@/kernel";
import { Label, Stack, Text } from "../kit";

/* The desk shop again, one row per day, channel and product. Everything on the page is added up from these */
const LAST = "2026-12-24";
const products = [["Standing desk", 420, 2.6], ["Office chair", 260, 4.2], ["Desk lamp", 58, 7], ["Monitor arm", 95, 3.1], ["Drawer unit", 140, 1.6], ["Footrest", 45, 2.2], ["Cable tray", 24, 3.4], ["Desk mat", 32, 2.9]] as const;
const channels = [["Web shop", 1], ["Marketplace", 0.52], ["Showroom", 0.31], ["Phone", 0.09]] as const;
const rows: SalesRow[] = Array.from({ length: 200 }, (_, back) => {
  const day = addDays(LAST, -back);
  const quiet = [0, 6].includes(weekdayOf(day));
  return channels.flatMap(([channel, size], c) => products.map(([product, price, usual], p): SalesRow => {
    const wave = 1 + 0.22 * Math.sin(back / 6 + c) + 0.16 * Math.sin(back * 1.7 + p) - back / 700;
    const orders = channel === "Showroom" && quiet ? 0 : Math.round(usual * size * wave * (quiet ? 0.7 : 1));
    return { day, channel, product, orders, revenue: orders * price, refunded: (back * 7 + p * 3 + c) % 29 === 0 && orders ? price : 0 };
  }));
}).flat();
const week = rows.filter((r) => r.day > addDays(LAST, -5) && r.product === "Standing desk" && r.channel === "Web shop");

export default function Demo() {
  const [file, setFile] = useState<SalesExport>();
  const [failed, setFailed] = useState(true);
  return (
    <Stack gap={28} width={780}>
      <MetricsDashboard title="Desk shop" rows={rows} onExport={async (view) => { await new Promise((ok) => setTimeout(ok, 700)); setFile(view); }} />
      <Text muted>{file ? `${file.fileName}, ${plural(file.points.length, "row")}: ${file.csv.split("\n")[0]}` : "Nothing exported yet"}</Text>
      <Label>Five days old, one product, one channel. There is nothing to compare with</Label>
      <MetricsDashboard rows={week} defaultRange="7d" onExport={() => Promise.reject(new Error("The file couldn't be written. The disk is full."))} />
      <Label>Loading for the first time, failed, and nothing sold yet</Label>
      <MetricsDashboard rows={[]} loading />
      <MetricsDashboard rows={failed ? [] : rows} error={failed ? "The sales couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      <MetricsDashboard title="New shop" rows={[]} ranges={[]} />
    </Stack>
  );
}
