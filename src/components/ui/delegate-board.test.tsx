// @vitest-environment jsdom
import { BoardCard, BoardColumn, BoardColumns, BoardGrip, BoardVoice, useBoard } from "@/kernel";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { busyUntil, DelegateBoard, nextUp, type DelegateBoardProps, type DelegateTask } from "./delegate-board";

const grip = (name: string) => screen.getByRole("button", { name: `Move ${name}` });
const region = (name: string) => screen.getByRole("region", { name });
/** jsdom draws nothing, so it can't say what is under the pointer */
const under = (el: Element | null) => void (document.elementFromPoint = () => el);
/** Takes a card and holds it over an element. useDrag swallows the click after a drag until the next tick */
function hold(from: Element, over: Element | null, pointerType = "mouse") {
  if (!vi.isFakeTimers()) vi.useFakeTimers();
  under(over);
  fireEvent.pointerDown(from, { button: 0, isPrimary: true, pointerId: 1, pointerType, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(window, { pointerId: 1, clientX: 90, clientY: 30 });
}
const letGo = () => fireEvent.pointerUp(window, { pointerId: 1 });
afterEach(() => {
  if (vi.isFakeTimers()) act(() => void vi.runOnlyPendingTimers());
  vi.useRealTimers();
});

const names = { a: "Todo", b: "Doing", c: "Closed", d: "Done" };
const columns = Object.entries(names).map(([id, title]) => ({ id, title }));
function Kanban({ onMove, wait }: { onMove?: (id: string, to: string) => unknown; wait?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [cards, setCards] = useState([{ id: "1", title: "Fix", column: "a" }, { id: "2", title: "Test", column: "a" }]);
  const board = useBoard({
    root, columns, cards, can: (_, to) => to !== "c", note: (_, to) => (to === "d" ? "ends it" : undefined),
    onMove: async (id, to) => { const answer = onMove?.(id, to); if (!wait) setCards((all) => all.map((c) => (c.id === id ? { ...c, column: to } : c))); await answer; },
  });
  return (
    <BoardColumns ref={root} template="1fr 1fr">
      {columns.map((k) => <BoardColumn key={k.id} board={board} id={k.id} title={k.title}>{cards.filter((c) => board.columnOf(c.id) === k.id).map((c) => <BoardCard key={c.id} board={board} id={c.id}><b>{c.title}</b><BoardGrip board={board} id={c.id} /></BoardCard>)}</BoardColumn>)}
      <BoardVoice board={board} />
    </BoardColumns>
  );
}
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
const said = () => screen.getByRole("status").textContent;
const settle = () => act(async () => void (vi.isFakeTimers() ? await vi.advanceTimersByTimeAsync(10) : await new Promise((r) => setTimeout(r)))); // the announcer waits a tick

describe("the board", () => {
  it("moves a card by keyboard, says so, and keeps the focus on it", async () => {
    vi.useFakeTimers();
    const onMove = vi.fn();
    render(<Kanban onMove={onMove} />);
    act(() => grip("Fix").focus());
    press(" ");
    await settle();
    expect(said()).toMatch(/^Fix picked up in Todo\. The arrow keys/);
    press("ArrowRight");
    expect(region("Doing").dataset.target).toBe("true");
    press("ArrowRight"); // Closed takes nothing and is passed over
    await settle();
    expect(said()).toBe("Done, ends it");
    expect(onMove).not.toHaveBeenCalled();
    press(" ");
    await settle();
    expect(onMove).toHaveBeenCalledExactlyOnceWith("1", "d");
    expect(within(region("Done")).getByText("Fix")).toBeTruthy();
    expect(document.activeElement).toBe(grip("Fix"));
    expect(said()).toBe("Fix moved to Done");
  });

  it("puts a card back with Escape, and when the focus leaves", async () => {
    vi.useFakeTimers();
    const onMove = vi.fn();
    render(<Kanban onMove={onMove} />);
    act(() => grip("Fix").focus());
    press(" ");
    press("End");
    press("Escape");
    await settle();
    expect(said()).toBe("Fix is back in Todo");
    press(" ");
    press("ArrowDown");
    act(() => grip("Test").focus());
    expect(document.querySelector("[data-held], [data-target]")).toBeNull();
    expect(onMove).not.toHaveBeenCalled();
  });

  it("moves a card by mouse, from anywhere on it but its buttons", async () => {
    const onMove = vi.fn();
    render(<Kanban onMove={onMove} />);
    hold(screen.getByText("Fix"), region("Closed"));
    expect(region("Closed").dataset.target).toBeUndefined();
    letGo();
    expect(onMove).not.toHaveBeenCalled();
    hold(screen.getByText("Fix"), region("Doing"));
    expect(region("Doing").dataset.target).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    letGo();
    expect(onMove).not.toHaveBeenCalled();
    hold(screen.getByText("Fix"), region("Doing"));
    letGo();
    await settle();
    expect(onMove).toHaveBeenCalledExactlyOnceWith("1", "b");
  });

  it("leaves a finger on the card to scrolling, and takes it on the grip", async () => {
    const onMove = vi.fn();
    render(<Kanban onMove={onMove} />);
    hold(screen.getByText("Fix"), region("Doing"), "touch");
    letGo();
    expect(onMove).not.toHaveBeenCalled();
    hold(grip("Fix"), region("Doing"), "touch");
    letGo();
    await settle();
    expect(onMove).toHaveBeenCalledExactlyOnceWith("1", "b");
  });

  it("lists the places it can go to when the grip is pressed", async () => {
    const onMove = vi.fn();
    render(<Kanban onMove={onMove} />);
    fireEvent.click(grip("Test"));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Doing", "Doneends it"]);
    fireEvent.click(screen.getByRole("menuitem", { name: /Done/ }));
    await settle();
    expect(onMove).toHaveBeenCalledExactlyOnceWith("2", "d");
    expect(document.activeElement).toBe(grip("Test"));
  });

  it("shows a move at once, can't send it twice, and takes it back with the reason", async () => {
    let refuse = (_: Error) => {};
    const onMove = vi.fn(() => new Promise((_, no) => (refuse = no)));
    render(<Kanban onMove={onMove} wait />);
    fireEvent.click(grip("Fix"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Doing" }));
    expect(within(region("Doing")).getByText("Fix")).toBeTruthy();
    fireEvent.click(grip("Fix"));
    fireEvent.click(screen.getByRole("menuitem", { name: /Done/ }));
    expect(onMove).toHaveBeenCalledTimes(1);
    refuse(new Error("Doing is full."));
    await settle();
    expect(within(region("Todo")).getByRole("alert").textContent).toBe("Doing is full.");
    expect(within(region("Todo")).getByText("Fix")).toBeTruthy();
  });
});

const NOW = new Date(2026, 2, 3, 14, 6).getTime();
const MIN = 60_000;
const agents = [{ id: "scout", name: "Scout", current: { title: "Reading", until: NOW + 8 * MIN } }, { id: "writer", name: "Writer" }];
const task = (id: string, minutes: number, agentId?: string): DelegateTask => ({ id, title: `Task ${id}`, estimate: minutes * MIN, agentId });
const three = [task("a", 10), task("b", 20), task("c", 5)];

describe("busyUntil and nextUp", () => {
  it("adds the queue to what the agent does now", () => {
    expect(busyUntil(agents[0], [task("a", 10, "scout"), task("b", 20), task("c", 5, "scout")], NOW)).toBe(NOW + 23 * MIN);
    expect(busyUntil(agents[1], three, NOW)).toBe(NOW);
    expect(busyUntil({ ...agents[0], current: { title: "Over", until: NOW - MIN } }, [], NOW)).toBe(NOW);
  });
  it("gives the first task to whoever is free first", () => {
    expect(nextUp(agents, three, NOW)).toEqual({ id: "a", to: "writer" });
    expect(nextUp(agents, [task("a", 10, "writer"), ...three.slice(1)], NOW)).toEqual({ id: "b", to: "scout" });
    expect(nextUp(agents, [task("a", 10, "left the team")], NOW)).toEqual({ id: "a", to: "writer" });
    expect(nextUp(agents, [], NOW)).toBeNull();
    expect(nextUp([], three, NOW)).toBeNull();
  });
});

describe("DelegateBoard", () => {
  function Dispatch({ first = three, onAssign, ...rest }: Partial<DelegateBoardProps> & { first?: DelegateTask[] }) {
    const [tasks, setTasks] = useState(first);
    return <DelegateBoard agents={agents} tasks={tasks} now={NOW} {...rest} onAssign={(id, to) => (setTasks((l) => l.map((t) => (t.id === id ? { ...t, agentId: to ?? undefined } : t))), onAssign?.(id, to))} />;
  }
  const hand = (id: string) => screen.getByRole("button", { name: `Hand out Task ${id}` });
  const busy = (name: string) => within(region(name)).getByText(/^(Free|Busy until .*)$/).textContent;
  const count = () => screen.queryAllByRole("button", { name: /^Hand out/ }).length;

  it("previews exactly what a drop then does", () => {
    render(<Dispatch />);
    expect([busy("Scout"), busy("Writer")]).toEqual(["Busy until 2:14 PM", "Free"]);
    hold(screen.getByText("Task b"), region("Scout"));
    const preview = busy("Scout");
    expect(preview).toBe("Busy until 2:34 PM");
    expect(screen.getByText("Scout, busy until 2:34 PM")).toBeTruthy(); // on the card, which covers the agent
    letGo();
    expect(within(region("Scout")).getByText("Task b")).toBeTruthy();
    expect(busy("Scout")).toBe(preview);
  });

  it("previews both agents when a task goes from one to the other", () => {
    render(<Dispatch first={[task("a", 10, "scout")]} />);
    expect(busy("Scout")).toBe("Busy until 2:24 PM");
    hold(screen.getByText("Task a"), region("Writer"));
    expect([busy("Scout"), busy("Writer")]).toEqual(["Busy until 2:14 PM", "Busy until 2:16 PM"]);
    letGo();
    expect([busy("Scout"), busy("Writer")]).toEqual(["Busy until 2:14 PM", "Busy until 2:16 PM"]);
  });

  it("hands out by number, and takes back from the list", () => {
    const onAssign = vi.fn();
    render(<Dispatch onAssign={onAssign} />);
    act(() => hand("c").focus());
    press("2");
    expect(onAssign).toHaveBeenCalledExactlyOnceWith("c", "writer");
    expect(document.activeElement).toBe(hand("c"));
    press("7"); // there is no seventh agent
    expect(onAssign).toHaveBeenCalledTimes(1);
    fireEvent.click(hand("c"));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Unassigned", "ScoutBusy until 2:19 PM"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Unassigned" }));
    expect(onAssign).toHaveBeenLastCalledWith("c", null);
  });

  it("hands out one after the other in Auto, and stops halfway without losing a task", async () => {
    vi.useFakeTimers();
    const onAssign = vi.fn();
    render(<Dispatch onAssign={onAssign} />);
    fireEvent.click(screen.getByRole("switch", { name: "Auto" }));
    expect(busy("Writer")).toBe("Busy until 2:16 PM"); // seen before it happens
    expect(onAssign).not.toHaveBeenCalled();
    await act(async () => void (await vi.advanceTimersByTimeAsync(1500)));
    expect(onAssign.mock.calls).toEqual([["a", "writer"]]);
    fireEvent.click(screen.getByRole("switch", { name: "Auto" }));
    await act(async () => void (await vi.advanceTimersByTimeAsync(9000)));
    expect(onAssign).toHaveBeenCalledTimes(1);
    expect(count()).toBe(3);
    expect(within(region("Unassigned")).getAllByRole("listitem")).toHaveLength(2);
  });

  it("turns Auto off when a task can't be handed out", async () => {
    vi.useFakeTimers();
    const onAssign = vi.fn(() => Promise.reject(new Error("No access.")));
    render(<DelegateBoard agents={agents} tasks={three} now={NOW} defaultMode="auto" onAssign={onAssign} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(9000)));
    expect(onAssign).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toBe("No access.");
    expect(screen.getByRole<HTMLInputElement>("switch", { name: "Auto" }).checked).toBe(false);
    expect(count()).toBe(3);
  });

  it("folds long lists, and the focus isn't lost when a task goes under the fold", () => {
    render(<Dispatch first={[...["q", "r", "s"].map((id) => task(id, 5, "writer")), ...three]} limit={2} />);
    expect(within(region("Unassigned")).getByRole("button", { name: "1 more" })).toBeTruthy();
    act(() => hand("a").focus());
    press("2");
    expect(within(region("Writer")).getByRole("button", { name: "1 more" })).toBeTruthy();
    expect(document.activeElement).toBe(hand("b"));
  });

  it("can only be read without a handler", () => {
    render(<DelegateBoard agents={agents} tasks={three} now={NOW} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});
