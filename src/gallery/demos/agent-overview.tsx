import { useState } from "react";
import { AgentOverview, type OverviewData, type OverviewRange } from "@/blocks/agent-overview";
import { addDays, countDays, weekdayOf } from "@/kernel";
import { Button } from "@/components/ui/button-clean";
import { Label, Stack, Text } from "../kit";

/* One set of numbers per range. The requests in the response times add up to the calls in the first card */
const HOUR = 3_600_000;
const agent = { id: "scout", name: "Scout" };
const tools = [{ id: "search", name: "Search" }, { id: "read", name: "Read a page" }, { id: "sheet", name: "Look up a row in the customer sheet" }, { id: "mail", name: "Draft a mail" }];
const models = [{ id: "large", name: "Large" }, { id: "small", name: "Small" }];
/** How busy each hour of the day is. Nothing at 3 and 4, when the shop is being backed up */
const busy = [2, 1, 1, 0, 0, 1, 3, 6, 10, 13, 14, 13, 9, 11, 13, 12, 10, 7, 5, 4, 4, 3, 3, 2];
// All of them end today: Tool Activity calls its last day "today"
const ranges: OverviewRange[] = [{ id: "week", label: "This week" }, { id: "days", label: "14 days" }, { id: "month", label: "30 days" }];
const TODAY = "2026-12-26";
const LAST_RUN = 478;

/** Hours: work, tools, waiting. The rest of the time the agent was idle. It is 10 in the morning, so today has 14 hours to go */
function set(length: number, runs: number, hours: [number, number, number]): OverviewData {
  const days = Array.from({ length }, (_, i) => addDays(TODAY, i + 1 - length)).map((day) => {
    const k = countDays({ start: "2026-11-27", end: day });
    const quiet = weekdayOf(day) === 0 || weekdayOf(day) === 6 ? 0.2 : 1;
    const n = (base: number, by: number) => Math.round((base + ((k * by) % 17)) * quiet);
    return { day, counts: { search: n(38, 7), read: n(26, 5), sheet: n(12, 3), mail: n(4, 11) } };
  });
  const calls = days.flatMap((d) => Object.values(d.counts)).reduce((a, b) => a + b, 0);
  const upTo = (h: number) => Math.round((calls * busy.slice(0, h).reduce((a, b) => a + b, 0)) / busy.reduce((a, b) => a + b, 0));
  const [work, using, wait] = hours;
  return {
    activity: { tools, days },
    timeSplit: { totalLabel: `in ${length} days`, live: true, slices: [{ id: "work", label: "Working", ms: work * HOUR }, { id: "tools", label: "Using tools", ms: using * HOUR }, { id: "wait", label: "Waiting for a person", ms: wait * HOUR }, { id: "idle", label: "Idle", ms: (length * 24 - 14 - work - using - wait) * HOUR }] },
    budget: { models, limit: 250_000, max: 62, runs: Array.from({ length: runs }, (_, i) => LAST_RUN + 1 - runs + i).map((n) => ({ id: `${n}`, label: `Run ${n}`, tokens: 90_000 + ((n * 53) % 190) * 1000, model: n % 3 ? "large" : "small" })) },
    latency: { title: "Response time by hour of the day", target: 2500, few: 20, points: busy.map((b, h) => ({ label: `${String(h).padStart(2, "0")}:00`, p50: b ? 520 + b * 32 + ((h * 131) % 90) : null, p95: b ? 1200 + b * 88 + ((h * 397 + runs * 7) % 500) : null, requests: upTo(h + 1) - upTo(h) })) },
  };
}
const window = { title: "Window for daily jobs", agent, range: [0, 720] as [number, number], value: { start: 60, end: 300 }, now: 600 };
const week: OverviewData = { ...set(6, 11, [31, 12, 6]), transit: { title: "Longest job, customer migration", from: { name: "Old shop", label: "5,000 customers" }, to: { name: "New shop", label: "3,100 so far" }, agent, progress: 0.62, eta: 38 * 60_000 }, window };
const two: OverviewData = { ...set(14, 27, [75, 31, 15]), transit: { title: "Longest job, order history", from: { name: "Old shop", label: "21,400 orders" }, to: { name: "New shop", label: "All of them" }, agent, status: "done", progress: 1, took: 3.4 * HOUR }, window };
const month: OverviewData = { ...set(30, 62, [180, 77, 41]), transit: { title: "Longest job, product photos", from: { name: "Drive", label: "840 photos" }, to: { name: "New shop", label: "212 arrived" }, agent, status: "failed", progress: 0.25, note: "The drive asked for a new sign-in." }, window };

export default function Demo() {
  const [data, setData] = useState<Record<string, OverviewData | undefined>>({ week, days: two });
  const [hours, setHours] = useState<{ start: number; end: number }>({ start: 60, end: 300 });
  const [fresh, setFresh] = useState<{ start: number; end: number }>({ start: 120, end: 360 });
  const [failed, setFailed] = useState(true);
  const [said, setSaid] = useState("Nothing opened yet");
  // Moving the window moves it in every range
  const live = Object.fromEntries(Object.entries(data).map(([id, d]) => [id, d && { ...d, window: { ...window, value: hours, onChange: setHours } }]));
  return (
    <Stack gap={28} width={1160}>
      <AgentOverview
        title="Scout" subtitle="Research and shop data" ranges={ranges} data={live}
        onRangeChange={(id) => { if (id === "month") setTimeout(() => setData((d) => ({ ...d, month })), 1200); }}
        onOpen={(card, range) => setSaid(`Opened ${card} for ${ranges.find((r) => r.id === range)?.label}`)}
      />
      <Text muted>{said}</Text>
      <Label>A new agent</Label>
      <AgentOverview title="Archivist" ranges={ranges} isNew newAction={<Button size="sm" variant="primary" onClick={() => setSaid("Started the first run of Archivist")}>Start the first run</Button>} data={{ week: { window: { ...window, agent: { id: "arc", name: "Archivist" }, value: fresh, onChange: setFresh } } }} />
      <Label>Two columns, nothing to carry right now</Label>
      <div style={{ maxWidth: 800 }}><AgentOverview title="Scout" ranges={ranges.slice(0, 1)} data={{ week: { ...week, transit: undefined } }} /></div>
      <Label>Loading, and one that didn't load</Label>
      <AgentOverview title="Writer" ranges={ranges} data={{}} />
      <AgentOverview title="Tester" ranges={ranges} data={failed ? {} : { week }} error={failed ? "This week couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
    </Stack>
  );
}
