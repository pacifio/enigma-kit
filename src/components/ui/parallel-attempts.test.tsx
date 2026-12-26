// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bestOf, billOf, ParallelAttempts, type Attempt } from "./parallel-attempts";

const done = (id: string, score?: number, cost?: number): Attempt => ({ id, title: `Way ${id}`, model: "Large", status: "done", score, cost, startedAt: 0, endedAt: 65_000 });
const a = done("a", 70, 0.1);
const b = done("b", 94, 0.2);
const c: Attempt = { id: "c", title: "Way c", status: "running", progress: 0.6, step: "Running tests", startedAt: 0, cost: 0.05 };
const d: Attempt = { id: "d", title: "Way d", status: "failed", progress: 0.35, error: "The server ran out of memory", startedAt: 0, endedAt: 5_000, cost: 0.4 };
const row = (name: string) => screen.getByText(name).closest("li")!;
const order = () => [...document.querySelectorAll(".ds-tries__title")].map((e) => e.textContent);
const use = () => screen.queryByRole("button", { name: /^Use this one/ });
const pressed = () => screen.queryAllByRole("button", { pressed: true }).map((e) => e.querySelector(".ds-tries__title")!.textContent);

describe("helpers", () => {
  it("finds the best: the score, then the price, then the order", () => {
    expect(bestOf([a, b, c, d])!.id).toBe("b");
    expect(bestOf([done("x", 94, 0.3), b, done("y", 94, 0.2)])!.id).toBe("b");
    expect(bestOf([c, d])).toBeNull();
    expect(bestOf([done("x"), done("y")])).toBeNull();
    expect(bestOf([done("x"), d])!.id).toBe("x");
  });
  it("counts the losers and what isn't known", () => {
    const bill = billOf([a, b, d, { ...c, cost: undefined }, { id: "q", title: "Q", status: "queued" }]);
    expect(bill.cost).toBeCloseTo(0.7);
    expect(bill.unknown).toBe(1);
  });
});

