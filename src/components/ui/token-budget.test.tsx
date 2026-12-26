// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { BarPlot, plotTop } from "@/kernel";
import { budgetOf, TokenBudget, type BudgetRun } from "./token-budget";

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 500 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 160 });
});

const run = (i: number, tokens: number | null = 100_000, model = "large"): BudgetRun => ({ id: `r${i}`, label: `Run ${i}`, tokens, model });
const twenty = Array.from({ length: 20 }, (_, i) => run(i, i % 7 === 0 ? 300_000 : 100_000));
const bars = (c: HTMLElement) => [...c.querySelectorAll("[data-bar]:not([data-gone])")].map((g) => g.getAttribute("data-bar"));

describe("budgetOf", () => {
  it("leaves unknown runs out of the average instead of counting them as zero", () => {
    expect(budgetOf([run(1, 100), run(2, 300), run(3, null), run(4, NaN)], 200)).toEqual({ average: 200, over: 1, known: 2 });
    expect(budgetOf([], 200)).toEqual({ average: null, over: 0, known: 0 });
  });
  it("doesn't count a run that ends exactly at the limit", () => {
    expect(budgetOf([run(1, 200)], 200).over).toBe(0);
  });
});

describe("plotTop", () => {
  it("lets one value out of a crowd not flatten the rest, but only when asked", () => {
    const tops = [...Array.from({ length: 30 }, () => 100), 2000];
    expect(plotTop(tops, 120, true)).toBeCloseTo(144);
    expect(plotTop(tops, 120)).toBe(2000);
    expect(plotTop([100, 110, 130], 120, true)).toBe(130);
    expect(plotTop([], 0, true)).toBe(1);
  });
});

describe("TokenBudget", () => {
  it("prints how many runs went over the limit", () => {
    render(<TokenBudget runs={twenty} limit={250_000} />);
    expect(screen.getByText("3 of 20 runs over the limit")).toBeTruthy();
    expect(screen.getByText("130K")).toBeTruthy();
  });

  it("names only models in view", () => {
    const runs = [run(0, 1000, "old"), ...Array.from({ length: 10 }, (_, i) => run(i + 1, 1000, i % 2 ? "large" : "small"))];
    const names = { models: [{ id: "old", name: "Old" }, { id: "large", name: "Large" }, { id: "small", name: "Small" }, { id: "never", name: "Never" }] };
    const { rerender } = render(<TokenBudget runs={runs} max={11} {...names} />);
    const legend = () => within(screen.getByRole("list", { name: "Models" })).getAllByRole("listitem").map((l) => l.textContent);
    expect(legend()).toEqual(["Old", "Large", "Small"]);
    rerender(<TokenBudget runs={runs} max={10} {...names} />);
    expect(legend()).toEqual(["Large", "Small"]);
  });

  it("counts and says that only the latest runs are shown", () => {
    const { container } = render(<TokenBudget runs={Array.from({ length: 300 }, (_, i) => run(i, i < 250 ? 900 : 100))} limit={500} />);
    expect(screen.getByText("0 of the latest 40 runs over the limit")).toBeTruthy();
    expect(bars(container)).toHaveLength(40);
  });

  it("changes color exactly at the line", () => {
    const { container } = render(<TokenBudget runs={[run(1, 300_000), run(2, 100_000)]} limit={200_000} />);
    const clip = container.querySelector("clipPath[id$='-over'] rect")!;
    const line = [...container.querySelectorAll("g")].find((g) => g.textContent?.startsWith("Limit"))!;
    const cut = Number(clip.getAttribute("y")) + Number(clip.getAttribute("height"));
    expect(parseFloat(line.style.transform.slice(11))).toBeCloseTo(cut, 3);
    // Two thirds of a 300K bar lie under a limit of 200K
    const bar = container.querySelector("[data-bar='r1'] rect")!;
    const [y, h] = ["y", "height"].map((a) => Number(bar.getAttribute(a)));
    expect((y + h - cut) / h).toBeCloseTo(2 / 3, 5);
  });

  it("walks through the runs with the arrow keys and lets go with Escape", () => {
    render(<TokenBudget title="Tokens" runs={[run(1, 100_000), run(2, 312_000), run(3, null)]} limit={250_000} models={[{ id: "large", name: "Large" }]} />);
    const s = screen.getByRole("slider", { name: "Tokens" });
    fireEvent.keyDown(s, { key: "Home" });
    expect(s.getAttribute("aria-valuetext")).toBe("Run 1: Large 100K");
    fireEvent.keyDown(s, { key: "ArrowRight" });
    expect(s.getAttribute("aria-valuetext")).toBe("Run 2: Large 312K, Over limit 62K");
    expect(document.querySelector(".ds-tip")!.textContent).toContain("Over limit62K");
    fireEvent.keyDown(s, { key: "End" });
    expect(s.getAttribute("aria-valuetext")).toBe("Run 3: Tokens not known yet");
    fireEvent.keyDown(s, { key: "Escape" });
    expect(document.querySelector(".ds-tip")).toBeNull();
  });

  it("keeps the bars when a run comes in, and lets the oldest leave", () => {
    const { container, rerender } = render(<TokenBudget runs={[run(1), run(2), run(3)]} limit={250_000} />);
    const two = container.querySelector("[data-bar='r2']");
    rerender(<TokenBudget runs={[run(2), run(3), run(4)]} limit={250_000} />);
    expect(container.querySelector("[data-bar='r2']")).toBe(two);
    expect(bars(container)).toEqual(["r2", "r3", "r4"]);
    const gone = container.querySelector("[data-bar='r1']")!;
    expect(gone.hasAttribute("data-gone")).toBe(true);
    expect(Number(gone.querySelector("rect")!.getAttribute("x"))).toBeLessThan(Number(two!.querySelector("rect")!.getAttribute("x")));
    rerender(<TokenBudget runs={[run(3), run(4), run(5)]} limit={250_000} />);
    expect(container.querySelector("[data-bar='r1']")).toBeNull();
  });

  it("says why it is empty, and offers another try when it failed", () => {
    const retry = vi.fn();
    const { rerender } = render(<TokenBudget runs={[]} limit={1} />);
    expect(screen.getByText(/No runs yet/)).toBeTruthy();
    expect(screen.queryByText(/over the limit/)).toBeNull();
    rerender(<TokenBudget runs={[]} limit={1} error="Couldn't load." onRetry={retry} />);
    expect(screen.queryByText(/No runs yet/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe("BarPlot", () => {
  it("draws the same id twice without mixing the two up", () => {
    const bar = { id: "14:00", label: "14:00", parts: [{ id: "a", from: 0, to: 1, color: "" }], rows: [] };
    const { container } = render(<BarPlot label="x" format={String} bars={[bar, bar]} />);
    expect(bars(container)).toEqual(["14:00", "14:00 1"]);
  });
  it("reports a picked bar from the keyboard", () => {
    const pick = vi.fn();
    render(<BarPlot label="x" format={String} onPick={pick} bars={[1, 2].map((v) => ({ id: `${v}`, label: `${v}`, parts: [{ id: "a", from: 0, to: v, color: "" }], rows: [] }))} />);
    const s = screen.getByRole("slider");
    fireEvent.keyDown(s, { key: "Enter" });
    expect(pick).not.toHaveBeenCalled();
    fireEvent.keyDown(s, { key: "Home" });
    fireEvent.keyDown(s, { key: "Enter" });
    expect(pick).toHaveBeenCalledWith(0);
  });
});
