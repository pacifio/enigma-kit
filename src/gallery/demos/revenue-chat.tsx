import { useEffect, useRef, useState } from "react";
import { RevenueChat, type ChartFocus, type QueryColumn, type QueryResult, type RevenueTurn } from "@/blocks/revenue-chat";
import { addDays, formatCost, formatPercent } from "@/kernel";
import { Label, Stack } from "../kit";

/* One table of sales. Every answer below is a query over it, so cards, lines and bars add up to the same */
const REGIONS = [["Europe", 62_000], ["North America", 48_000], ["Asia", 21_000]] as const;
const KINDS = [["Returning", 0.7], ["New", 0.3]] as const;
const weeks = Array.from({ length: 12 }, (_, w) => addDays("2026-01-05", w * 7));
/** Europe had a weak stretch in February */
const sales = weeks.flatMap((week, w) => REGIONS.flatMap(([region, base], r) => KINDS.map(([kind, share], k) => {
  const usual = base * share * (1 + w * 0.012);
  return { week, region, kind, revenue: Math.round(usual * (1.1 + ((w * 5 + r * 3 + k) % 7) * 0.015) * (r === 0 && w >= 5 && w <= 7 ? 0.68 : 1)), before: Math.round(usual * (1 + ((w * 3 + r) % 5) * 0.012)) };
})));
type Sale = (typeof sales)[number];
const add = (rows: Sale[], key: "revenue" | "before") => rows.reduce((a, s) => a + s[key], 0);
const dollars = (key: string, label: string): QueryColumn => ({ key, label, type: "number", unit: "money" });
const week: QueryColumn = { key: "week", label: "Week from", type: "day" };

const byWeek = (rows = sales): QueryResult => ({
  source: "Orders, by week, refunds taken off", columns: [week, dollars("revenue", "This year"), dollars("before", "Last year")],
  rows: [...new Set(rows.map((s) => s.week))].map((w) => { const own = rows.filter((s) => s.week === w); return { week: w, revenue: add(own, "revenue"), before: add(own, "before") }; }),
});
const byRegion = (from = weeks[0], to = weeks[11]): QueryResult => {
  const rows = sales.filter((s) => s.week >= from && s.week <= to);
  return {
    source: "Orders, by region and kind of customer", columns: [{ key: "region", label: "Region", type: "text" }, { key: "kind", label: "Customers", type: "text" }, dollars("revenue", "Revenue"), dollars("before", "Last year")],
    rows: REGIONS.flatMap(([region]) => KINDS.map(([kind]) => { const own = rows.filter((s) => s.region === region && s.kind === kind); return { region, kind, revenue: add(own, "revenue"), before: add(own, "before") }; })),
  };
};
const ahead = (): QueryResult => {
  const past = byWeek().rows.map((r) => ({ week: r.week, revenue: r.revenue, expected: null, goal: 160_000 }));
  const next = Array.from({ length: 4 }, (_, i) => ({ week: addDays(weeks[11], (i + 1) * 7), revenue: null, expected: 163_000 + i * 2_400, goal: 160_000 }));
  return { source: "Orders, and the forecast from Mar 23", columns: [week, dollars("revenue", "Actual"), dollars("expected", "Forecast"), dollars("goal", "Goal")], rows: [...past, ...next] };
};

type Reply = Omit<Extract<RevenueTurn, { role: "assistant" }>, "id" | "role" | "status">;
const quarter: Reply = {
  text: "Revenue is **ahead of last year**. It grew in most weeks, with one weak stretch in February.", query: byWeek(),
  kpis: [{ label: "Revenue", value: "revenue", against: "before" }, { label: "Latest week", value: "revenue", how: "last", against: "before" }, { label: "Last year", value: "before" }],
  chart: { kind: "trend", title: "Revenue per week", x: "week", value: "revenue", previous: "before" }, next: ["Which region did best?", "Where do the next weeks go?"],
};
const february = (f?: ChartFocus): Reply => ({
  text: f ? `${f.from <= weeks[7] && f.to >= weeks[5] ? "**Europe** fell behind in February, the others didn't." : "Every region is ahead of last year."} This is the stretch you marked, by region:` : "Europe leads, and most of it comes from customers who had bought before.", query: byRegion(f?.from, f?.to),
  kpis: [{ label: f ? `Revenue, ${f.label}` : "Revenue", value: "revenue", against: "before" }], chart: { kind: "split", title: "Revenue by region", by: "region", parts: "kind", value: "revenue" }, next: ["How did the quarter go?", "Where do the next weeks go?"],
});
const forecast: Reply = { text: "If nothing changes, the next four weeks stay a little above the goal.", query: ahead(), chart: { kind: "forecast", title: "Revenue and forecast", x: "week", value: "revenue", forecast: "expected", target: "goal" } };
const inMark = sales.filter((s) => s.week >= weeks[5] && s.week <= weeks[7]);
const mark: ChartFocus = { turn: "a1", column: "week", from: weeks[5], to: weeks[7], label: "Feb 9 – Feb 23", detail: `${formatCost(add(inMark, "revenue"))}, down ${formatPercent(1 - add(inMark, "revenue") / add(inMark, "before"), 1)}` };
const say = (id: string, r: Reply): RevenueTurn => ({ id, role: "assistant", status: "done", ...r });
const start: RevenueTurn[] = [{ id: "q1", role: "user", text: "How did revenue do this quarter?" }, say("a1", quarter)];