describe("ParallelAttempts", () => {
  it("bills all of them, the failed one too", () => {
    const { rerender } = render(<ParallelAttempts task="Fix it" attempts={[a, b, d]} now={0} />);
    expect(screen.getByText("$0.70 for all 3")).toBeTruthy();
    rerender(<ParallelAttempts task="Fix it" attempts={[a, b, d, { ...c, cost: undefined }]} now={0} />);
    expect(screen.getByText("$0.70 for all 4 so far, unknown for 1")).toBeTruthy();
  });

  it("marks the best where it stands, and picks nothing while others run", () => {
    const { rerender } = render(<ParallelAttempts task="Fix it" attempts={[a, b, c]} now={10_000} onUse={() => {}} />);
    expect(within(row("Way b")).getByText("Best so far")).toBeTruthy();
    expect(use()).toBeNull();
    expect(within(row("Way c")).getByText("60%")).toBeTruthy();
    rerender(<ParallelAttempts task="Fix it" attempts={[a, b, { ...c, status: "done", score: 99, endedAt: 9_000 }]} now={10_000} onUse={() => {}} />);
    expect(order()).toEqual(["Way a", "Way b", "Way c"]);
    expect(within(row("Way c")).getByText("Best")).toBeTruthy();
    expect(pressed()).toEqual(["Way c"]);
    expect(use()).toBeTruthy();
  });

  it("lets the pick be changed until it is used", async () => {
    const onUse = vi.fn(async () => {});
    const onPickedChange = vi.fn();
    render(<ParallelAttempts task="Fix it" attempts={[a, b, d]} now={0} onUse={onUse} onPickedChange={onPickedChange} />);
    expect(pressed()).toEqual(["Way b"]);
    fireEvent.click(screen.getByRole("button", { name: /Way a/ }));
    expect(pressed()).toEqual(["Way a"]);
    expect(onPickedChange).toHaveBeenLastCalledWith("a");
    act(() => use()!.focus());
    await act(async () => { fireEvent.click(use()!); fireEvent.click(use()!); });
    expect(onUse).toHaveBeenCalledTimes(1);
    expect(onUse).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
    expect(within(row("Way a")).getByText("In use")).toBeTruthy();
    expect(use()).toBeNull();
    expect(screen.queryByRole("button", { name: /Way b/ })).toBeNull();
    // The button is gone, so the focus went to the heading
    expect(document.activeElement).toBe(screen.getByRole("heading"));
  });

  it("says why it couldn't be used, and leaves the choice open", async () => {
    render(<ParallelAttempts task="Fix it" attempts={[a, b]} now={0} onUse={() => Promise.reject(new Error("The branch is locked."))} />);
    await act(async () => fireEvent.click(use()!));
    expect(screen.getByRole("alert").textContent).toBe("The branch is locked.");
    fireEvent.click(screen.getByRole("button", { name: /Way a/ }));
    expect(pressed()).toEqual(["Way a"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("can be controlled", () => {
    render(<ParallelAttempts task="Fix it" attempts={[a, b]} now={0} picked="a" onUse={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Way b/ }));
    expect(pressed()).toEqual(["Way a"]);
  });

  it("keeps a failed one's bar where it stopped and says why", () => {
    render(<ParallelAttempts task="Fix it" attempts={[d, b]} now={99_000} onUse={() => {}} />);
    expect(row("Way d").querySelector<HTMLElement>(".ds-tries__bar i")!.style.transform).toBe("scaleX(0.35)");
    expect(within(row("Way d")).getByText("35%")).toBeTruthy();
    const button = screen.getByRole("button", { name: /Way d/ });
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(row("Way d").querySelector(".ds-tries__why")!.textContent).toBe("The server ran out of memory");
    // It failed after five seconds; its clock doesn't go on
    expect(row("Way d").textContent).toContain("5.0s");
  });

  it("moves with the arrow keys and shows only a handful", () => {
    render(<ParallelAttempts task="Fix it" attempts={[a, c, d, done("e", 60)]} now={0} limit={3} onUse={() => {}} />);
    const first = screen.getByRole("button", { name: /Way a/ });
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Way d/ }));
    fireEvent.click(screen.getByRole("button", { name: "Show 1 more" }));
    expect(order()).toHaveLength(4);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Way e/ }));
  });

  it("shows what would be used, however many there are", () => {
    render(<ParallelAttempts task="Fix it" attempts={[a, done("x", 10), done("y", 20), done("z", 30), b]} now={0} limit={3} onUse={() => {}} />);
    expect(order()).toEqual(["Way a", "Way x", "Way b"]);
    expect(pressed()).toEqual(["Way b"]);
    // Picking another one doesn't take the best one's row away
    fireEvent.click(screen.getByRole("button", { name: /Way x/ }));
    expect(order()).toEqual(["Way a", "Way x", "Way b"]);
  });

  it("has no buttons without a handler", () => {
    render(<ParallelAttempts task="Fix it" attempts={[a, b]} now={0} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("says when none worked, when it is loading and when nothing has started", () => {
    const { rerender } = render(<ParallelAttempts task="Fix it" attempts={[d]} now={0} onUse={() => {}} />);
    expect(screen.getByRole("contentinfo", { hidden: true }).textContent).toBe("It didn't work. $0.40");
    rerender(<ParallelAttempts task="Fix it" attempts={[]} loading />);
    expect(screen.getByRole("region").getAttribute("aria-busy")).toBe("true");
    rerender(<ParallelAttempts task="Fix it" attempts={[]} />);
    expect(screen.getByText(/No attempt has started yet/)).toBeTruthy();
  });
});

describe("what is said", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it("is a finish, not the progress", () => {
    const said = () => screen.getByRole("status").textContent;
    const { rerender } = render(<ParallelAttempts task="Fix it" attempts={[a, c]} now={0} />);
    rerender(<ParallelAttempts task="Fix it" attempts={[a, { ...c, progress: 0.8 }]} now={1000} />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(said()).toBe("");
    rerender(<ParallelAttempts task="Fix it" attempts={[a, { ...c, status: "done", score: 80 }]} now={2000} />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(said()).toBe("2 of 2 attempts over. Best: Way c");
  });
});
