// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sampleRun } from "@/gallery/sample-run";
import { activity, AgentRecap, recapLanes, tasksOf, type RecapTask } from "./agent-recap";

const H = 3_600_000;
const agent = { id: "a", name: "Scout" };
const task = (id: string, status: RecapTask["status"], at: number, more: Partial<RecapTask> = {}): RecapTask => ({ id, title: `Task ${id}`, agent, status, endedAt: at, ...more });
const tasks = [task("d1", "done", 1 * H), task("w2", "waiting", 5 * H), task("f1", "failed", 3 * H, { error: "Login refused" }), task("w1", "waiting", 2 * H), task("d2", "done", 4 * H)];
const base = { since: 0, until: 8 * H, now: 8 * H };
const lane = (name: string) => within(screen.getByRole("region", { name: new RegExp(`^${name}`) }));
const titles = (name: string) => lane(name).queryAllByRole("listitem").map((e) => e.querySelector(".ds-recap__title")!.textContent);
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("helpers", () => {
  it("sorts into lanes: who waited longest first, the rest from the newest", () => {
    const l = recapLanes([...tasks, task("old", "done", -1), task("late", "failed", 9 * H), task("r", "running", 2 * H), { ...task("n", "done", 0), endedAt: undefined }], 0, 8 * H);
    expect([l.waiting, l.failed, l.done].map((x) => x.map((t) => t.id))).toEqual([["w1", "w2"], ["f1"], ["d2", "d1"]]);
  });
  it("keeps what waits even if it asked before you left", () => {
    expect(recapLanes([task("w", "waiting", -5 * H)], 0).waiting).toHaveLength(1);
  });
  it("splits a run into what it asks and what its agents finished", () => {
    const t = tasksOf({ ...sampleRun(88_000), startedAt: 1000 });
    expect(t.map((x) => [x.id, x.status, x.at ?? x.endedAt])).toEqual([["merge", "waiting", 85_600], ["scout", "done", 32_000], ["coder", "done", 85_000], ["tester", "done", 79_000], ["writer", "done", 65_000]]);
  });
  it("draws a hill per event, higher where more happened", () => {
    const y = activity([50, 200, 202, 204], 400);
    expect(y(202)).toBeCloseTo(1);
    expect(y(50)).toBeGreaterThan(0.3);
    expect(y(50)).toBeLessThan(0.4);
    expect(y(120)).toBeLessThan(0.05);
    expect(activity([], 400)(10)).toBe(0);
    // Two hills that meet: the peak between them is the highest point, and only there
    const two = activity([100, 110], 400);
    expect(two(105)).toBeCloseTo(1);
    expect(two(100)).toBeLessThan(0.99);
  });
});