/** Stands in for your backend: it knows four answers, and writes them word by word */
function useAnalyst(first: RevenueTurn[]) {
  const [turns, setTurns] = useState(first);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  const count = useRef(1);
  useEffect(() => () => clearInterval(timer.current), []);
  const patch = (id: string, change: Partial<Reply> & { status?: "running" | "done" | "stopped" }) => setTurns((all) => all.map((t) => (t.id === id && t.role === "assistant" ? { ...t, ...change } : t)));
  const answer = (id: string, r: Reply) => {
    const words = r.text.split(" ");
    let n = -14;
    timer.current = setInterval(() => {
      n++;
      if (n > 0) patch(id, { text: words.slice(0, n).join(" ") });
      if (n < words.length) return;
      clearInterval(timer.current);
      patch(id, { ...r, status: "done" });
    }, 90);
  };
  const ask = (text: string, focus?: ChartFocus) => {
    const id = `t${count.current++}`;
    setTurns((all) => [...all, { id: `${id}q`, role: "user", text, focus }, { id, role: "assistant", text: "", status: "running", doing: "Reading the orders" }]);
    // A bar has no weeks, so only a stretch of a line narrows the query
    answer(id, focus || /region/i.test(text) ? february(focus?.column === "week" ? focus : undefined) : /next|forecast/i.test(text) ? forecast : quarter);
  };
  const stop = () => { clearInterval(timer.current); patch(turns[turns.length - 1].id, { status: "stopped" }); };
  const retry = (id: string) => { patch(id, { text: "", status: "running" }); answer(id, quarter); };
  return { turns, ask, stop, retry };
}

const Box = ({ height, children }: { height: number; children: React.ReactNode }) => <div style={{ height, border: "0.5px solid var(--ds-border)", borderRadius: 12, overflow: "hidden" }}>{children}</div>;

export default function Demo() {
  const main = useAnalyst(start);
  const fresh = useAnalyst([]);
  const [tried, setTried] = useState(false);
  const odd = byRegion();
  return (
    <Stack gap={24} width={780}>
      <Box height={760}><RevenueChat turns={main.turns} onAsk={main.ask} onStop={main.stop} onRetry={main.retry} defaultFocus={mark} /></Box>
      <Label>Asked about a part, then ahead</Label>
      <Box height={1300}><RevenueChat onAsk={() => {}} turns={[{ id: "q2", role: "user", text: "What happened here?", focus: mark }, say("a2", february(mark)), { id: "q3", role: "user", text: "And where do the next weeks go?" }, say("a3", forecast)]} /></Box>
      <Label>The model asked for charts that don't fit, and one answer broke off</Label>
      <Box height={860}>
        <RevenueChat
          onAsk={() => {}} onRetry={() => setTried(true)}
          turns={[
            { id: "q4", role: "user", text: "Show me the margin by region" }, say("a4", { text: "I looked at revenue by region.", query: odd, chart: { kind: "split", by: "region", value: "margin" } }),
            { id: "q5", role: "user", text: "Compare that with the average of all shops in every country we have ever delivered to, week by week, and leave out the ones that were closed over the holidays" },
            tried ? { id: "a5", role: "assistant", text: "", status: "running", doing: "Reading the orders" } : { id: "a5", role: "assistant", text: "Most shops were", status: "failed", error: "The connection dropped." },
          ]}
        />
      </Box>
      <Label>A new chat, and one that is loading</Label>
      <Box height={420}><RevenueChat turns={fresh.turns} onAsk={fresh.ask} onStop={fresh.stop} suggestions={["How did revenue do this quarter?", "Which region did best?", "Where do the next weeks go?"]} /></Box>
      <Box height={420}><RevenueChat turns={[]} onAsk={() => {}} loading /></Box>
    </Stack>
  );
}
