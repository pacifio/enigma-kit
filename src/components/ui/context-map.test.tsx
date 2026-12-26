// @vitest-environment jsdom
import { fitLabel, holdOrder, placeTiles, SMALL_TILES } from "@/kernel";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beforeOf, ContextMap, splitFree, type ContextMapProps } from "./context-map";

const area = { x: 0, y: 0, width: 600, height: 300 };
const sized = (o: Record<string, number>) => Object.entries(o).map(([id, value]) => ({ id, value }));
const entries: ContextMapProps["entries"] = [
  { id: "s", kind: "system", label: "System prompt", tokens: 20_000 },
  { id: "sum", kind: "summary", label: "What happened", tokens: 5_000, kept: "It was the rounding.", replaces: [{ id: "a", kind: "chat", label: "First talk", tokens: 40_000 }, { id: "b", kind: "files", label: "src/cart/total.ts", tokens: 30_000 }] },
  { id: "z", kind: "memory", label: "Nothing yet", tokens: 0 },
];
const tile = (name: RegExp) => within(screen.getByRole("group", { name: "Context, map" })).getByRole("button", { name });
const map = () => [...document.querySelectorAll<HTMLElement>("[data-tile]")];

describe("holdOrder", () => {
  it("starts with the largest and keeps places while tiles grow", () => {
    const first = holdOrder([], sized({ a: 1, b: 9, c: 4 }));
    expect(first).toEqual(["b", "c", "a"]);
    expect(holdOrder(first, sized({ a: 6, b: 9, c: 4 }))).toEqual(["b", "c", "a"]);
    expect(holdOrder(first, sized({ a: 9, b: 9, c: 4 }))).toEqual(["b", "a", "c"]);
  });
  it("puts a new one where its size belongs, without moving the others", () => {
    expect(holdOrder(["b", "c", "a"], sized({ a: 3, b: 9, c: 4, d: 5 }))).toEqual(["b", "d", "c", "a"]);
    expect(holdOrder(["b", "c", "a"], sized({ a: 1, c: 4 }))).toEqual(["c", "a"]);
  });
});

describe("placeTiles", () => {
  it("gives tiles their share and keeps them inside, without overlaps", () => {
    const tiles = placeTiles(sized({ a: 50, b: 30, c: 15, d: 5 }), area, { gap: 0 });
    const of = (id: string) => { const r = tiles.find((t) => t.id === id)!.rect; return r.width * r.height; };
    expect(of("a") / of("b")).toBeCloseTo(50 / 30);
    expect(tiles.reduce((s, t) => s + t.rect.width * t.rect.height, 0)).toBeCloseTo(180_000);
    for (const { rect: r } of tiles) {
      expect(r.x + r.width).toBeLessThanOrEqual(600.001);
      expect(r.y + r.height).toBeLessThanOrEqual(300.001);
    }
  });
  it("has no tile for a zero or an unknown size, and none that is too thin to hit", () => {
    const tiles = placeTiles(sized({ big: 1_000_000, tiny: 1, none: 0, odd: NaN, less: -4 }), area);
    expect(tiles.map((t) => t.id).sort()).toEqual(["big", "tiny"]);
    expect(Math.min(...tiles.map((t) => Math.min(t.rect.width, t.rect.height)))).toBeGreaterThanOrEqual(7.9);
  });
  it("puts the tail into one tile, and loses nothing", () => {
    const many = Array.from({ length: 500 }, (_, i) => ({ id: `n${i}`, value: 500 - i }));
    const tiles = placeTiles(many, area, { most: 40 });
    expect(tiles).toHaveLength(41);
    expect(tiles.find((t) => t.id === SMALL_TILES)!.ids).toHaveLength(460);
    expect(tiles.reduce((s, t) => s + t.value, 0)).toBe(many.reduce((s, t) => s + t.value, 0));
    expect(placeTiles(many, { ...area, width: 0 })).toEqual([]);
  });
});

describe("splitFree and labels", () => {
  it("keeps the free space until the window is full", () => {
    expect(splitFree(100_000, 200_000, 600, 300).free!.width).toBeCloseTo(298);
    expect(splitFree(199_999, 200_000, 600, 300).free!.width).toBeGreaterThanOrEqual(10);
    expect(splitFree(0, 200_000, 600, 300)).toMatchObject({ used: { width: 0 }, free: { width: 598 } });
    expect(splitFree(200_000, 200_000, 600, 300).free).toBeNull();
    expect(splitFree(250_000, 200_000, 600, 300)).toMatchObject({ used: { width: 600 }, free: null });
  });
  it("shows a whole word or none, and none under 24px", () => {
    const words = ["src/cart/total.ts", "total.ts", "File"];
    expect(fitLabel(words, { width: 200, height: 40 })).toBe("src/cart/total.ts");
    expect(fitLabel(words, { width: 80, height: 40 })).toBe("total.ts");
    expect(fitLabel(words, { width: 30, height: 40 })).toBeUndefined();
    expect(fitLabel(words, { width: 200, height: 23 })).toBeUndefined();
    expect(fitLabel(words, { width: 23, height: 200 })).toBeUndefined();
  });
  it("works out what was there before from the summary itself", () => {
    expect(beforeOf(entries).map((e) => e.id)).toEqual(["s", "a", "b", "z"]);
  });
});

