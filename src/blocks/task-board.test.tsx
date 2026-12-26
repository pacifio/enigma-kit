// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byRank, dueInWords, matchesTask, placeTask, rankBetween, spreadRanks, stepCard, TaskBoard, type TaskBoardProps, type TaskItem, type TaskPatch } from "./task-board";

const COLUMNS = [{ id: "a", title: "To do" }, { id: "b", title: "Doing", limit: 1 }, { id: "c", title: "Done", done: true }];
const [r1, r2, r3] = spreadRanks(3);
const TASKS: TaskItem[] = [
  { id: "1", key: "K-1", title: "Fix", column: "a", rank: r1, labels: ["bug"] },
  { id: "2", key: "K-2", title: "Test", column: "a", rank: r2 },
  { id: "3", key: "K-3", title: "Ship", column: "a", rank: r3 },
  { id: "4", key: "K-4", title: "Plan", column: "b", rank: r1 },
];
const apply = (tasks: TaskItem[], id: string, patch: TaskPatch) => tasks.map((t) => (t.id === id ? ({ ...t, ...patch } as TaskItem) : t));
const order = (tasks: TaskItem[], column = "a") => tasks.filter((t) => t.column === column).sort(byRank).map((t) => t.id).join("");

let outside: (change: (tasks: TaskItem[]) => TaskItem[]) => void;
function Board({ onChange, first = TASKS, ...rest }: Partial<TaskBoardProps> & { first?: TaskItem[] }) {
  const [tasks, setTasks] = useState(first);
  outside = (change) => act(() => setTasks(change));
  return <TaskBoard columns={COLUMNS} labels={[{ id: "bug", label: "Bug" }]} tasks={tasks} onChange={(id, patch) => { const r = onChange?.(id, patch); if (r) return Promise.resolve(r).then(() => setTasks((t) => apply(t, id, patch))); setTasks((t) => apply(t, id, patch)); }} {...rest} />;
}
const region = (name: string) => screen.getByRole("region", { name });
const cards = (name: string) => [...region(name).querySelectorAll<HTMLElement>("[data-card]")].map((c) => c.querySelector('[data-part="open"]')!.textContent);
const card = (name: string) => screen.getByRole("button", { name });
const grip = (name: string) => screen.getByRole("button", { name: `Move ${name}` });
const press = (key: string, more = {}) => fireEvent.keyDown(document.activeElement!, { key, ...more });
const focus = (el: HTMLElement) => act(() => el.focus());
const settle = (ms = 1000) => act(() => vi.advanceTimersByTimeAsync(ms));
const said = () => screen.getAllByRole("status").map((s) => s.textContent).filter(Boolean);

