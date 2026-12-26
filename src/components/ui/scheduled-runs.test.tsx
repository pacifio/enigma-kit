// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { openFrom, placeTask, planWeek, ScheduledRuns, type ScheduledRunsProps, type ScheduledTask, type SessionSlot, type WeekOptions } from "./scheduled-runs";

const DAYS = ["2026-03-02", "2026-03-03", "2026-03-04"];
const SESSIONS = [420, 720, 1020];
const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, 2 + day, hour, minute).getTime();
/** Monday before the first session: everything is still to come */
const EARLY = at(0, 6);
const week = (more: Partial<WeekOptions> = {}): WeekOptions => ({ days: DAYS, sessions: SESSIONS, now: EARLY, ...more });
const slot = (day: number, session: number): SessionSlot => ({ day: DAYS[day], session });
const task = (id: string, usage: number, where?: SessionSlot): ScheduledTask => ({ id, title: `Task ${id}`, usage, at: where });
const short = (tasks: ScheduledTask[], more?: Partial<WeekOptions>) => planWeek(tasks, week(more)).parts.map((p) => `${p.id} ${p.index} ${p.usage} ${p.part}/${p.parts}`);

describe("openFrom", () => {
  it("knows the running session, and what is over", () => {
    expect(openFrom(week())).toEqual({ first: 0, running: null });
    expect(openFrom(week({ now: at(1, 13) }))).toEqual({ first: 4, running: 4 });
    // Before the first session of the day nothing runs, and yesterday is over
    expect(openFrom(week({ now: at(1, 3) }))).toEqual({ first: 3, running: null });
    expect(openFrom(week({ now: at(5, 9) }))).toEqual({ first: 9, running: null });
  });
});

describe("planWeek", () => {
  it("never fills a session over its limit, loses nothing and leaves no crumbs, whatever comes", () => {
    let seed = 7;
    const dice = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    for (let round = 0; round < 300; round++) {
      const tasks = Array.from({ length: 1 + dice(14) }, (_, i) => task(`${i}`, 1 + dice(round % 3 ? 90 : 260), dice(3) ? undefined : slot(dice(3), dice(3))));
      const plan = planWeek(tasks, week({ auto: true, now: at(dice(3), 6 + dice(14)) }));
      const fill = Array(9).fill(0);
      for (const p of plan.parts) fill[p.index] += p.usage;
      expect(Math.max(...fill)).toBeLessThanOrEqual(100 + 1e-6);
      for (const t of tasks) {
        const mine = plan.parts.filter((p) => p.id === t.id);
        const rest = plan.left.find((l) => l.id === t.id)?.usage ?? 0;
        expect(mine.reduce((s, p) => s + p.usage, rest)).toBeCloseTo(t.usage);
        expect(mine.map((p) => p.part)).toEqual(mine.map((_, i) => i + 1));
        if (mine.length > 1) expect(Math.min(...mine.map((p) => p.usage))).toBeGreaterThanOrEqual(15 - 1e-6);
      }
    }
  });
  it("takes the big ones first, and never cuts one that fits into a session", () => {
    expect(short([task("s", 30), task("m", 60), task("l", 80)], { auto: true })).toEqual(["l 0 80 1/1", "m 1 60 1/1", "s 1 30 1/1"]);
  });
  it("cuts what is bigger than a session, but not into crumbs", () => {
    // 210 would be 100, 100 and 10
    expect(short([task("a", 210)], { auto: true })).toEqual(["a 0 100 1/3", "a 1 95 2/3", "a 2 15 3/3"]);
    // 5 left in the first session is not worth starting in
    expect(short([task("b", 95, slot(0, 0)), task("a", 120)], { auto: true })).toEqual(["b 0 95 1/1", "a 1 100 1/2", "a 2 20 2/2"]);
  });
  it("puts nothing new into what is over", () => {
    expect(short([task("a", 20)], { auto: true, now: at(1, 13) })).toEqual(["a 4 20 1/1"]);
  });
  it("leaves room to who was there first, and lets the later one run on", () => {
    expect(short([task("a", 60, slot(0, 0)), task("b", 80, slot(0, 0))])).toEqual(["a 0 60 1/1", "b 0 40 1/2", "b 1 40 2/2"]);
  });
  it("says why something has no session", () => {
    const left = (tasks: ScheduledTask[], more?: Partial<WeekOptions>) => planWeek(tasks, week(more)).left.map((l) => `${l.id} ${l.why} ${l.usage}`);
    expect(left([task("a", NaN), task("b", 40)])).toEqual(["a unknown NaN", "b waiting 40"]);
    expect(left([task("a", 1000)], { auto: true })).toEqual(["a full 1000"]);
    expect(left([task("a", 130, slot(2, 2)), task("b", 5, { day: "2026-04-01", session: 0 })])).toEqual(["a full 30", "b outside 5"]);
  });
  it("counts a task that takes nothing as one percent", () => {
    expect(short([task("a", 0)], { auto: true })).toEqual(["a 0 1 1/1"]);
  });
});

