// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentQueue, depthOver, inLine, slotsOf, type AgentQueueProps, type WorkJob } from "./agent-queue";

const NOW = 1_000_000;
const job = (id: string, more: Partial<WorkJob> = {}): WorkJob => ({ id, name: `Job ${id}`, status: "queued", enqueuedAt: NOW - 10_000, ...more });
const running = (id: string, worker: string, more: Partial<WorkJob> = {}) => job(id, { status: "running", worker, startedAt: NOW - 4000, ...more });
const workers = ["w1", "w2", "w3"].map((id) => ({ id, name: `Runner ${id[1]}` }));
const jobs = [running("a", "w1"), running("b", "w2"), running("c", "w3"), job("d", { enqueuedAt: NOW - 8000 }), job("e", { enqueuedAt: NOW - 9000 }), job("f", { enqueuedAt: NOW - 1000, urgent: true })];
const Queue = (more: Partial<AgentQueueProps>) => <AgentQueue jobs={jobs} workers={workers} now={NOW} {...more} />;
const region = (name: string) => screen.getByRole("region", { name });
const names = (where: string) => within(region(where)).getAllByRole("button").filter((b) => b.dataset.card).map((b) => b.dataset.card).join("");

describe("inLine", () => {
  it("puts urgent jobs first and then whoever came first", () => expect(inLine(jobs).map((j) => j.id).join("")).toBe("fed"));
});

describe("slotsOf", () => {
  it("keeps the slot of a worker that is gone until its job is over", () => {
    const known = new Map(workers.map((w) => [w.id, w]));
    const two = workers.slice(0, 2);
    const slots = slotsOf(two, jobs, known);
    expect(slots.map((s) => s.job?.id)).toEqual(["a", "b", "c"]);
    expect(slots[2]).toMatchObject({ closing: true, worker: { name: "Runner 3" } });
    expect(slotsOf(two, jobs.map((j) => (j.id === "c" ? { ...j, status: "done" as const, endedAt: NOW } : j)), known)).toHaveLength(2);
  });
  it("loses no running job, however little is known about it", () => {
    const odd = [running("a", "w1"), running("b", "w1"), job("c", { status: "running" }), running("d", "nobody")];
    expect(slotsOf(workers, odd).flatMap((s) => s.job?.id ?? []).sort()).toEqual(["a", "b", "c", "d"]);
  });
});

describe("depthOver", () => {
  it("goes up when a job comes and down when it starts", () => {
    expect(depthOver([job("a", { enqueuedAt: 10 }), job("b", { enqueuedAt: 20, startedAt: 30, status: "running" })], 0, 50)).toEqual([{ at: 0, depth: 0 }, { at: 10, depth: 1 }, { at: 20, depth: 2 }, { at: 30, depth: 1 }, { at: 50, depth: 1 }]);
  });
  it("ends at the number of waiting jobs, also when a clock runs ahead or fields are missing", () => {
    const odd = [job("a", { enqueuedAt: NOW + 500 }), job("b", { enqueuedAt: 0 }), running("c", "w1", { startedAt: NOW + 900 }), running("d", "w2", { startedAt: undefined }), job("e", { status: "failed" })];
    expect(depthOver(odd, NOW - 1000, NOW).at(-1)).toEqual({ at: NOW, depth: 2 });
    expect(depthOver(odd, NOW - 1000, NOW)[0].depth).toBe(2);
  });
});

describe("AgentQueue", () => {
  it("adds and closes slots without losing a job", () => {
    const onSlotsChange = vi.fn();
    const { rerender } = render(Queue({ onSlotsChange }));
    fireEvent.click(screen.getByRole("button", { name: "One slot less" }));
    expect(onSlotsChange).toHaveBeenCalledWith(2);
    rerender(Queue({ onSlotsChange, workers: workers.slice(0, 2) }));
    expect(names("Slots")).toBe("abc");
    expect(within(region("Slots")).getByText("Runner 3, closes after this job")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "One slot more" }));
    expect(onSlotsChange).toHaveBeenLastCalledWith(3);
    rerender(Queue({ onSlotsChange, workers: [...workers, { id: "w4", name: "Runner 4" }] }));
    expect(names("Slots")).toBe("abc");
    expect(within(region("Slots")).getByText("Runner 4")).toBeTruthy();
    expect(screen.getByText("1 slot free")).toBeTruthy();
  });

  it("shows the same number in the list and on the chart", () => {
    const { rerender } = render(Queue({}));
    const same = (n: number) => {
      expect(region("Waiting").querySelector("header")!.textContent).toBe(`Waiting${n}`);
      expect(screen.getByRole("img", { name: /waiting now/ }).getAttribute("aria-label")).toMatch(new RegExp(`^${n} waiting now`));
    };
    same(3);
    rerender(Queue({ jobs: [...jobs.slice(0, 4), job("skew", { enqueuedAt: NOW + 60_000 })] }));
    same(2);
  });

  it("draws the next few and opens the rest", () => {
    render(Queue({ jobs: Array.from({ length: 400 }, (_, i) => job(`${i}`, { enqueuedAt: NOW - 9000 + i })) }));
    expect(within(region("Waiting")).getAllByRole("listitem")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "395 more" }));
    expect(within(region("Waiting")).getAllByRole("listitem")).toHaveLength(400);
  });

  it("is one tab stop with arrow keys, and keeps the focus on a job that moves to a slot", () => {
    const free = jobs.filter((j) => j.id !== "c");
    const { rerender } = render(Queue({ jobs: free }));
    const cards = () => [...document.querySelectorAll<HTMLElement>("[data-card]")];
    expect(cards().filter((c) => c.tabIndex === 0).map((c) => c.dataset.card)).toEqual(["f"]);
    act(() => cards()[0].focus());
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect((document.activeElement as HTMLElement).dataset.card).toBe("e");
    rerender(Queue({ jobs: free.map((j) => (j.id === "e" ? { ...j, status: "running" as const, worker: "w3", startedAt: NOW } : j)) }));
    expect(names("Slots")).toBe("abe");
    expect((document.activeElement as HTMLElement).dataset.card).toBe("e");
  });

  it("counts down a rate limit and says that nothing starts while paused", () => {
    const onPausedChange = vi.fn();
    const { rerender } = render(Queue({ rateLimits: [{ from: NOW - 5000, until: NOW + 24_000 }] }));
    expect(screen.getByText("Rate limited, goes on in 0:24")).toBeTruthy();
    rerender(Queue({ rateLimits: [{ from: NOW - 5000, until: NOW }], onPausedChange }));
    expect(screen.getByText("Every slot is busy")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(onPausedChange).toHaveBeenCalledWith(true);
    expect(screen.getByText("Paused, nothing new starts")).toBeTruthy();
  });

  it("offers in the details what can be done, and says why it failed", async () => {
    const onPromote = vi.fn(() => Promise.reject(new Error("It has just started.")));
    const onRetry = vi.fn();
    render(Queue({ jobs: [...jobs, job("g", { status: "failed", error: "No answer" })], onPromote, onRetry }));
    fireEvent.click(screen.getByRole("button", { name: /^Job f/ }));
    expect(screen.queryByRole("button", { name: "Move to front" })).toBeNull(); // it is next already
    fireEvent.click(screen.getByRole("button", { name: /^Job d/ }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Move to front" })));
    expect(onPromote).toHaveBeenCalledWith("d");
    expect(screen.getByRole("alert").textContent).toBe("It has just started.");
    fireEvent.click(screen.getByRole("button", { name: /^Job g/ }));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledWith("g");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
