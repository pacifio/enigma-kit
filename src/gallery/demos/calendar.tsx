import { useState } from "react";
import { Calendar, type CalendarEvent } from "@/components/ui/calendar";
import { addDays, clockChange, type Day } from "@/kernel";
import { Stack } from "../kit";

const at = (d: Day, h: number, m = 0) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8)), h, m).getTime();
const TODAY: Day = "2026-12-16";
const NOW = at(TODAY, 11, 20);
const mara = { name: "Mara Lind" };
const jonas = { name: "Jonas Reiter" };
const ines = { name: "Ines Okoye" };
const scout = { name: "Scout", kind: "agent" as const };
const on = (day: Day, id: string, title: string, from: [number, number?], to: [number, number?], more: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, title, start: at(day, ...from), end: at(day, ...to), ...more });
const week: CalendarEvent[] = [
  ...["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"].map((d, i) => on(d, `standup${i}`, "Stand-up", [9], [9, 15], { people: [mara, jonas, ines] })),
  on("2026-12-14", "plan", "Plan the week", [10], [11, 30], { people: [mara, jonas] }),
  on("2026-12-15", "coupon", "Why coupons cost a cent", [13], [15], { people: [jonas, scout], color: "var(--ds-teal)", note: "Scout found two places that round. Decide which one stays." }),
  on("2026-12-16", "review", "Checkout review", [10, 30], [12], { people: [mara, jonas, ines, scout], location: "Room 2, or by video", joinUrl: "https://meet.example.com/checkout", note: "Bring the failing test." }),
  on("2026-12-16", "call", "Customer call", [11], [12, 30], { people: [ines], color: "var(--ds-pink)", joinUrl: "https://meet.example.com/customer" }),
  on("2026-12-16", "focus", "Focus time", [14], [17], { color: "var(--ds-slate)" }),
  on("2026-12-17", "release", "Release", [15], [16], { people: [mara, scout], color: "var(--ds-teal)" }),
  // Until after midnight
  { id: "move", title: "Move the database", start: at("2026-12-17", 22), end: at("2026-12-18", 2, 30), people: [jonas], color: "var(--ds-amber)" },
  { id: "trip", title: "Ines in Lisbon", days: { start: "2026-12-17", end: "2026-12-21" }, color: "var(--ds-purple)" },
  { id: "freeze", title: "No releases", days: { start: "2026-12-19", end: "2027-01-03" }, color: "var(--ds-slate)" },
  { id: "lost", title: "Sometime", people: [mara] },
];
const names = ["Interview", "Einarbeitung in die Rechnungsstellung und das Mahnwesen", "Lunch", "Design review", "Support shift", "Budget", "One to one"];
const colors = ["var(--ds-blue)", "var(--ds-teal)", "var(--ds-pink)", "var(--ds-amber)"];
const busy: CalendarEvent[] = Array.from({ length: 420 }, (_, i) => {
  const d = addDays("2026-01-02", (i * 37) % 360);
  const h = 8 + ((i * 5) % 9);
  return on(d, `b${i}`, names[i % names.length], [h, (i % 2) * 30], [h + 1 + (i % 3) / 2 >= 24 ? 23 : h + 1, 30], { color: colors[i % 4] });
});
const crowd = Array.from({ length: 9 }, (_, i) => on(TODAY, `c${i}`, `Workshop ${i + 1}`, [13, i * 5], [15, i * 5], { color: colors[i % 4] }));
/** The night the clocks change where you are. Not every place has one */
const change = Array.from({ length: 365 }, (_, i) => addDays("2026-01-01", i)).filter((d) => clockChange(d)).pop();
const night: CalendarEvent[] = change ? [on(change, "n1", "Backup", [0, 30], [1, 15]), on(change, "n2", "Night shift", [1, 30], [4], { color: "var(--ds-teal)", people: [scout] })] : [];
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo() {
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={720}>
      <Calendar events={week} now={NOW} defaultOpenId="review" height={480} />
      <Calendar title="A full month" events={[...week, ...crowd, ...busy]} now={NOW} defaultView="month" height={480} />
      <Calendar title="A year" events={busy} now={NOW} defaultView="year" height={420} />
      <Calendar title="A crowded day" events={[...week, ...crowd]} now={NOW} defaultView="day" height={320} startHour={12} />
      {change && <Calendar title="The night the clocks change" events={night} now={NOW} defaultView="week" defaultDay={change} height={300} startHour={0} />}
      <div style={half}>
        <Calendar title="Empty" events={[]} now={NOW} defaultView="month" height={240} />
        <Calendar title="Loading" events={[]} now={NOW} height={240} loading />
        <Calendar title="Failed" events={failed ? [] : week} now={NOW} height={240} error={failed ? "The calendar couldn't be reached." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
