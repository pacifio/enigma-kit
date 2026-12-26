// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { InboxTask } from "./agent-inbox";
import { AwaySummary, wasAway, whatHappened } from "./away-summary";

const MIN = 60_000;
const until = 200 * MIN;
const since = until - 134 * MIN;
const task = (id: string, status: InboxTask["status"], endedAt?: number, more: Partial<InboxTask> = {}): InboxTask => ({ id, title: `Task ${id}`, agent: { id: "a", name: "Scout" }, status, endedAt, ...more });
const all = [task("ok", "done", until - MIN), task("bad", "failed", until - 2 * MIN, { error: "No key." }), task("ask", "waiting")];
const titles = () => [...document.querySelectorAll(".ds-away__title")].map((e) => e.textContent!.replace("Task ", ""));
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("what counts", () => {
  it("ten minutes away, not two", () => {
    expect(wasAway(0, 2 * MIN)).toBe(false);
    expect(wasAway(0, 10 * MIN)).toBe(true);
    expect(wasAway(0, 2 * MIN, MIN)).toBe(true);
  });
  it("only what waits, or ended in between", () => {
    const list = [...all, task("before", "done", since - 1), task("after", "failed", until + 1), task("unknown", "done"), task("run", "running")];
    expect(whatHappened(list, since, until).map((t) => t.id)).toEqual(["ok", "bad", "ask"]);
  });
});

describe("AwaySummary", () => {
  it("does not appear for a two-minute break", () => {
    const { container } = render(<AwaySummary tasks={all} since={until - 2 * MIN} until={until} />);
    expect(container.innerHTML).toBe("");
  });

  it("says how long, and puts what needs you first with one fitting action per row", () => {
    render(<AwaySummary tasks={all} since={since} until={until} onReview={() => {}} onRetry={() => {}} onOpen={() => {}} />);
    expect(screen.getByRole("heading").textContent).toBe("While you were away 2h 14m");
    expect(titles()).toEqual(["ask", "bad", "ok"]);
    expect([...document.querySelectorAll("[data-action]")].map((b) => b.getAttribute("aria-label"))).toEqual(["Review: Task ask", "Retry: Task bad", "Open: Task ok"]);
  });

  it("renders no button without a handler", () => {
    render(<AwaySummary tasks={all} since={since} until={until} />);
    expect(document.querySelectorAll("[data-action]")).toHaveLength(0);
  });

  it("folds into a divider at the same place, tells the caller, and opens again where it was left", () => {
    const onOpenChange = vi.fn();
    render(<AwaySummary tasks={all} since={since} until={until} onOpen={() => {}} onOpenChange={onOpenChange} />);
    const card = screen.getByRole("region");
    const top = card.querySelector(".ds-away__top");
    button("Open: Task bad").focus();
    fireEvent.keyDown(button("Open: Task bad"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    // Same card, same first line: it wasn't taken out of the thread
    expect(screen.getByRole("region")).toBe(card);
    expect(card.querySelector(".ds-away__top")).toBe(top);
    expect(card.querySelector(".ds-fold")!.hasAttribute("inert")).toBe(true);
    const line = button(/You were away for 2h 14m.*1 needs you/);
    expect(document.activeElement).toBe(line);
    fireEvent.click(line);
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(document.activeElement).toBe(button("Open: Task bad"));
    fireEvent.click(button("Got it"));
    expect(document.activeElement).toBe(button(/You were away/));
  });

  it("keeps a row in place when it is answered, and adds nothing that began to wait later", () => {
    const props = { since, until, onReview: () => {} };
    const { rerender } = render(<AwaySummary {...props} tasks={all} />);
    button("Review: Task ask").focus();
    rerender(<AwaySummary {...props} tasks={[task("new", "waiting"), task("ok", "done", until - MIN), task("bad", "waiting"), task("ask", "running")]} />);
    expect(titles()).toEqual(["ask", "bad", "ok"]);
    expect(screen.getByText("Running")).toBeTruthy();
    // Its button is gone: the focus goes to the next one instead of the page
    expect(document.activeElement).toBe(button("Review: Task bad"));
  });

  it("waits for the whole list before it settles", () => {
    const { rerender } = render(<AwaySummary tasks={[]} since={since} until={until} loading />);
    expect(screen.queryByText(/Nothing finished/)).toBeNull();
    rerender(<AwaySummary tasks={all} since={since} until={until} />);
    expect(titles()).toEqual(["ask", "bad", "ok"]);
  });

  it("sends Retry once, says why it failed, and says so when it worked", async () => {
    let fail = (_: Error) => {};
    const onRetry = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    const { rerender } = render(<AwaySummary tasks={all} since={since} until={until} onRetry={onRetry} />);
    fireEvent.click(button("Retry: Task bad"));
    fireEvent.click(button("Retry: Task bad"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("Still no key.")));
    expect(screen.getByRole("alert").textContent).toBe("Still no key.");
    rerender(<AwaySummary tasks={all} since={since} until={until} onRetry={() => {}} />);
    await act(async () => fireEvent.click(button("Retry: Task bad")));
    expect(screen.getByText("Started again")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: /Retry/ })).toBeNull();
  });

  it("shows a few of many and moves on to the first new one", () => {
    render(<AwaySummary tasks={Array.from({ length: 60 }, (_, i) => task(String(i), "done", until - i))} since={since} until={until} onOpen={() => {}} />);
    expect(titles()).toHaveLength(4);
    fireEvent.click(button("Show 56 more"));
    expect(titles()).toHaveLength(60);
    expect(document.activeElement).toBe(button("Open: Task 4"));
  });

  it("says so when nothing happened", () => {
    render(<AwaySummary tasks={[]} since={since} until={until} />);
    expect(screen.getByText("Nothing finished, and nothing needs you.")).toBeTruthy();
  });
});