describe("ContextMap", () => {
  const wide = vi.fn(() => 700);
  beforeEach(() => void vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(wide));
  afterEach(() => { vi.restoreAllMocks(); wide.mockReturnValue(700); });

  it("has a tile for free space, also with nothing in the window, and none once it is full", () => {
    const { rerender } = render(<ContextMap entries={entries} limit={100_000} />);
    expect(screen.getByRole("img", { name: "Free space, 75K tokens" })).toBeTruthy();
    rerender(<ContextMap entries={[]} limit={100_000} />);
    expect(screen.getByRole("img", { name: "Free space, 100K tokens" })).toBeTruthy();
    rerender(<ContextMap entries={[{ ...entries[0], tokens: 99_990 }]} limit={100_000} />);
    expect(screen.getByRole("img", { name: "Free space, 10 tokens" })).toBeTruthy();
    rerender(<ContextMap entries={[{ ...entries[0], tokens: 100_000 }]} limit={100_000} />);
    expect(screen.queryByRole("img", { name: /Free space/ })).toBeNull();
  });
  it("prints no cut-off text in small tiles, but still names them", () => {
    render(<ContextMap entries={[...entries, { id: "t", kind: "files", label: "src/a.ts", tokens: 12 }]} limit={100_000} />);
    expect(tile(/^File: src\/a\.ts, 12 tokens/).textContent).toBe("");
    for (const t of map()) if (parseFloat(t.style.width) < 24 || parseFloat(t.style.height) < 24) expect(t.textContent).toBe("");
  });
  it("keeps the replaced tiles under the summary, and brings the same elements back", () => {
    const change = vi.fn();
    render(<ContextMap entries={entries} limit={100_000} onViewChange={change} />);
    const old = document.querySelector<HTMLElement>('[data-tile="a"]')!;
    const sum = document.querySelector<HTMLElement>('[data-tile="sum"]')!;
    expect(old.hasAttribute("data-gone") && old.hasAttribute("inert")).toBe(true);
    expect(old.style.left).toBe(sum.style.left);
    fireEvent.click(screen.getByRole("radio", { name: "Before" }));
    expect(change).toHaveBeenCalledWith("before");
    expect(document.querySelector('[data-tile="a"]')).toBe(old);
    expect(old.hasAttribute("data-gone")).toBe(false);
    expect(sum.hasAttribute("data-gone")).toBe(true);
    expect(screen.getByRole("img", { name: "Free space, 10K tokens" })).toBeTruthy();
    expect(screen.getByText(/2 parts became one summary/).textContent).toContain("70K → 5K");
  });
  it("is one tab stop with arrows, and opens a card with the exact number", () => {
    render(<ContextMap entries={entries} limit={100_000} defaultView="before" />);
    const [first, second] = map();
    expect(map().filter((t) => t.tabIndex === 0)).toEqual([first]);
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "End" });
    expect(document.activeElement).not.toBe(first);
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(first);
    fireEvent.click(second);
    expect(second.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("dialog", { hidden: true }).textContent).toContain("30,000");
  });
  it("lists every part, also the one without a tile, with bars instead of a map when it is narrow", () => {
    const { rerender } = render(<ContextMap entries={entries} limit={100_000} rows={1} />);
    fireEvent.click(screen.getByRole("button", { name: /^2 more, 5K tokens/ }));
    expect(screen.getByRole("button", { name: "Memory: Nothing yet, empty, not in the map" })).toBeTruthy();
    wide.mockReturnValue(320);
    rerender(<div><ContextMap entries={entries} limit={100_000} /></div>);
    expect(map()).toHaveLength(0);
    expect(within(screen.getByRole("list")).getByText("Free space")).toBeTruthy();
  });
  it("keeps the rows still under the pointer and ranks them again afterwards", () => {
    const parts = (a: number): ContextMapProps["entries"] => [{ id: "a", kind: "chat", label: "Alpha", tokens: a }, { id: "b", kind: "chat", label: "Beta", tokens: 500 }];
    const names = () => [...document.querySelectorAll(".ds-cmap__name")].map((n) => n.textContent);
    const { rerender } = render(<ContextMap entries={parts(100)} limit={1000} />);
    fireEvent.pointerEnter(screen.getByRole("list"));
    rerender(<ContextMap entries={parts(900)} limit={1000} />);
    expect(names()).toEqual(["Beta", "Alpha"]);
    fireEvent.pointerLeave(screen.getByRole("list"));
    expect(names()).toEqual(["Alpha", "Beta"]);
  });
  it("says when it is empty, loading or failed", () => {
    const { rerender } = render(<ContextMap entries={[]} limit={1000} />);
    expect(screen.getByText(/Nothing in here yet/)).toBeTruthy();
    rerender(<ContextMap entries={[]} limit={1000} loading />);
    expect(screen.getByRole("region").getAttribute("aria-busy")).toBe("true");
    const retry = vi.fn();
    rerender(<ContextMap entries={[]} limit={1000} error="No answer." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalled();
    expect(screen.queryByText("0% full")).toBeNull();
  });
});