function Week({ tasks: from, onPlace, ...rest }: Partial<ScheduledRunsProps> & { tasks: ScheduledTask[] }) {
  const [tasks, setTasks] = useState(from);
  return <ScheduledRuns days={DAYS} sessions={SESSIONS} now={EARLY} {...rest} tasks={tasks} onPlace={onPlace ?? ((id, to) => setTasks(placeTask(tasks, id, to)))} />;
}
const cell = (name: string) => screen.getByRole("region", { name: new RegExp(`^${name}, `) });
const has = (name: string) => within(cell(name)).queryAllByRole("listitem").map((l) => l.textContent);

describe("ScheduledRuns", () => {
  it("shows which part of how many each piece is", () => {
    render(<Week tasks={[task("a", 140)]} />);
    expect(has("Mon 7 AM")).toEqual(["Task a100%, part 1 of 2"]);
    expect(has("Mon 12 PM")).toEqual(["Task a40%, part 2 of 2"]);
    expect(cell("Mon 12 PM").getAttribute("aria-label")).toBe("Mon 12 PM, 40% full");
  });
  it("gives back what Auto has planned when it is turned off, and keeps what was booked", () => {
    const onModeChange = vi.fn();
    render(<Week tasks={[task("a", 40), task("b", 30, slot(1, 0))]} onModeChange={onModeChange} />);
    expect(has("Mon 7 AM")).toEqual(["Task a40%"]);
    fireEvent.click(screen.getByRole("switch", { name: "Auto" }));
    expect(onModeChange).toHaveBeenCalledExactlyOnceWith("manual");
    expect(has("Mon 7 AM")).toEqual([]);
    expect(has("Tue 7 AM")).toEqual(["Task b30%"]);
    expect(within(screen.getByRole("list", { name: "Waiting" })).getByText("Task a")).toBeTruthy();
  });
  it("moves with Space and the arrow keys: across the day, and to the next day in the same session", () => {
    const onPlace = vi.fn();
    render(<Week tasks={[task("a", 40, slot(0, 0)), task("full", 95, slot(1, 1))]} onPlace={onPlace} />);
    const grip = screen.getByRole("button", { name: "Move Task a" });
    fireEvent.keyDown(grip, { key: " " });
    fireEvent.keyDown(grip, { key: "ArrowRight" });
    // Tuesday at noon is full, so down goes on to Wednesday
    fireEvent.keyDown(grip, { key: "ArrowDown" });
    expect(cell("Wed 12 PM").hasAttribute("data-target")).toBe(true);
    expect(cell("Tue 12 PM").hasAttribute("data-closed")).toBe(true);
    fireEvent.keyDown(grip, { key: " " });
    expect(onPlace).toHaveBeenCalledExactlyOnceWith("a", slot(2, 1));
  });
  it("puts a held card back with Escape", () => {
    const onPlace = vi.fn();
    render(<Week tasks={[task("a", 40, slot(0, 0))]} onPlace={onPlace} />);
    const grip = screen.getByRole("button", { name: "Move Task a" });
    for (const key of [" ", "ArrowDown", "Escape", " ", " "]) fireEvent.keyDown(grip, { key });
    expect(onPlace).not.toHaveBeenCalled();
    expect(has("Mon 7 AM")).toEqual(["Task a40%"]);
  });
  it("shows before the drop how full it gets and into how many parts it goes", () => {
    render(<Week defaultMode="manual" tasks={[task("b", 60, slot(0, 1)), task("a", 80, slot(0, 0))]} />);
    const grip = screen.getByRole("button", { name: "Move Task a" });
    fireEvent.keyDown(grip, { key: " " });
    fireEvent.keyDown(grip, { key: "ArrowRight" });
    expect(has("Mon 7 AM")).toEqual(["Task aMon 12 PM, 2 parts"]);
    expect(cell("Mon 12 PM").textContent).toContain("100%");
    fireEvent.keyDown(grip, { key: " " });
    expect(has("Mon 12 PM")).toEqual(["Task b60%", "Task a40%, part 1 of 2"]);
    expect(has("Mon 5 PM")).toEqual(["Task a40%, part 2 of 2"]);
  });
  it("lists the places without dragging, only those with room, and takes a task out again", async () => {
    render(<Week defaultMode="manual" now={at(2, 13)} tasks={[task("full", 90, slot(2, 1)), task("a", 40, slot(2, 2))]} />);
    fireEvent.click(screen.getByRole("button", { name: "Move Task a" }));
    // What is over and what is full isn't offered
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Waiting"]);
    fireEvent.click(items[0]);
    await waitFor(() => expect(has("Wed 5 PM")).toEqual([]));
    expect(within(screen.getByRole("list", { name: "Waiting" })).getByText("Task a")).toBeTruthy();
  });
  it("keeps what is over quiet: nothing to move, and no place to drop", () => {
    render(<Week now={at(1, 13)} tasks={[task("a", 40, slot(0, 0))]} />);
    expect(cell("Mon 7 AM").getAttribute("aria-label")).toBe("Mon 7 AM, over");
    expect(cell("Mon 7 AM").hasAttribute("data-column")).toBe(false);
    expect(cell("Tue 12 PM").getAttribute("aria-label")).toBe("Tue 12 PM, running now");
    expect(screen.queryByRole("button", { name: "Move Task a" })).toBeNull();
  });
  it("goes back and says why when it can't be saved", async () => {
    let fail = (_: Error) => {};
    render(<Week tasks={[task("a", 40, slot(0, 0))]} onPlace={() => new Promise<void>((_, no) => { fail = no; })} />);
    const grip = () => screen.getByRole("button", { name: "Move Task a" });
    grip().focus();
    for (const key of [" ", "ArrowDown", " "]) fireEvent.keyDown(grip(), { key });
    expect(has("Tue 7 AM")).toEqual(["Task a40%"]);
    expect(document.activeElement).toBe(grip());
    await act(async () => fail(new Error("No answer")));
    expect(has("Mon 7 AM")).toEqual(["Task a40%No answer"]);
  });
  it("opens the details with Enter and closes them with Escape", async () => {
    render(<Week tasks={[{ ...task("a", 140), agent: { id: "x", name: "Coder" }, detail: "Moves it all" }]} />);
    const name = screen.getAllByRole("button", { name: "Task a" })[0];
    name.focus();
    fireEvent.keyDown(name, { key: "Enter" });
    const card = await screen.findByRole("dialog", { name: "Task a" });
    expect(card.textContent).toContain("Moves it all");
    expect(card.textContent).toContain("Coder");
    expect(card.textContent).toContain("Mon 7 AM100%Mon 12 PM40%");
    expect(card.textContent).toContain("By Auto");
    fireEvent.keyDown(card, { key: "Escape" });
    await waitFor(() => expect(name.getAttribute("aria-expanded")).toBe("false"));
    expect(document.activeElement).toBe(name);
  });
  it("has words for nothing, for no estimate, for no room and for other weeks", () => {
    const { container, rerender } = render(<ScheduledRuns tasks={[]} days={DAYS} now={EARLY} />);
    expect(container.textContent).toContain("Nothing to plan. New tasks wait here.");
    rerender(<ScheduledRuns tasks={[task("a", NaN), task("b", 1000), task("c", 10, { day: "2026-04-01", session: 0 })]} days={DAYS} now={EARLY} />);
    expect(container.textContent).toContain("No estimate, can't be planned");
    expect(container.textContent).toContain("1,000%, no room this week");
    expect(container.textContent).toContain("1 task booked outside of this week");
    rerender(<ScheduledRuns tasks={[]} days={[]} now={EARLY} loading />);
    expect(container.querySelector("section")!.getAttribute("aria-busy")).toBe("true");
    expect(container.textContent).toContain("There are no sessions in this week.");
  });
  it("folds long lists, and opens them", () => {
    render(<Week defaultMode="manual" rows={2} tasks={[...Array.from({ length: 5 }, (_, i) => task(`w${i}`, 10)), ...Array.from({ length: 5 }, (_, i) => task(`s${i}`, 10, slot(0, 0)))]} />);
    expect(has("Mon 7 AM")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "2 more" }));
    expect(has("Mon 7 AM")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "3 more" }));
    expect(within(screen.getByRole("list", { name: "Waiting" })).getAllByRole("listitem")).toHaveLength(5);
  });
});
