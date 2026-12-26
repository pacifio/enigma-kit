// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { placeCards } from "@/kernel";
import { balanceTokens, LOST, TokenFlow, UNKNOWN, type TokenFlowProps, type TokenUnit } from "./token-flow";

const run: Pick<TokenFlowProps, "sources" | "models" | "outcomes" | "links"> = {
  sources: [{ id: "sys", label: "System prompt", kind: "system" }, { id: "res", label: "Tool results", kind: "results" }],
  models: [{ id: "l", label: "Large", price: 10 }, { id: "s", label: "Small", price: 1 }],
  outcomes: [{ id: "ok", label: "Answered" }, { id: "re", label: "Retried", wasted: true }],
  links: [
    { from: "sys", to: "l", tokens: 40_000 }, { from: "res", to: "l", tokens: 60_000 }, { from: "res", to: "s", tokens: 100_000 },
    { from: "l", to: "ok", tokens: 80_000 }, { from: "l", to: "re", tokens: 20_000 }, { from: "s", to: "ok", tokens: 99_999 }, { from: "s", to: "re", tokens: 1 },
  ],
};
/** What each column adds up to */
const columns = ({ nodes, bands }: ReturnType<typeof balanceTokens>, unit: TokenUnit) => {
  const of = (way: "from" | "to", id: string) => bands.filter((b) => b[way] === id).reduce((s, b) => s + b[unit], 0);
  return [0, 1, 2].map((c) => nodes.filter((n) => n.column === c).reduce((s, n) => s + Math.max(of("from", n.id), of("to", n.id)), 0));
};
const card = (name: RegExp) => within(screen.getByRole("group", { name: /from sources/ })).getByRole("button", { name });

describe("balanceTokens", () => {
  it("has the same total in every column, in tokens and in dollars", () => {
    for (const unit of ["tokens", "cost"] as const) {
      const [a, b, c] = columns(balanceTokens(run), unit);
      expect(a).toBeCloseTo(unit === "tokens" ? 200_000 : 1.1);
      expect(b).toBeCloseTo(a);
      expect(c).toBeCloseTo(a);
    }
  });
  it("names what is missing on either side instead of hiding it, and still adds up", () => {
    const messy = balanceTokens({ ...run, links: [{ from: "sys", to: "l", tokens: 1000, cost: 0.5 }, { from: "l", to: "ok", tokens: 700 }, { from: "res", to: "s", tokens: 100 }, { from: "s", to: "ok", tokens: 400 }, { from: "sys", to: "ok", tokens: 9 }, { from: "s", to: "re", tokens: NaN }] });
    expect(messy.bands.find((b) => b.to === LOST)).toMatchObject({ from: "l", tokens: 300 });
    expect(messy.bands.find((b) => b.from === UNKNOWN)).toMatchObject({ to: "s", tokens: 300 });
    for (const unit of ["tokens", "cost"] as const) {
      const [a, b, c] = columns(messy, unit);
      expect(b).toBeCloseTo(a);
      expect(c).toBeCloseTo(a);
    }
  });
  it("evens out rounded prices, takes the rate from known costs, and says which are unknown", () => {
    const rounded = balanceTokens({ ...run, models: [{ id: "l", label: "Large" }, { id: "s", label: "Small" }], links: [{ from: "sys", to: "l", tokens: 100, cost: 1 }, { from: "l", to: "ok", tokens: 60, cost: 0.6 }, { from: "l", to: "re", tokens: 40, cost: 0.402 }, { from: "res", to: "s", tokens: 5 }, { from: "s", to: "ok", tokens: 5 }] });
    expect(rounded.nodes.some((n) => n.gap)).toBe(false);
    expect(columns(rounded, "cost").map((v) => v.toFixed(6))).toEqual(["1.000000", "1.000000", "1.000000"]);
    expect(rounded.unpriced).toEqual(["Small"]);
  });
  it("lets the small ones share a card without losing a token", () => {
    const links = Array.from({ length: 40 }, (_, i) => ({ from: `n${i}`, to: "l", tokens: i + 1 }));
    const many = balanceTokens({ ...run, sources: links.map((l) => ({ id: l.from, label: l.from })), links, max: 7 });
    const sources = many.nodes.filter((n) => n.column === 0);
    expect(sources).toHaveLength(7);
    expect(sources.at(-1)).toMatchObject({ label: "34 smaller" });
    expect(columns(many, "tokens")[0]).toBe(820);
  });
});

