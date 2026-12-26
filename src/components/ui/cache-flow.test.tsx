// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANSWER, CACHE, CacheFlow, cachePaths, dotFrames, FAILED, flowDots, formatRate, PASS, splitRate, type CacheModel, type CacheSource } from "./cache-flow";
import { placeCards } from "@/kernel";

const sources: CacheSource[] = [{ id: "a", name: "Help center", rate: 210, hitRate: 0.742 }, { id: "b", name: "Chat", rate: 58, hitRate: 0.611 }, { id: "c", name: "API", rate: 169, hitRate: 0.468 }];
const models: CacheModel[] = [{ id: "s", name: "Small", share: 72, errorRate: 0.006 }, { id: "l", name: "Large", share: 28, errorRate: 0.021 }];
const flows = (bands: { from: string; to: string; value: number }[], id: string) => [bands.filter((b) => b.to === id), bands.filter((b) => b.from === id)].map((l) => l.reduce((s, b) => s + b.value, 0));
const card = (name: RegExp) => within(screen.getByRole("group", { name: /through the cache/ })).getByRole("button", { name });
const number = (s: string) => parseFloat(s) * (s.endsWith("K") ? 1e3 : s.endsWith("M") ? 1e6 : 1);

describe("cachePaths", () => {
  it("adds hits and misses up to what came in, at the cache and all the way to the end", () => {
    const p = cachePaths(sources, models);
    expect(p.came).toBe(437);
    expect(p.hits + p.misses).toBeCloseTo(437);
    for (const id of [CACHE, PASS, "s", "l"]) {
      const [came, left] = flows(p.bands, id);
      expect(left).toBeCloseTo(came);
    }
    expect(flows(p.bands, ANSWER)[0] + flows(p.bands, FAILED)[0]).toBeCloseTo(437);
    expect(flows(p.bands, "s")[0] / flows(p.bands, "l")[0]).toBeCloseTo(72 / 28);
  });
  it("still does with broken numbers, too many of everything, and no models", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `n${i}`, name: `N${i}`, rate: i, hitRate: i === 7 ? NaN : i === 8 ? 4 : 0.5 }));
    const p = cachePaths([...many, { id: "x", name: "X", rate: -5, hitRate: 0.2 }], Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, name: `M${i}`, share: i })));
    expect(p.nodes.filter((n) => n.column === 0)).toHaveLength(6);
    expect(p.nodes.filter((n) => n.column === 2 && n.id !== PASS)).toHaveLength(4);
    expect(p.came).toBe(780);
    const [came, left] = flows(p.bands, CACHE);
    expect(came).toBeCloseTo(780);
    expect(left).toBeCloseTo(780);
    expect(flows(cachePaths(sources, []).bands, ANSWER)[0]).toBeCloseTo(437);
    expect(cachePaths(sources, [{ id: "p", name: "P", share: 0 }, { id: "q", name: "Q", share: 0 }]).nodes.find((n) => n.id === "p")!.rate).toBeCloseTo(cachePaths(sources, models).misses / 2);
  });
  it("prints them so that they add up, too", () => {
    for (const [came, hits] of [[437, 280.5], [42.6, 30.3], [9.4, 3.33], [12_449, 8_051], [812_499, 400_500], [3_004_000, 1_111_111]]) {
      const p = splitRate(came, hits);
      expect(number(p.hits) + number(p.misses)).toBeCloseTo(number(p.came), 5);
    }
    expect(splitRate(12_400, 12_370)).toEqual({ came: "12.4K", hits: "12.4K", misses: "30" });
    expect(splitRate(400, 400).misses).toBe("0");
    expect([0.01, 0.42, 8.25, 10.4].map(formatRate)).toEqual(["<0.1", "0.4", "8.3", "10"]);
  });
});