beforeEach(() => {
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { act(() => void vi.runOnlyPendingTimers()); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("the order", () => {
  it("always finds a key in between, and it stays short", () => {
    let seed = 7;
    const list = [rankBetween("", null)];
    for (let i = 0; i < 3000; i++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const at = seed % (list.length + 1);
      const key = rankBetween(list[at - 1] ?? "", list[at] ?? null);
      if (at > 0) expect(key > list[at - 1]).toBe(true);
      if (at < list.length) expect(key < list[at]).toBe(true);
      list.splice(at, 0, key);
    }
    let end = "", start = rankBetween("", null);
    for (let i = 0; i < 5000; i++) { const e = rankBetween(end, null); expect(e > end).toBe(true); end = e; const s = rankBetween("", start); expect(s < start && s > "").toBe(true); start = s; }
    expect(Math.max(end.length, start.length)).toBeLessThanOrEqual(6);
    // Always into the same gap
    let near = rankBetween("a", null);
    for (let i = 0; i < 200; i++) { const n = rankBetween("a", near); expect(n > "a" && n < near).toBe(true); near = n; }
    // What never came from here must not hang it
    expect(rankBetween("a", "a") > "a").toBe(true);
    expect(rankBetween("a", "a0") > "a").toBe(true);
    expect([...spreadRanks(50_000)].slice(0, 3).every(Boolean)).toBe(true);
  });

  it("ends in one order when two people move at once, whichever arrives first", () => {
    // Both saw 1 2 3. One puts 3 in front of 2, the other puts 4 there
    const [one] = placeTask(TASKS, "3", { column: "a", before: "2" });
    const [other] = placeTask(TASKS, "4", { column: "a", before: "2" });
    const ab = apply(apply(TASKS, one.id, one.patch), other.id, other.patch);
    const ba = apply(apply(TASKS, other.id, other.patch), one.id, one.patch);
    expect(order(ab)).toBe("1342");
    expect(order(ba)).toBe(order(ab));
    expect(order([...ab].reverse())).toBe(order(ab));
  });

  it("changes one task per move, and gets between two that share a key", () => {
    expect(placeTask(TASKS, "4", { column: "a", before: "1" })).toHaveLength(1);
    const tied = TASKS.map((t) => (t.column === "a" ? { ...t, rank: "a" } : t));
    const moves = placeTask(tied, "4", { column: "a", before: "2" });
    expect(order(moves.reduce((l, m) => apply(l, m.id, m.patch), tied))).toBe("1423");
  });

  it("steps from card to card", () => {
    const lists = [["1", "2", "3"], [], ["4"]];
    expect(["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "End", "Home"].map((k) => stepCard(lists, "2", k))).toEqual(["3", "1", "4", null, "3", "1"]);
    expect(stepCard(lists, "4", "ArrowLeft")).toBe("1");
  });

  it("says when it is due, and finds by name, key and person", () => {
    expect(["2026-03-01", "2026-03-02", "2026-03-03", "2026-03-04", "2026-03-09"].map((d) => dueInWords(d, "2026-03-03").text)).toEqual(["2 days late", "1 day late", "Due today", "Due tomorrow", "Due Mar 9"]);
    expect(dueInWords("2026-03-01", "2026-03-03", true)).toEqual({ text: "Due Mar 1", late: false });
    const t = { ...TASKS[0], assignee: "m" };
    const find = (query: string, labels: string[] = []) => matchesTask(t, { query, labels }, () => "Mara");
    expect([find("fix mar"), find("k-1"), find("ship"), find("", ["bug"]), find("", ["x"])]).toEqual([true, true, false, true, false]);
  });
});

describe("the board", () => {
  it("moves a card with the keyboard, says where to, and takes it back", async () => {
    const onChange = vi.fn();
    render(<Board onChange={onChange} />);
    focus(grip("Fix"));
    press(" ");
    await settle();
    expect(said()[0]).toMatch(/^Fix picked up in To do, 1 of 3\. The arrow keys/);
    press("ArrowDown");
    await settle();
    expect(said()[0]).toBe("To do, 2 of 3");
    press("ArrowRight");
    expect(region("Doing").textContent).toContain("2 of 1, too many");
    expect(onChange).not.toHaveBeenCalled();
    press(" ");
    await settle();
    expect(cards("Doing")).toEqual(["Plan", "Fix"]);
    expect(onChange).toHaveBeenCalledExactlyOnceWith("1", { column: "b", rank: expect.any(String) });
    expect(document.activeElement).toBe(grip("Fix"));
    expect(said()[0]).toBe("Fix moved to Doing, 2 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Undo: move Fix" }));
    expect(cards("To do")).toEqual(["Fix", "Test", "Ship"]);
    expect(onChange).toHaveBeenLastCalledWith("1", { column: "a", rank: r1 });
    // Undo is switched off now, so the focus is on what can be done
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Redo: move Fix" }));
    press("z", { metaKey: true, shiftKey: true });
    expect(cards("Doing")).toEqual(["Plan", "Fix"]);
  });

  it("changes the order within a column with the mouse, and leaves it with Escape or where it was", async () => {
    const onChange = vi.fn();
    render(<Board onChange={onChange} />);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const at = ["Fix", "Test", "Ship"].indexOf(this.querySelector('[data-part="open"]')?.textContent ?? "");
      return new DOMRect(0, this.matches("[data-card]") && at >= 0 ? at * 50 : 0, 200, 40);
    });
    document.elementFromPoint = () => region("To do");
    const pull = (y: number) => { fireEvent.pointerDown(card("Fix"), { button: 0, isPrimary: true, pointerId: 1, pointerType: "mouse", clientX: 5, clientY: 5 }); fireEvent.pointerMove(window, { pointerId: 1, clientX: 9, clientY: y }); };
    const letGo = async () => { fireEvent.pointerUp(window, { pointerId: 1 }); await settle(); };
    pull(20);
    await letGo();
    pull(100);
    expect(card("Ship").closest<HTMLElement>("[data-card]")!.dataset.line).toBe("before");
    fireEvent.keyDown(window, { key: "Escape" });
    await letGo();
    expect(onChange).not.toHaveBeenCalled();
    pull(100);
    await letGo();
    expect(cards("To do")).toEqual(["Test", "Fix", "Ship"]);
    pull(300);
    await letGo();
    expect(cards("To do")).toEqual(["Test", "Ship", "Fix"]);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("puts a card back when the server says no, and forgets that move", async () => {
    render(<Board onChange={() => new Promise((_, no) => setTimeout(() => no(new Error("Ask Jon first.")), 200))} />);
    fireEvent.click(grip("Fix"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Doing" }));
    await settle(50);
    expect(cards("Doing")).toEqual(["Plan", "Fix"]);
    await settle(400);
    expect(cards("Doing")).toEqual(["Plan"]);
    expect(within(region("To do")).getByRole("alert").textContent).toBe("Ask Jon first.");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Undo" }).disabled).toBe(true);
  });

  it("keeps undo when others work on other tasks, and leaves alone what they changed", async () => {
    render(<Board />);
    fireEvent.click(grip("Fix"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Done" }));
    outside((t) => apply(t, "2", { column: "b" }));
    focus(card("Fix"));
    press("z", { ctrlKey: true });
    expect(cards("To do")).toEqual(["Fix", "Ship"]);
    press("z", { ctrlKey: true, shiftKey: true });
    outside((t) => apply(t, "1", { column: "b" }));
    press("z", { ctrlKey: true });
    await settle();
    expect(cards("Doing")).toContain("Fix");
    expect(said().join()).toContain("Can't take back: move Fix. Somebody else has changed it since");
  });

  it("is one tab stop with arrow keys, and a card opens and gives the focus back after it moved", async () => {
    render(<Board />);
    const stops = () => [...document.querySelectorAll<HTMLElement>("[data-card] [data-part]")].filter((e) => e.tabIndex === 0).length;
    expect(stops()).toBe(2);
    focus(card("Fix"));
    press("ArrowDown");
    expect(document.activeElement).toBe(card("Test"));
    expect(stops()).toBe(2);
    press("Enter");
    const panel = screen.getByRole("dialog");
    fireEvent.click(within(panel).getByRole("radio", { name: "Doing" }));
    expect(cards("Doing")).toEqual(["Plan", "Test"]);
    fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(card("Test"));
  });

  it("saves a text when its panel is closed, and an empty title is none", async () => {
    const onChange = vi.fn();
    render(<Board onChange={onChange} />);
    fireEvent.click(card("Fix"));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "  " } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Twice" } });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await settle();
    expect(onChange).toHaveBeenCalledExactlyOnceWith("1", { description: "Twice" });
  });

  it("adds one after the other, and gives a title back that wasn't saved", async () => {
    let fail = false;
    const onAdd = vi.fn(() => new Promise((ok, no) => setTimeout(() => (fail ? no(new Error("The tracker is full.")) : ok(null)), 100)));
    render(<Board onAdd={onAdd} />);
    fireEvent.click(screen.getByRole("button", { name: "Add task to To do" }));
    const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "New task in To do" });
    const add = (value: string) => { fireEvent.change(field(), { target: { value } }); press("Enter"); };
    expect(document.activeElement).toBe(field());
    add("One");
    add("Two");
    expect(document.activeElement).toBe(field());
    const [[a], [b]] = onAdd.mock.calls as unknown as [[{ title: string; rank: string }], [{ title: string; rank: string }]];
    expect([a.title, b.title]).toEqual(["One", "Two"]);
    expect(a.rank > r3 && b.rank > a.rank).toBe(true);
    await settle();
    fail = true;
    add("Three");
    await settle();
    expect(field().value).toBe("Three");
    expect(screen.getByText(/“Three” wasn't added\. The tracker is full\./)).toBeTruthy();
    press("Escape");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add task to To do" }));
  });

  it("drops behind the last card it shows, not behind the ones the filter hides", () => {
    const onChange = vi.fn();
    render(<Board onChange={onChange} filter={{ query: "i", labels: [] }} />);
    // Fix and Ship are shown, Test between them is hidden
    expect(cards("To do")).toEqual(["Fix", "Ship"]);
    expect(screen.getByText("2 of 4 tasks")).toBeTruthy();
    focus(grip("Ship"));
    press(" ");
    press("ArrowUp");
    press(" ");
    const { rank } = onChange.mock.calls[0][1] as TaskPatch;
    expect(rank! < r1).toBe(true);
  });

  it("asks before it deletes, and the focus goes to the next card", async () => {
    const onDelete = vi.fn((id: string) => outside((t) => t.filter((x) => x.id !== id)));
    render(<Board onDelete={onDelete} />);
    fireEvent.click(card("Fix"));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await settle();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await settle();
    expect(onDelete).toHaveBeenCalledExactlyOnceWith("1");
    expect(document.activeElement).toBe(card("Test"));
  });

  it("draws some of a long column, and only reads without handlers", () => {
    const many = spreadRanks(60).map((rank, i): TaskItem => ({ id: `m${i}`, title: `Task ${i}`, column: "a", rank }));
    render(<TaskBoard columns={COLUMNS} tasks={many} max={20} />);
    expect(cards("To do")).toHaveLength(20);
    fireEvent.click(screen.getByRole("button", { name: "40 more" }));
    expect(cards("To do")).toHaveLength(40);
    expect(screen.queryByRole("button", { name: /^(Move|Add|Undo)/ })).toBeNull();
    fireEvent.click(card("Task 0"));
    expect(within(screen.getByRole("dialog")).queryByRole("textbox")).toBeNull();
  });
});
