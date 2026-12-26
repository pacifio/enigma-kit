// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blendPrice, ModelRouter, routerPlan, splitTraffic, type RouterModel, type RouterStrategy } from "./model-router";

const models: RouterModel[] = [{ id: "a", name: "Thinker", price: 12, p95: 2160 }, { id: "b", name: "Large", price: 4 }, { id: "c", name: "Flash", price: 1 }];
const strategies: RouterStrategy[] = [{ id: "cost", label: "Cost", shares: { a: 1, b: 3, c: 6 } }, { id: "quality", label: "Quality", shares: { a: 60, b: 32, c: 8, gone: 100 } }];
const live = { strategy: "cost", version: 14 };
const row = (name: RegExp) => screen.getByRole("row", { name });
const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const sum = (l: { percent: number }[]) => Math.round(l.reduce((s, x) => s + x.percent, 0) * 1e6) / 1e6;

describe("splitTraffic", () => {
  it("evens any numbers out to 100%, and prints them so that they add up to exactly that", () => {
    expect(splitTraffic(models, strategies[0]).map((s) => s.percent)).toEqual([10, 30, 60]);
    expect(splitTraffic(models, strategies[1]).map((s) => s.percent)).toEqual([60, 32, 8]);
    expect(splitTraffic(models, { ...strategies[0], shares: { a: 1, b: 1, c: 1 } }).map((s) => s.percent)).toEqual([33.4, 33.3, 33.3]);
    const odd = Array.from({ length: 7 }, (_, i) => ({ id: `n${i}`, name: "" }));
    for (const shares of [{ n0: 1, n1: 1, n2: 1, n3: 4 }, { n0: 0.001, n6: 99 }, { n0: NaN, n1: -3, n2: 7.77, n3: 2 }, {}] as Record<string, number>[]) {
      const s = splitTraffic(odd, { id: "x", label: "", shares });
      expect(sum(s)).toBe(100);
      expect(s.reduce((n, x) => n + x.share, 0)).toBeCloseTo(1);
      expect(s.every((x) => x.share > 0 === x.percent > 0)).toBe(true);
    }
  });
  it("blends the price over the exact shares, and has none when one is missing", () => {
    expect(blendPrice(models, splitTraffic(models, strategies[0]))).toBeCloseTo(1.2 + 1.2 + 0.6);
    const partly = [models[0], { id: "b", name: "Large" }, models[2]];
    expect(blendPrice(partly, splitTraffic(partly, strategies[0]))).toBeNull();
    expect(blendPrice(partly, splitTraffic(partly, { ...strategies[0], shares: { a: 1 } }))).toBe(12);
    expect(blendPrice([], [])).toBeNull();
  });
});

describe("routerPlan", () => {
  it("ends each band in the middle of its row, inside it, in one scale for every strategy", () => {
    const plans = strategies.map((s) => routerPlan(splitTraffic(models, s), 0.6));
    const size = (p: number, id: string) => plans[p].bands.find((b) => b.id === id)!.size;
    expect(size(0, "c")).toBeCloseTo(size(1, "a"));
    expect(size(1, "a") / size(1, "b")).toBeCloseTo(60 / 32);
    for (const p of plans) p.bands.forEach((b, i) => {
      expect(b.at1 + b.size / 2).toBeCloseTo(44 * i + 22);
      expect(b.size).toBeLessThanOrEqual(44);
    });
  });
});

