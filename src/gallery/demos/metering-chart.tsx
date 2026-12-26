import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button-clean";
import { MeteringChart, type MeteringDay } from "@/components/ui/metering-chart";
import { addDays, formatCost } from "@/kernel";
import { Stack, Text } from "../kit";

const last = "2026-12-22";
const amounts = [1870, 2290, 2860, 2610, 2940, 1120, 980, 2480, 2730, 3010, 2890, 3240, 1310, 1090, 2790, 3120, 3380, 3050, 3460, 1420, 1240];
/** 21 days, two of them not recorded, and today with what came in until 14:00 */
const days = (today: number): MeteringDay[] => [
  ...amounts.map((value, i): MeteringDay => ({ day: addDays(last, i - 21), value, byNow: Math.round(value * (0.5 + ((i * 3) % 5) / 50)) })).filter((_, i) => i !== 9 && i !== 10),
  { day: last, value: today },
];
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [today, setToday] = useState(1484);
  const [failed, setFailed] = useState(true);
  const [said, setSaid] = useState("New calls come in all the time. Nothing was recorded on Dec 10 and 11.");
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setToday((n) => n + 7), 2500);
    return () => clearInterval(id);
  }, [still]);
  const count = (n: number) => Math.round(n).toLocaleString("en-US");
  return (
    <Stack width={720}>
      <MeteringChart
        title="Tool calls" live time="14:00" days={days(today)} format={count} defaultIndex={still ? 15 : null} totals={[{ label: "to pay", value: 48 + today / 1000, format: formatCost }]}
        action={<Button size="sm" variant="secondary" onClick={() => setSaid("Opened the invoices.")}>Invoices</Button>}
      />
      <Text muted>{said}</Text>
      <div style={half}>
        <MeteringChart title="Searches of every agent in the support team, half a year" days={Array.from({ length: 180 }, (_, i) => ({ day: addDays(last, i - 179), value: (i % 7 > 4 ? 18_000 : 52_000) + ((i * 37) % 23) * 900 + i * 120 }))} />
        <MeteringChart title="Emails" live days={[{ day: last, value: 12 }]} />
        <MeteringChart title="Minutes of voice" days={[]} />
        <MeteringChart title="Tokens" live days={[]} loading />
        <MeteringChart title="Storage" days={failed ? [] : days(1484)} error={failed ? "The usage couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
