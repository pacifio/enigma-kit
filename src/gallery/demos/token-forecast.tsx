import { useState } from "react";
import { TokenForecast, type ForecastMethod, type ForecastPoint } from "@/components/ui/token-forecast";
import { addDays, shortDay } from "@/kernel";
import { Stack } from "../kit";

const used = [2.5, 2.55, 2.7, 2.62, 2.8, 3.1, 3.05, 4.6, 5.1, 5.3, 5.8, 6.4, 6.2, 6.9, 7.1, 7.4];
/** Weeks from `from` weeks after July 6 on. Every week further out, the guess gets wider */
const weeks = (values: (number | null)[], ahead: number, from = 0): ForecastPoint[] => {
  const last = values[values.length - 1] ?? 0;
  return Array.from({ length: values.length + ahead }, (_, i) => {
    const day = addDays("2026-07-06", (from + i) * 7);
    const k = i - values.length + 1;
    const value = (last + k * 0.28) * 1e6;
    const near = Math.sqrt(k) * 0.32e6;
    return {
      label: `Week of ${shortDay(day)}`, tick: i === 0 || Number(day.slice(8)) <= 7 ? shortDay(day).slice(0, 3) : undefined,
      ...(k <= 0 ? { value: values[i] === null ? null : values[i]! * 1e6 } : { forecast: value, likely: [value - near, value + near] as [number, number], possible: [value - near * 2.4, value + near * 2.7] as [number, number] }),
    };
  });
};
const method: ForecastMethod = { name: "trend of the last 12 weeks", likely: "5 in 10 weeks land here", possible: "9 in 10 weeks land here" };
const year = Array.from({ length: 52 }, (_, i) => (i > 20 && i < 24 ? null : 0.8 + i * 0.09 + ((i * 7) % 5) * 0.14 + (i > 40 ? (i - 40) * 0.16 : 0)));
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [period, setPeriod] = useState("6m");
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={720}>
      <TokenForecast
        title="Tokens of all agents" method={method} points={period === "6m" ? weeks(used, 9) : weeks(year, 12, -36)} defaultIndex={still ? 21 : null}
        events={period === "6m" ? [{ at: 7, label: "Coder gets Large" }, { at: 13, label: "Fifth agent" }] : [{ at: 41, label: "Coder gets Large" }]}
        periods={[{ id: "6m", label: "6 months" }, { id: "15m", label: "15 months" }]} period={period} onPeriodChange={setPeriod}
      />
      <div style={half}>
        <TokenForecast title="Coder, a whole year with three weeks that nobody measured" points={weeks(year, 8, -36)} height={160} events={[{ at: 4, label: "Coder gets Large" }, { at: 26, label: "New prompts" }, { at: 41, label: "Reads whole repositories now" }]} />
        <TokenForecast title="Tester" points={[{ label: "Week of Dec 14", value: 420_000 }]} height={160} />
        <TokenForecast title="Archivist" points={[]} height={160} />
        <TokenForecast title="Writer" points={[]} height={160} loading />
        <TokenForecast title="Lead" points={failed ? [] : weeks(used, 6)} method={method} height={160} error={failed ? "The usage couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