describe("placeCards", () => {
  const { nodes, bands } = balanceTokens(run);
  const cols = [0, 1, 2].map((c) => nodes.filter((n) => n.column === c).map((n) => n.id));
  const make = (unit: TokenUnit, height = 300) => placeCards(cols, bands.map((b) => ({ ...b, value: b[unit] })), { height, card: 50 });

  it("gives every node room for a card, keeps cards apart, and lets bands end inside them", () => {
    for (const plan of [make("tokens"), make("cost"), make("tokens", 40)]) {
      for (const ids of cols) {
        let end = -Infinity;
        for (const id of ids) {
          const box = plan.boxes.get(id)!;
          expect(box.height).toBeGreaterThanOrEqual(50);
          expect(box.top).toBeGreaterThan(end);
          end = box.top + box.height;
        }
        expect(end).toBeLessThanOrEqual(plan.height + 0.1);
      }
      for (const b of plan.bands) {
        const [from, to] = [plan.boxes.get(b.from)!, plan.boxes.get(b.to)!];
        expect(b.at0).toBeGreaterThanOrEqual(from.top);
        expect(b.at0 + b.size).toBeLessThanOrEqual(from.top + from.height);
        expect(b.at1).toBeGreaterThanOrEqual(to.top);
        expect(b.at1 + b.size).toBeLessThanOrEqual(to.top + to.height);
        expect(b.size).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it("keeps one scale, and the order when the unit changes", () => {
    const [tokens, cost] = [make("tokens"), make("cost")];
    const size = (id: string) => tokens.bands.find((b) => b.id === id)!.size;
    expect(size("l>ok") / size("l>re")).toBeCloseTo(4, 1);
    const order = (p: typeof tokens) => cols.map((ids) => [...ids].sort((a, b) => p.boxes.get(a)!.top - p.boxes.get(b)!.top));
    expect(order(cost)).toEqual(order(tokens));
  });
});

describe("TokenFlow", () => {
  beforeEach(() => void vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(700));
  afterEach(() => vi.restoreAllMocks());

  it("sums up the waste in words, in the unit that is shown", () => {
    const change = vi.fn();
    const { container } = render(<TokenFlow {...run} onUnitChange={change} />);
    expect(container.querySelector(".ds-tflow__sum")!.textContent).toBe("200K tokens, 20K of them wasted, 10%");
    fireEvent.click(screen.getByRole("radio", { name: "Cost" }));
    expect(change).toHaveBeenCalledWith("cost");
    expect(container.querySelector(".ds-tflow__sum")!.textContent).toContain("$0.20 of it wasted, 18%");
    expect(card(/^Tool results, \$0\.70/)).toBeTruthy();
  });
  it("keeps the thinnest band hoverable: 14px to hit, on top of the wide ones, and it says what it is", () => {
    const { container } = render(<TokenFlow {...run} />);
    const hits = [...container.querySelectorAll<SVGPathElement>("[data-band]")];
    const thin = hits.find((h) => h.dataset.band === "s>re")!;
    expect(hits.at(-1)).toBe(thin);
    expect(parseFloat(thin.style.strokeWidth)).toBeCloseTo(12);
    fireEvent.pointerEnter(thin, { clientX: 500, clientY: 100 });
    expect(container.querySelector(".ds-tip")!.textContent).toContain("Small → Retried");
    expect(container.querySelectorAll(".ds-flow g:not([data-dim])")).toHaveLength(1);
    fireEvent.pointerLeave(thin);
    expect(container.querySelector(".ds-tip")).toBeNull();
  });
  it("colors a band by its source, and red when it was for nothing", () => {
    const { container } = render(<TokenFlow {...run} />);
    const colors = [...container.querySelectorAll<SVGPathElement>(".ds-flow path")].map((p) => p.style.getPropertyValue("--band"));
    expect(colors).toEqual(["slate", "cyan", "cyan", "slate", "red", "slate", "red"].map((c) => `var(--ds-${c})`));
  });
  it("keeps the bands of the card under the pointer and fades the rest", () => {
    const { container } = render(<TokenFlow {...run} />);
    fireEvent.pointerEnter(card(/^System prompt/));
    expect(container.querySelectorAll(".ds-flow g[data-dim]")).toHaveLength(6);
    fireEvent.pointerLeave(card(/^System prompt/));
    expect(container.querySelectorAll(".ds-flow g[data-dim]")).toHaveLength(0);
  });
  it("is one tab stop: arrows between cards, Enter for details, and the name reads it all", () => {
    render(<TokenFlow {...run} />);
    expect(screen.getAllByRole("button").filter((b) => b.tabIndex === 0)).toHaveLength(1);
    const first = card(/^System prompt, 40K tokens, 20% of all, to Large 40K/);
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement).toBe(card(/^Tool results/));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(card(/^Small/));
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(card(/^Retried.*wasted/));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(card(/^Retried/));
    fireEvent.click(card(/^Large/));
    expect(card(/^Large/).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("dialog", { hidden: true }).textContent).toContain("$10.00 per 1M tokens");
  });
  it("also reaches the card for what is missing", () => {
    render(<TokenFlow {...run} links={run.links.slice(0, 5)} />);
    act(() => card(/^System prompt/).focus());
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(card(/^Missing, 100K tokens/));
  });
  it("offers dollars only when a cost is known, and says for whom it isn't", () => {
    const { rerender } = render(<TokenFlow {...run} models={run.models.map(({ price: _, ...m }) => m)} defaultUnit="cost" />);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(card(/^Large, 100K tokens/)).toBeTruthy();
    rerender(<TokenFlow {...run} models={[run.models[0], { id: "s", label: "Small" }]} unit="cost" />);
    expect(screen.getByText(/Cost unknown for Small/)).toBeTruthy();
    expect(card(/^Small, cost unknown/)).toBeTruthy();
  });
  it("compares with the run before, but not while it is running", () => {
    const { container, rerender } = render(<TokenFlow {...run} previous={{ tokens: 160_000 }} />);
    expect(container.textContent).toContain("25% against the run before");
    rerender(<TokenFlow {...run} previous={{ tokens: 160_000 }} live />);
    expect(container.textContent).not.toContain("the run before");
  });
  it("says when it is empty, loading or failed", () => {
    const none = { sources: [], models: [], outcomes: [], links: [] };
    const retry = vi.fn();
    const { rerender } = render(<TokenFlow {...none} />);
    expect(screen.getByText(/No tokens yet/)).toBeTruthy();
    rerender(<TokenFlow {...none} loading />);
    expect(screen.getByRole("region").getAttribute("aria-busy")).toBe("true");
    rerender(<TokenFlow {...none} error="No answer." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalled();
  });
});