describe("flowDots", () => {
  it("puts a handful on each band, more on a wider one, and one unbroken way past the models", () => {
    const { nodes, bands, came } = cachePaths(sources, models);
    const plan = placeCards([0, 1, 2, 3].map((c) => nodes.filter((n) => n.column === c).map((n) => n.id)), bands, { height: 260, card: 50, bare: [PASS] });
    const dots = flowDots(plan, (c) => c * 180, 120, came, () => "red");
    const on = (id: string) => dots.filter((d) => d.id.startsWith(`${id} `));
    expect(on(`${CACHE}>${PASS}`)).toHaveLength(4);
    expect(on("b>" + CACHE)).toHaveLength(1);
    expect(Math.max(...bands.map((b) => on(b.id).length))).toBeLessThanOrEqual(6);
    expect(on(`${PASS}>${ANSWER}`)).toHaveLength(0);
    const [short, long] = [on("b>" + CACHE)[0].way, on(`${CACHE}>${PASS}`)[0].way];
    expect(long).toHaveLength(short.length * 2);
    expect([long[0][0], long.at(-1)![0]]).toEqual([300, 540]);
  });
  it("sends a dot along its way at an even pace, to the very end", () => {
    expect(dotFrames("x", [[2, 2], [32, 42], [32, 92]])).toBe("@keyframes x{0%{transform:translate(0px,0px)}50%{transform:translate(30px,40px)}100%{transform:translate(30px,90px)}}");
    expect(dotFrames("x", [[2, 2], [2, 2]])).not.toContain("NaN");
  });
});

describe("CacheFlow", () => {
  let wide = 700;
  beforeEach(() => { wide = 700; vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => wide); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("leads with the hit rate and its change in points", () => {
    const { container, rerender } = render(<CacheFlow sources={sources} models={models} previousHitRate={0.587} />);
    expect(container.querySelector(".ds-cflow__sum")!.textContent).toBe("61.9% hits, 437 requests a second3.2 points against the period before");
    expect(card(/^Cache, 437 requests a second, 270 hit, 167 missed/).textContent).toContain("270 hit167 missed");
    rerender(<CacheFlow sources={sources} models={models} />);
    expect(container.textContent).not.toContain("the period before");
  });
  it("shows the bands without dots when motion is reduced", () => {
    const { container, unmount } = render(<CacheFlow sources={sources} models={models} />);
    const bands = container.querySelectorAll(".ds-flow path").length;
    expect(container.querySelectorAll(".ds-cflow__dots i").length).toBeGreaterThan(bands / 2);
    unmount();
    vi.stubGlobal("matchMedia", (media: string) => ({ matches: /reduce/.test(media), media, addEventListener() {}, removeEventListener() {} }));
    const calm = render(<CacheFlow sources={sources} models={models} />).container;
    expect(calm.querySelectorAll(".ds-cflow__dots i")).toHaveLength(0);
    expect(calm.querySelectorAll(".ds-flow path")).toHaveLength(bands);
  });
  it("walks from card to card, never onto the way past the models, and opens what a source gets from the cache", () => {
    const open = vi.fn();
    render(<CacheFlow sources={sources} models={models} onOpenChange={open} />);
    act(() => card(/^Help center/).focus());
    for (const name of [/^Cache/, /^Small/, /^(Answered|Failed)/]) {
      fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
      expect(document.activeElement!.getAttribute("aria-label")).toMatch(name);
    }
    fireEvent.click(card(/^API, 169 requests a second, 47% answered from the cache/));
    expect(open).toHaveBeenCalledWith("c");
    const text = screen.getByRole("dialog", { hidden: true }).textContent;
    expect(text).toContain("46.8%");
    expect(text).toContain("Cache79 a second");
    expect(text).toContain("Models90 a second");
  });
  it("starts at the cache when it is narrow, and lists the sources with their hit rates", () => {
    wide = 340;
    render(<CacheFlow sources={sources} models={models} />);
    expect(within(screen.getByRole("group", { name: /through the cache/ })).queryByRole("button", { name: /^Chat/ })).toBeNull();
    expect(within(screen.getByRole("list", { name: "Sources" })).getByText("Chat").closest("li")!.textContent).toBe("Chat58/s61% hit");
  });
  it("switches the range, and says what is unknown, empty, loading or failed", () => {
    const change = vi.fn();
    const { rerender } = render(<CacheFlow sources={[{ ...sources[0], hitRate: NaN }]} models={models} ranges={["1h", "24h"]} onRangeChange={change} />);
    fireEvent.click(screen.getByRole("radio", { name: "24h" }));
    expect(change).toHaveBeenCalledWith("24h");
    expect(screen.getByText(/Hit rate unknown for Help center/)).toBeTruthy();
    expect(card(/^Help center, 210 requests a second, hit rate unknown/).textContent).not.toContain("0%");
    rerender(<CacheFlow sources={[]} models={models} />);
    expect(screen.getByText(/No requests in this period/)).toBeTruthy();
    rerender(<CacheFlow sources={[]} models={models} loading />);
    expect(screen.getByRole("region").getAttribute("aria-busy")).toBe("true");
    const retry = vi.fn();
    rerender(<CacheFlow sources={[]} models={models} error="No answer." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalled();
  });
});
