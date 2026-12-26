import { useState } from "react";
import { KpiBoard, type KpiBoardData, type KpiSeries } from "@/blocks/kpi-board";
import { addDays, countDays, formatCost, plural, weekdayOf, formatDollars, daysBefore, type Day } from "@/kernel";
import { Label, Stack, Text } from "../kit";

/* A small shop for desk furniture. Every number on the board is added up from these days, so the parts agree */
const LAST: Day = "2026-12-24";
const day = (back: number) => {
  const d = addDays(LAST, -back);
  const wave = 1 + 0.18 * Math.sin(back / 5) + 0.09 * Math.sin(back * 2.3) - back / 420;
  const quiet = [0, 6].includes(weekdayOf(d)) ? 0.62 : 1;
  const desks = Math.round(46 * wave * quiet);
  const chairs = Math.round(70 * wave * quiet * (1 + 0.1 * Math.cos(back / 3)));
  const lamps = Math.round(58 * quiet * (1 + 0.2 * Math.sin(back / 9)));
  return { desks: desks * 64, chairs: chairs * 38, lamps: lamps * 21, orders: desks + chairs + lamps, refunds: Math.round((desks + chairs) * (0.024 + 0.012 * Math.sin(back / 7))) * 38, stands: Math.round(lamps / 6) };
};
type Shop = ReturnType<typeof day>;
function data(days: number, step = 1): KpiBoardData {
  const period = { start: addDays(LAST, 1 - days), end: LAST };
  const back = countDays({ start: daysBefore(period).start, end: LAST }) - 1;
  const all = Array.from({ length: days * 2 }, (_, i) => day(back - i));
  const of = (read: (d: Shop) => number): KpiSeries => {
    const points = Array.from({ length: (days * 2) / step }, (_, i) => all.slice(i * step, (i + 1) * step).reduce((a, d) => a + read(d), 0));
    return { previous: points.slice(0, points.length / 2), values: points.slice(points.length / 2) };
  };
  const perOrder = (money: KpiSeries["values"], count: KpiSeries["values"]) => money.map((v, i) => v! / count[i]!);
  const sum = (v: KpiSeries["values"]) => v.reduce<number>((a, b) => a + b!, 0);
  const [income, orders] = [of((d) => d.desks + d.chairs + d.lamps), of((d) => d.orders)];
  // An average can't be added up, so it comes with its own total
  const basket: KpiSeries = { values: perOrder(income.values, orders.values), previous: perOrder(income.previous!, orders.previous!), total: sum(income.values) / sum(orders.values), previousTotal: sum(income.previous!) / sum(orders.previous!) };
  return { period, step, series: { basket, revenue: income, orders, refunds: of((d) => d.refunds), desks: of((d) => d.desks), chairs: of((d) => d.chairs), lamps: of((d) => d.lamps), stands: of((d) => d.stands) } };
}
const sets = { "7d": data(7), "30d": data(30), "13w": data(91, 7) };
const ranges = [{ id: "7d", label: "Last 7 days" }, { id: "30d", label: "Last 30 days" }, { id: "13w", label: "Last 13 weeks" }];
const revenue = { id: "revenue", label: "Revenue", format: formatCost, axisFormat: formatDollars };
const metrics = [{ id: "orders", label: "Orders", format: (n: number) => Math.round(n).toLocaleString("en-US") }, { id: "basket", label: "Average order", format: formatCost }, { id: "refunds", label: "Refunds", format: formatCost, lowerIsBetter: true }];
const segments = [{ id: "revenue", label: "All" }, { id: "desks", label: "Desks" }, { id: "chairs", label: "Chairs" }, { id: "lamps", label: "Lamps" }];
const stands = { id: "stands", label: "New: monitor stand", format: (n: number) => `${Math.round(n).toLocaleString("en-US")} sold`, axisFormat: (n: number) => String(n) };

// The till was offline for two days
const holes: KpiBoardData = { ...sets["7d"], series: { ...sets["7d"].series, revenue: { ...sets["7d"].series.revenue, values: sets["7d"].series.revenue.values.map((v, i) => (i === 2 || i === 3 ? null : v)) } } };
const long = "Umsatz mit höhenverstellbaren Schreibtischen einschließlich Lieferung und Montage";

export default function Demo({ still }: { still?: boolean }) {
  // 13 weeks take a moment, so the old numbers stay until then
  const [weeks, setWeeks] = useState<KpiBoardData>();
  const [failed, setFailed] = useState(true);
  const [said, setSaid] = useState("Nothing pressed yet");
  return (
    <Stack gap={28} width={780}>
      <KpiBoard
        title="Desk shop" metrics={metrics} overview={{ ...revenue, segments }} focus={{ ...stands, action: { label: "Open product", onClick: () => setSaid("Opened the monitor stand") } }}
        ranges={ranges} defaultRange="30d" data={{ "7d": sets["7d"], "30d": sets["30d"], "13w": weeks }} defaultIndex={still ? 17 : null}
        onRangeChange={(id) => { setSaid(`Showing ${ranges.find((r) => r.id === id)?.label.toLowerCase()}`); if (id === "13w") setTimeout(() => setWeeks(sets["13w"]), 1400); }}
        onSegmentChange={(id) => setSaid(`Chart shows ${id}`)}
      />
      <Text muted>{said}</Text>
      <Label>Loading for the first time</Label>
      <KpiBoard title="Desk shop" metrics={metrics} overview={{ ...revenue, segments }} focus={{ ...stands, action: { label: "Open product", onClick: () => setSaid("Opened the monitor stand") } }} ranges={ranges} data={{}} />
      <Label>The next range didn't load. The old numbers stay with their own days</Label>
      <Failing failed={failed} onRetry={() => setFailed(false)} />
      <Label>A new shop, and days without numbers with long names</Label>
      <KpiBoard metrics={metrics} overview={revenue} ranges={[]} defaultRange="new" data={{ new: { period: { start: "2026-12-18", end: LAST }, series: {} } }} />
      <KpiBoard metrics={[{ ...revenue, label: long }]} overview={{ ...revenue, label: long, segments: [...segments, { id: "stands", label: "Stands" }] }} ranges={[]} defaultRange="7d" data={{ "7d": holes }} focus={{ ...stands, label: plural(1, "stand") + " in every sixth order of lamps, on average" }} />
    </Stack>
  );
}

function Failing({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const [range, setRange] = useState("7d");
  return (
    <KpiBoard
      metrics={metrics} overview={revenue} ranges={ranges} range={range} onRangeChange={setRange} data={{ "7d": sets["7d"], "30d": failed ? undefined : sets["30d"], "13w": failed ? undefined : sets["13w"] }}
      error={failed ? "The last 30 days couldn't be loaded." : undefined} onRetry={() => { onRetry(); setRange("30d"); }}
    />
  );
}