describe("ModelRouter", () => {
  beforeEach(() => void vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(700));
  afterEach(() => vi.restoreAllMocks());

  it("shows a change that isn't deployed as such, with the live numbers next to the new ones", () => {
    const change = vi.fn();
    const { container } = render(<ModelRouter models={models} strategies={strategies} live={live} onStrategyChange={change} onDeploy={() => {}} />);
    expect(screen.queryByText("Not deployed")).toBeNull();
    expect(screen.getByText("v14 is live")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Deploy/ })?.closest("[inert]")).toBeTruthy();
    pick("Quality");
    expect(change).toHaveBeenCalledExactlyOnceWith("quality");
    expect(screen.getByText("Not deployed")).toBeTruthy();
    expect(screen.getByText("v14, Cost, is still live")).toBeTruthy();
    expect(container.querySelector(".ds-mrou__sum")!.textContent).toContain("live $3.00");
    expect(within(row(/^Thinker/)).getByText("live 10%").parentElement!.textContent).toContain("60%");
    fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    expect(change).toHaveBeenLastCalledWith("cost");
    expect(screen.queryByText("Not deployed")).toBeNull();
    expect(screen.queryByText(/^live \d/)).toBeNull();
  });
  it("deploys once, waits for the promise, goes one version up and keeps the focus in the card", async () => {
    let done = () => {};
    const deploy = vi.fn(() => new Promise<void>((ok) => (done = ok)));
    render(<ModelRouter models={models} strategies={strategies} live={live} onDeploy={deploy} />);
    pick("Quality");
    const button = screen.getByRole("button", { name: "Deploy v15" });
    act(() => button.focus());
    fireEvent.click(button);
    fireEvent.click(button);
    expect(deploy).toHaveBeenCalledExactlyOnceWith({ strategy: "quality", version: 15 });
    expect(screen.getByText("Deploying v15")).toBeTruthy();
    pick("Cost");
    expect(screen.getByRole("radio", { name: "Quality" }).getAttribute("aria-checked")).toBe("true");
    await act(async () => done());
    expect(screen.getByText("v15 is live")).toBeTruthy();
    expect(screen.queryByText("Not deployed")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Model router" }));
  });
  it("stays a draft when deploying fails, and says why", async () => {
    render(<ModelRouter models={models} strategies={strategies} live={live} defaultStrategy="quality" onDeploy={() => Promise.reject(new Error("Over budget."))} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Deploy v15" })); });
    expect(screen.getByRole("alert").textContent).toBe("Over budget.");
    expect(screen.getByText("Not deployed")).toBeTruthy();
    pick("Cost");
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("follows what somebody else deploys, and can be controlled", () => {
    const { rerender } = render(<ModelRouter models={models} strategies={strategies} live={live} />);
    rerender(<ModelRouter models={models} strategies={strategies} live={{ strategy: "quality", version: 15 }} />);
    expect(screen.getByText("v15 is live")).toBeTruthy();
    expect(within(row(/^Thinker/)).getByText("60%")).toBeTruthy();
    rerender(<ModelRouter models={models} strategies={strategies} live={live} strategy="cost" />);
    pick("Quality");
    expect(screen.getByRole("radio", { name: "Cost" }).getAttribute("aria-checked")).toBe("true");
  });
  it("folds the small ones into one row that still counts, the same ones in every strategy", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `n${i}`, name: `M${i}`, price: 1 }));
    render(<ModelRouter models={many} strategies={[{ id: "x", label: "X", shares: Object.fromEntries(many.map((m, i) => [m.id, i + 1])) }]} live={{ strategy: "x", version: 1 }} max={5} />);
    expect(screen.getAllByRole("row")).toHaveLength(7);
    const printed = screen.getAllByRole("cell").map((c) => c.textContent!).filter((t) => t.endsWith("%")).map(parseFloat);
    expect(Math.round(printed.reduce((a, b) => a + b, 0) * 10) / 10).toBe(100);
    const more = screen.getByRole("button", { name: "15 more" });
    fireEvent.click(more);
    expect(screen.getAllByRole("row")).toHaveLength(22);
    expect(screen.getByRole("button", { name: "Show fewer" })).toBe(more);
  });
  it("fades the other bands while a row is pointed at", () => {
    const { container } = render(<ModelRouter models={models} strategies={strategies} live={live} />);
    fireEvent.pointerEnter(row(/^Large/));
    expect(container.querySelectorAll(".ds-flow g[data-dim]")).toHaveLength(2);
  });
  it("says when it is empty, loading, failed, or a price is missing", () => {
    const { rerender } = render(<ModelRouter models={[models[0], { id: "b", name: "Large" }]} strategies={strategies} live={live} />);
    expect(screen.getByText(/No price for Large/)).toBeTruthy();
    rerender(<ModelRouter models={[]} strategies={[]} live={live} />);
    expect(screen.getByText(/No models to route to/)).toBeTruthy();
    rerender(<ModelRouter models={[]} strategies={strategies} live={live} loading />);
    expect(screen.getByRole("region").getAttribute("aria-busy")).toBe("true");
    const retry = vi.fn();
    rerender(<ModelRouter models={[]} strategies={strategies} live={live} error="No answer." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalled();
  });
});
