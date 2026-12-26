// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ModelCascade, sumCascade, type CascadeItem, type CascadeTier } from "./model-cascade";

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 478 });
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});

const tiers: CascadeTier[] = [
  { id: "s", name: "Small", latencyMs: 100, costPer1k: 1 },
  { id: "l", name: "Large", latencyMs: 2000, costPer1k: 10 },
  { id: "p", name: "Bookkeeping", kind: "person", latencyMs: 60000, costPer1k: 1000 },
];
const items = (small: number, large: number, person = 0): CascadeItem[] => [...Array(small).fill("s"), ...Array(large).fill("l"), ...Array(person).fill("p")].map((tier, i) => ({ id: `r${i}`, tier, title: `Invoice ${i}`, output: { name: "total", value: `$${i}` } }));
const card = () => document.querySelector(".ds-casc__card") as HTMLElement;

describe("sumCascade", () => {
  it("lets a request pay for every tier it passed", () => {
    const s = sumCascade(items(8, 1, 1), tiers);
    expect(s.tiers.map((t) => [t.stopped, t.passed])).toEqual([[8, 2], [1, 1], [1, 0]]);
    expect(s.tiers.map((t) => Number(t.cost.toFixed(4)))).toEqual([0.001, 0.011, 1.011]);
    expect(s.tiers[2].ms).toBe(62100);
    expect(s.cost).toBeCloseTo(8 * 0.001 + 0.011 + 1.011);
    expect(s.medianMs).toBe(100);
  });
  it("measures against the last model, with the person on both sides", () => {
    const s = sumCascade(items(8, 1, 1), tiers);
    expect(s.baseline).toBe(1);
    expect(s.baseCost).toBeCloseTo(10 * 0.01 + 1);
    expect(sumCascade(items(1, 0), tiers.slice(0, 1)).baseline).toBe(-1);
  });
  it("doesn't make up what nobody knows", () => {
    const open = [tiers[0], { ...tiers[1], costPer1k: undefined }];
    expect(sumCascade(items(3, 1), open).cost).toBeNaN();
    expect(sumCascade(items(3, 0), open).cost).toBeCloseTo(0.003);
  });
});

describe("ModelCascade", () => {
  it("names what the saving is measured against, and shows the formula", () => {
    render(<ModelCascade tiers={tiers} items={items(9, 1)} />);
    expect(screen.getByText("80% less than sending all 10 to Large")).toBeTruthy();
    const how = screen.getByRole("button", { name: "How it's counted" });
    act(() => how.focus());
    expect(document.getElementById(how.getAttribute("aria-describedby")!)!.querySelector(".ui-tipc__text")!.textContent).toBe("All to Large: 10 × $0.01 = $0.10. This way: $0.02.");
    fireEvent.click(how);
    expect(how.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/Both count every tier/)).toBeTruthy();
  });

  it("says so when the cascade costs more, or when nobody knows", () => {
    const { rerender } = render(<ModelCascade tiers={tiers} items={items(0, 10)} />);
    expect(screen.getByText("10% more than sending all 10 to Large")).toBeTruthy();
    rerender(<ModelCascade tiers={[tiers[0], { ...tiers[1], costPer1k: undefined }]} items={items(2, 1)} />);
    expect(screen.getByText("Saving unknown")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "How it's counted" })).toBeNull();
  });

  it("writes the whole way into every tier's row", () => {
    render(<ModelCascade tiers={tiers} items={items(8, 1, 1)} />);
    const rows = screen.getAllByRole("listitem");
    expect(within(rows[0]).getByText("80%")).toBeTruthy();
    expect(rows[1].textContent).toContain("2.1s, $0.011 each");
    expect(rows[2].textContent).toContain("1m 02s, $1.01 each");
  });

  it("puts a square per request into the row where it stopped, the latest 120 of them", () => {
    render(<ModelCascade tiers={tiers} items={items(140, 10)} />);
    expect(within(screen.getByRole("group", { name: "Answered by Small" })).getAllByRole("img")).toHaveLength(110);
    expect(within(screen.getByRole("group", { name: "Answered by Large" })).getAllByRole("img")).toHaveLength(10);
    expect(screen.getByText("Latest 120")).toBeTruthy();
  });

  it("keeps the height of the strips when requests land", () => {
    const heights = () => [...document.querySelectorAll<HTMLElement>(".ds-casc__strip")].map((s) => s.style.height);
    const { rerender } = render(<ModelCascade tiers={tiers} items={items(1, 0)} />);
    const before = heights();
    rerender(<ModelCascade tiers={tiers} items={items(100, 20)} />);
    expect(heights()).toEqual(before);
    expect(new Set(before).size).toBe(1);
  });

  it("shows the newest request, and the one you are on", () => {
    render(<ModelCascade tiers={tiers} items={items(3, 1)} />);
    expect(card().textContent).toContain("Newest requestInvoice 3");
    const squares = screen.getAllByRole("img").filter((s) => s.tabIndex >= -1 && s.closest(".ds-casc__strip"));
    expect(squares.filter((s) => s.tabIndex === 0)).toHaveLength(1);
    fireEvent.focus(squares[0]);
    expect(card().textContent).toContain("This requestInvoice 0");
    fireEvent.keyDown(squares[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(squares[1]);
    fireEvent.blur(squares[1]);
    expect(card().textContent).toContain("Newest request");
  });

  it("says when a request can't be placed, when there is none, and offers another try", () => {
    const retry = vi.fn();
    const { rerender } = render(<ModelCascade tiers={tiers} items={[...items(2, 0), { id: "x", tier: "gone", title: "Lost" }]} />);
    expect(screen.getByText(/unknown tier aren't counted/)).toBeTruthy();
    expect(screen.getByText("2 requests")).toBeTruthy();
    rerender(<ModelCascade tiers={tiers} items={[]} />);
    expect(screen.getByText(/No requests yet/)).toBeTruthy();
    rerender(<ModelCascade tiers={tiers} items={[]} error="The requests couldn't be loaded." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
