// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentTaskQueue, dropPlace, moveJob, timeLeft, type AgentTaskQueueProps, type QueueJob } from "./agent-task-queue";

const NOW = Date.UTC(2026, 2, 3, 14, 30);
const job = (id: string, more: Partial<QueueJob> = {}): QueueJob => ({ id, title: `Job ${id}`, eta: 10_000, ...more });
const four = ["a", "b", "c", "d"].map((id) => job(id));
const agent = { id: "support", name: "Support agent" };
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const cards = () => [...document.querySelectorAll<HTMLElement>("[data-job]:not([data-gone])")];
const order = () => cards().map((c) => c.dataset.job).join("");
let finish = () => {};
function Queue({ first = four, onJobsChange, ...rest }: Partial<AgentTaskQueueProps> & { first?: QueueJob[] }) {
  const [jobs, setJobs] = useState(first);
  finish = () => setJobs((j) => j.slice(1));
  return <AgentTaskQueue agent={agent} jobs={jobs} now={NOW} {...rest} onJobsChange={(next, change) => (setJobs(next), onJobsChange?.(next, change))} />;
}
/** Takes the grip of a job and pulls it down. useDrag swallows the click after a drag until the next tick */
function drag(id: string, dy: number) {
  if (!vi.isFakeTimers()) vi.useFakeTimers();
  fireEvent.pointerDown(button(`Move Job ${id}`), { button: 0, isPrimary: true, pointerId: 1, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(window, { pointerId: 1, clientX: 0, clientY: dy });
}
afterEach(() => {
  if (vi.isFakeTimers()) act(() => void vi.runOnlyPendingTimers());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("moveJob", () => {
  const ids = (jobs: QueueJob[]) => jobs.map((j) => j.id).join("");
  it("never moves the job the agent is on, or anything before it", () => {
    expect(ids(moveJob(four, "d", 1))).toBe("adbc");
    expect(ids(moveJob(four, "b", 3))).toBe("acdb");
    expect(ids(moveJob(four, "c", 0))).toBe("acbd");
    expect(ids(moveJob(four, "b", 99))).toBe("acdb");
    expect(moveJob(four, "a", 2)).toBe(four);
    expect(moveJob(four, "b", 1)).toBe(four);
    expect(moveJob(four, "gone", 2)).toBe(four);
  });
});

describe("dropPlace", () => {
  it("changes places once the card is halfway over the next one", () => {
    // 100 high, then two of 48. The dragged card is 48 as well and starts at 106
    expect(dropPlace([100, 48, 48], 106, 48)).toBe(1);
    expect(dropPlace([100, 48, 48], 132, 48)).toBe(1);
    expect(dropPlace([100, 48, 48], 134, 48)).toBe(2);
    expect(dropPlace([100, 48, 48], 900, 48)).toBe(3);
    expect(dropPlace([100, 48, 48], -300, 48)).toBe(1);
  });
});

describe("timeLeft", () => {
  it("takes off what the first one has had, and says when some don't know", () => {
    expect(timeLeft(four, 4000)).toEqual({ ms: 36_000, partly: false });
    expect(timeLeft([job("a"), job("b", { eta: undefined })], 60_000)).toEqual({ ms: 0, partly: true });
  });
});

describe("AgentTaskQueue", () => {
  it("opens by moving the cards it has", () => {
    const onOpenChange = vi.fn();
    render(<Queue onOpenChange={onOpenChange} />);
    const before = cards();
    expect(before).toHaveLength(4);
    // Only the first one can be read or reached while they lie on top of each other
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
    fireEvent.click(button("Show all"));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(button("Stack").getAttribute("aria-expanded")).toBe("true");
    expect(cards()).toEqual(before);
    expect(cards().some((c) => c.inert)).toBe(false);
    fireEvent.click(button("Stack"));
    expect(cards()).toEqual(before);
  });

  it("reorders with the arrow keys and keeps the focus on the job", () => {
    const onJobsChange = vi.fn();
    render(<Queue defaultOpen onJobsChange={onJobsChange} />);
    act(() => button("Move Job d").focus());
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(order()).toBe("abdc");
    expect(onJobsChange).toHaveBeenCalledWith(expect.anything(), { type: "move", id: "d" });
    expect(document.activeElement).toBe(button("Move Job d"));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(order()).toBe("adbc");
    // The first place is taken by the one that runs
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(order()).toBe("adbc");
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(order()).toBe("abcd");
  });

  it("reorders by dragging, and Escape puts it back", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48); // measured in the first render
    const onJobsChange = vi.fn();
    render(<Queue defaultOpen onJobsChange={onJobsChange} />);
    drag("b", 70);
    expect(order()).toBe("acbd");
    expect(onJobsChange).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(order()).toBe("abcd");
    drag("b", 70);
    fireEvent.pointerUp(window, { pointerId: 1 });
    expect(onJobsChange).toHaveBeenCalledExactlyOnceWith([four[0], four[2], four[1], four[3]], { type: "move", id: "b" });
  });

  it("gives up a drag when that job begins", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48); // measured in the first render
    const onJobsChange = vi.fn();
    render(<Queue defaultOpen onJobsChange={onJobsChange} />);
    drag("b", 70);
    expect(order()).toBe("acbd");
    act(() => finish());
    expect(order()).toBe("bcd");
    fireEvent.pointerUp(window, { pointerId: 1 });
    expect(onJobsChange).not.toHaveBeenCalled();
  });

  it("runs a job next, takes one out, and brings it back to its place", () => {
    render(<Queue defaultOpen />);
    expect(screen.queryByRole("button", { name: "Run next: Job b" })).toBeNull();
    fireEvent.click(button("Run next: Job d"));
    expect(order()).toBe("adbc");
    fireEvent.click(button("Remove Job b"));
    expect(order()).toBe("adc");
    expect(document.activeElement).toBe(button("Remove Job c"));
    fireEvent.click(button("Undo"));
    expect(order()).toBe("adbc");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    fireEvent.click(button("Remove Job c"));
    fireEvent.click(button("Remove Job b"));
    fireEvent.click(button("Remove Job d"));
    expect(order()).toBe("a");
    expect(document.activeElement).not.toBe(document.body);
  });

  it("offers Undo until the agent goes on to the next job", () => {
    render(<Queue defaultOpen />);
    fireEvent.click(button("Remove Job c"));
    expect(button("Undo")).toBeTruthy();
    act(() => finish());
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("asks to hold the queue only while someone looks at the open list", () => {
    const onHoldChange = vi.fn();
    const { unmount } = render(<Queue onHoldChange={onHoldChange} done={7} />);
    const list = screen.getByRole("list");
    fireEvent.pointerEnter(list);
    expect(onHoldChange).not.toHaveBeenCalled();
    fireEvent.click(button("Show all"));
    expect(onHoldChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByText("The next job waits while you look")).toBeTruthy();
    fireEvent.pointerLeave(list);
    expect(onHoldChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByText(/done today/).textContent).toBe("7 done today");
    act(() => button("Move Job b").focus());
    expect(onHoldChange).toHaveBeenLastCalledWith(true);
    unmount();
    expect(onHoldChange).toHaveBeenLastCalledWith(false);
  });

  it("says how far it is, and when it takes longer than expected", () => {
    const { rerender } = render(<AgentTaskQueue agent={agent} jobs={[job("a", { eta: 28_000 })]} progress={0.62} startedAt={NOW - 17_000} now={NOW} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("62");
    expect(screen.getByText("17s of about 28s")).toBeTruthy();
    rerender(<AgentTaskQueue agent={agent} jobs={[job("a", { eta: 28_000 })]} progress={1} startedAt={NOW - 41_000} now={NOW} />);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("img", { name: "Done" })).toBeTruthy();
    expect(screen.getByText("41s, expected 28s")).toBeTruthy();
  });

  it("folds a long list, and can only be read without a handler", () => {
    render(<AgentTaskQueue agent={agent} jobs={Array.from({ length: 40 }, (_, i) => job(`${i}`))} defaultOpen now={NOW} />);
    expect(cards()).toHaveLength(6);
    expect(screen.queryByRole("button", { name: /Move|Remove/ })).toBeNull();
    fireEvent.click(button("Show 34 more"));
    expect(cards()).toHaveLength(40);
  });

  it("says what will be here while there is nothing", () => {
    render(<AgentTaskQueue agent={agent} jobs={[]} />);
    expect(screen.getByText(/New jobs for Support agent/)).toBeTruthy();
  });
});
