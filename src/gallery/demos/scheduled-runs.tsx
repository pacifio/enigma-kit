import { useState } from "react";
import { placeTask, ScheduledRuns, type ScheduledRunsProps, type ScheduledTask } from "@/components/ui/scheduled-runs";
import { Label, Stack } from "../kit";

const DAYS = ["2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06"];
/** Tuesday, 1:10 PM: the session from 12 PM is running */
const NOW = new Date(2026, 2, 3, 13, 10).getTime();
const coder = { id: "coder", name: "Coder" };
const scout = { id: "scout", name: "Scout" };
const writer = { id: "writer", name: "Writer" };
const TASKS: ScheduledTask[] = [
  { id: "deps", title: "Update the dependencies", usage: 55, agent: coder, at: { day: DAYS[0], session: 0 } },
  { id: "log", title: "Read last week's log", usage: 30, agent: scout, at: { day: DAYS[0], session: 2 } },
  { id: "report", title: "Weekly report", usage: 40, agent: writer, detail: "Counts what was shipped, what broke and what it cost.", at: { day: DAYS[1], session: 1 } },
  { id: "tests", title: "Run the slow tests", usage: 70, agent: coder, at: { day: DAYS[2], session: 1 } },
  { id: "login", title: "Move the login to passkeys", usage: 140, agent: coder, detail: "New sign-in page, the old sessions stay valid, and a way back for people without a passkey. Too big for one session." },
  { id: "flaky", title: "Fix the flaky cart test", usage: 35, agent: coder },
  { id: "orders", title: "Look for orders with a wrong total", usage: 60, agent: scout },
  { id: "help", title: "Rewrite the help page on refunds", usage: 25, agent: writer },
  { id: "photos", title: "Shrink the product photos", usage: 45, agent: coder },
];

/** Keeps what was moved, as an app would. Saving takes a moment, and can fail */
function Live({ tasks: from, fails, ...rest }: Partial<ScheduledRunsProps> & { tasks: ScheduledTask[]; fails?: boolean }) {
  const [tasks, setTasks] = useState(from);
  return <ScheduledRuns days={DAYS} now={NOW} {...rest} tasks={tasks} onPlace={(id, at) => new Promise<void>((ok, no) => setTimeout(() => { if (fails) return no(new Error("The calendar didn't answer. Nothing was changed.")); setTasks((t) => placeTask(t, id, at)); ok(); }, 500))} />;
}

const many: ScheduledTask[] = [
  { id: "x", title: "Compare the Rechnungspositionszusammenfassung of every customer who was moved over from the old shop", usage: 260, agent: scout, at: { day: DAYS[1], session: 2 } },
  { id: "y", title: "Clean up the archive", usage: NaN },
  ...Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, title: `Import part ${i + 1}`, usage: 12 + ((i * 17) % 50), agent: coder })),
];

export default function Demo() {
  return (
    <Stack gap={40} width={800}>
      <Live tasks={TASKS} />
      <div><Label>Auto is off: booked ones stay, the others wait</Label><Live tasks={TASKS} defaultMode="manual" title="Shop" /></div>
      <div><Label>Far too many: one runs through three sessions, some find no room, and one has no estimate</Label><Live tasks={many} days={DAYS.slice(1, 5)} title="Import" rows={5} fails /></div>
      <div><Label>One, only to read, with two sessions a day</Label><ScheduledRuns tasks={[TASKS[4]]} days={DAYS.slice(1, 4)} sessions={[540, 840]} now={NOW} /></div>
      <div><Label>On its way</Label><ScheduledRuns tasks={[]} days={DAYS.slice(1, 3)} now={NOW} loading /></div>
      <div><Label>Nothing yet</Label><ScheduledRuns tasks={[]} days={DAYS.slice(1, 3)} now={NOW} /></div>
    </Stack>
  );
}
