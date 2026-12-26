import { useState } from "react";
import { rankBetween, spreadRanks, TaskBoard, type TaskBoardProps, type TaskColumn, type TaskItem, type TaskLabel, type TaskPerson } from "@/blocks/task-board";
import { Button } from "@/components/ui/button-clean";
import { agents } from "../sample-run";
import { Label, Row, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// The days in here are written down, so what is late stays late
const NOW = new Date(2026, 2, 3, 14, 6).getTime();
const COLUMNS: TaskColumn[] = [{ id: "todo", title: "To do" }, { id: "doing", title: "Doing", limit: 3 }, { id: "review", title: "Review" }, { id: "done", title: "Done", done: true }];
const LABELS: TaskLabel[] = [{ id: "bug", label: "Bug", color: "var(--ds-pink)" }, { id: "money", label: "Payments", color: "var(--ds-teal)" }, { id: "docs", label: "Help pages", color: "var(--ds-purple)" }, { id: "eu", label: "EU", color: "var(--ds-amber)" }];
const PEOPLE: TaskPerson[] = [{ id: "mara", name: "Mara Lind" }, { id: "jon", name: "Jon Weber" }, ...agents.slice(1, 4).map((a) => ({ id: a.id, name: a.name, color: a.color, kind: "agent" as const }))];
const ranks = spreadRanks(4);
const task = (n: number, column: string, at: number, title: string, more: Partial<TaskItem> = {}): TaskItem => ({ id: `t${n}`, key: `CHK-${n}`, column, rank: ranks[at], title, ...more });
const TASKS: TaskItem[] = [
  task(21, "todo", 0, "Check how EU orders round", { labels: ["eu", "money"], priority: "high", due: "2026-03-05" }),
  task(24, "todo", 1, "List who paid a cent too much", { labels: ["money"], assignee: "scout" }),
  task(25, "todo", 2, "Update the help page on coupons", { labels: ["docs"], priority: "low", assignee: "mara", due: "2026-03-12" }),
  task(18, "doing", 0, "Round once, at the end", { labels: ["bug", "money", "eu"], priority: "urgent", assignee: "coder", due: "2026-03-01", note: "2 of 5 steps", description: "Customers with a coupon pay a cent too much. The total is rounded twice: per line, and again at the end." }),
  task(22, "doing", 1, "Add a test for two coupons in one cart", { labels: ["bug"], assignee: "tester" }),
  task(17, "review", 0, "Say which rounding rule we use, and why", { labels: ["docs"], assignee: "jon", due: "2026-03-03" }),
  task(12, "done", 0, "Find where the cent comes from", { labels: ["bug"], assignee: "scout", due: "2026-02-27" }),
  task(9, "done", 1, "Collect the complaints", { assignee: "mara" }),
];

/** A server that takes a moment, and keeps CHK-17 to itself */
function Sprint({ first = TASKS, ...rest }: { first?: TaskItem[] } & Partial<TaskBoardProps>) {
  const [tasks, setTasks] = useState(first);
  const [n, setN] = useState(30);
  return (
    <Stack gap={12}>
      <TaskBoard
        columns={COLUMNS} labels={LABELS} people={PEOPLE} now={NOW} tasks={tasks} {...rest}
        onChange={async (id, patch) => {
          await wait(350);
          if (id === "t17" && patch.column) throw new Error("Jon Weber has this one open. Ask before you move it.");
          setTasks((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t)));
        }}
        onAdd={async (t) => {
          await wait(350);
          setN(n + 1);
          setTasks((all) => [...all, { ...t, id: `t${n}-${all.length}`, key: `CHK-${n + all.length - 8}` }]);
        }}
        onDelete={async (id) => { await wait(350); setTasks((all) => all.filter((t) => t.id !== id)); }}
      />
      {first === TASKS && <Row><Button size="sm" variant="secondary" onClick={() => setTasks((all) => { const t = all.find((x) => x.column === "todo"); const top = all.filter((x) => x.column === "doing").map((x) => x.rank).sort()[0] ?? null; return t ? all.map((x) => (x === t ? { ...x, column: "doing", rank: rankBetween("", top) } : x)) : all; })}>Somebody else moves one</Button></Row>}
    </Stack>
  );
}

const LONG = "Rechnungspositionszusammenfassung für alle Kundinnen und Kunden, die aus dem alten Shop übernommen wurden";
const many = spreadRanks(400);
const FLOOD: TaskItem[] = Array.from({ length: 400 }, (_, i) => ({ id: `f${i}`, key: `IMP-${i + 1}`, title: i % 7 === 2 ? LONG : `Import the orders of week ${i + 1}`, column: i < 380 ? "todo" : i < 385 ? "doing" : "done", rank: many[i], priority: i % 5 ? undefined : "medium", assignee: i % 3 ? "coder" : "mara" }));

export default function Demo() {
  return (
    <Stack gap={40} width={800}>
      <Sprint title="Checkout" />
      <div><Label>Far too many, very long, one line each</Label><Sprint first={FLOOD} title="Import" defaultCompact height={330} max={20} /></div>
      <div><Label>Nothing fits the search</Label><TaskBoard columns={COLUMNS} tasks={TASKS} labels={LABELS} onChange={() => {}} now={NOW} defaultFilter={{ query: "refund", labels: ["bug"] }} /></div>
      <div><Label>One, only to read</Label><TaskBoard title="Shared with you" columns={COLUMNS.slice(0, 3)} tasks={[TASKS[3]]} labels={LABELS} people={PEOPLE} now={NOW} /></div>
      <div><Label>Nothing yet</Label><Sprint first={[]} /></div>
      <div><Label>On its way, and not to be had</Label><Stack><TaskBoard columns={COLUMNS} tasks={[]} loading /><TaskBoard columns={COLUMNS} tasks={[]} error="The tasks didn't load. The tracker doesn't answer." onRetry={() => {}} /></Stack></div>
    </Stack>
  );
}