describe("AgentRecap", () => {
  it("reaches the first item that needs you first", () => {
    render(<AgentRecap tasks={tasks} {...base} onApprove={() => {}} onRetry={() => {}} onOpen={() => {}} />);
    const root = screen.getByRole("region", { name: "While you were away" });
    const first = root.querySelector<HTMLElement>("button, a[href], input, [tabindex='0']")!;
    expect(first.closest("li")!.textContent).toContain("Task w1");
  });

  it("takes the same room at any volume, and turns pages in place", () => {
    const wall = Array.from({ length: 300 }, (_, i) => task(`x${i}`, i < 7 ? "waiting" : i < 9 ? "failed" : "done", i * 1000));
    render(<AgentRecap tasks={wall} {...base} onApprove={() => {}} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3 + 2 + 3);
    expect(document.querySelector<HTMLElement>(".ds-recap__lanes")!.style.getPropertyValue("--slots")).toBe("3");
    expect(titles("Needs you")).toEqual(["Task x0", "Task x1", "Task x2"]);
    fireEvent.click(button("4 more: Needs you"));
    expect(titles("Needs you")).toEqual(["Task x3", "Task x4", "Task x5"]);
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Approve: Task x3");
    // The button is gone on the last page. The focus isn't
    fireEvent.click(button("1 more: Needs you"));
    expect(titles("Needs you")).toEqual(["Task x6"]);
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Approve: Task x6");
    fireEvent.click(button("Back: Needs you"));
    expect(titles("Needs you")).toHaveLength(3);
  });

  it("answers on the card, keeps it in place, and takes it back on the same button", async () => {
    const onApprove = vi.fn(async () => {});
    const onUndo = vi.fn(async () => {});
    const { rerender } = render(<AgentRecap tasks={tasks.map((t) => (t.id === "w1" ? { ...t, action: "Merge", did: "Merged" } : t))} {...base} onApprove={onApprove} onUndo={onUndo} />);
    const go = button("Merge: Task w1");
    act(() => go.focus());
    await act(async () => { fireEvent.click(go); fireEvent.click(go); });
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(titles("Needs you")).toEqual(["Task w1", "Task w2"]);
    expect(lane("Needs you").getByText("Merged")).toBeTruthy();
    expect(lane("Needs you").getByRole("heading").textContent).toBe("Needs you1");
    expect(document.activeElement).toBe(button("Undo: Task w1"));
    // The second click of a double click doesn't undo it
    fireEvent.click(button("Undo: Task w1"), { detail: 2 });
    expect(onUndo).not.toHaveBeenCalled();
    // It moves on, and the card still stays
    rerender(<AgentRecap tasks={tasks.map((t) => (t.id === "w1" ? { ...t, status: "running" as const, did: "Merged" } : t))} {...base} onApprove={onApprove} onUndo={onUndo} />);
    expect(titles("Needs you")).toEqual(["Task w1", "Task w2"]);
    await act(async () => fireEvent.click(button("Undo: Task w1")));
    expect(onUndo).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }), "approve");
    expect(screen.queryByText("Merged")).toBeNull();
  });

  it("asks again when an answered task comes back with a question", async () => {
    const at = (status: RecapTask["status"]) => <AgentRecap tasks={[task("w", status, 1)]} {...base} onApprove={() => {}} />;
    const { rerender } = render(at("waiting"));
    await act(async () => fireEvent.click(button("Approve: Task w")));
    expect(screen.queryByRole("button")).toBeNull();
    rerender(at("running"));
    rerender(at("waiting"));
    expect(button("Approve: Task w")).toBeTruthy();
  });

  it("says why an action failed, and the card stays as it was", async () => {
    render(<AgentRecap tasks={tasks} {...base} onRetry={() => Promise.reject(new Error("Still no access."))} />);
    await act(async () => fireEvent.click(button("Retry: Task f1")));
    expect(lane("Failed").getByRole("alert").textContent).toBe("Still no access.");
    expect(button("Retry: Task f1")).toBeTruthy();
  });

  it("offers Open where there is nothing else to do, and opens from the title where there is", () => {
    const onOpen = vi.fn();
    render(<AgentRecap tasks={tasks} {...base} onApprove={() => {}} onOpen={onOpen} />);
    fireEvent.click(button("Task w1"));
    fireEvent.click(button("Open: Task d2"));
    expect(onOpen.mock.calls.map(([t]) => t.id)).toEqual(["w1", "d2"]);
  });

  it("adds what comes in at its place, but not under a pointer", () => {
    const more = [...tasks, task("d9", "done", 6 * H)];
    const { rerender } = render(<AgentRecap tasks={tasks} {...base} />);
    fireEvent.pointerEnter(screen.getByRole("region", { name: "While you were away" }));
    rerender(<AgentRecap tasks={more} {...base} />);
    expect(titles("Done")).toEqual(["Task d2", "Task d1", "Task d9"]);
    fireEvent.pointerLeave(screen.getByRole("region", { name: "While you were away" }));
    rerender(<AgentRecap tasks={[...more, task("d8", "done", 7 * H)]} {...base} />);
    expect(titles("Done")).toEqual(["Task d8", "Task d9", "Task d2"]);
  });

  it("reports the moment of the card that has the focus", () => {
    const onCursorChange = vi.fn();
    render(<AgentRecap tasks={tasks} {...base} onApprove={() => {}} onCursorChange={onCursorChange} />);
    act(() => button("Approve: Task w2").focus());
    expect(onCursorChange).toHaveBeenLastCalledWith(5 * H);
    act(() => button("Approve: Task w2").blur());
    expect(onCursorChange).toHaveBeenLastCalledWith(null);
  });

  it("can be the curve alone, and says when nothing happened or is loading", () => {
    const { rerender } = render(<AgentRecap tasks={tasks} {...base} lanes={false} />);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    rerender(<AgentRecap tasks={[]} {...base} />);
    expect(screen.getByText("Nothing finished, and nothing needs you.")).toBeTruthy();
    rerender(<AgentRecap tasks={[]} {...base} loading />);
    expect(screen.getByRole("region", { name: "While you were away" }).getAttribute("aria-busy")).toBe("true");
    rerender(<AgentRecap tasks={tasks.slice(0, 1)} {...base} />);
    expect(screen.getByText("Nothing needs you.")).toBeTruthy();
  });
});

describe("what is said", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it("is what was done, and what is left", async () => {
    render(<AgentRecap tasks={tasks} {...base} onApprove={async () => {}} />);
    await act(async () => fireEvent.click(button("Approve: Task w1")));
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("status").textContent).toBe("Approved: Task w1. 1 needs you, 1 failed, 2 done");
  });
});
