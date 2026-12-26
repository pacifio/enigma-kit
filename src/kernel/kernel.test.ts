import { describe, expect, it } from "vitest";
import { formatAgo, formatClock, formatCost, formatCount, formatDate, formatDuration, formatNumber, formatPercent, listed, plural, csvCell, formatDollars } from "./format";
import { axisSpan, linear, niceTicks, timeTicks } from "./scale";
import { band, curve, elbow, linePath, loopBack, smoothPath } from "./path";
import { layoutTree, type TreeInput } from "./layout/tree";
import { layoutLayers, spreadRow, trackRows } from "./layout/layered";
import { assignLanes, packRows } from "./layout/lanes";
import { treemap } from "./layout/treemap";
import { layoutFlow } from "./layout/flow";
import { ring } from "./layout/ring";
import { branchStatus, criticalPath, flatten, needsYou, nestSpans, rollup, runLength, unionLength, type Run, type Span } from "./model";
import { wholeWords, words } from "./stream";

// Small deterministic random source, so a failing case can be reproduced
const random = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const span = (id: string, o: Partial<Span> = {}): Span => ({ id, agentId: "a", kind: "tool", name: id, status: "done", start: 0, end: 10, ...o });

describe("format", () => {
  it("writes numbers and dates exactly as the browser's own function does", () => {
    for (const v of [0, 7, 999, 1000, 12_408, -3, 0.125, 2.5, 1234.5678, 1e12, NaN, Infinity]) expect(formatNumber(v)).toBe(v.toLocaleString("en-US"));
    for (const v of [0, 5, 0.25, 1999.999]) expect(formatNumber(v, 2, 2)).toBe(v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    for (const v of [0, 0.4, 0.5, 2.5, 99.49999, 999.4, 999.5, 1234.5, -2.5]) expect(formatNumber(v, 0)).toBe(v.toLocaleString("en-US", { maximumFractionDigits: 0 }));
    const at = Date.UTC(2026, 11, 26, 15, 4);
    for (const how of [{ month: "short", day: "numeric" }, { hour: "numeric", minute: "2-digit" }, { dateStyle: "medium", timeStyle: "short" }] as const) expect(formatDate(at, how)).toBe(new Date(at).toLocaleString("en-US", how));
    expect(formatDate(NaN, { month: "short" })).toBe("Invalid Date");
  });
  it("rounds durations without ever reading 60s or 60m", () => {
    expect(formatDuration(0.4)).toBe("<1ms");
    expect(formatDuration(480)).toBe("480ms");
    expect([0.0999, 0.1, 0.099, 10 * 0.01].map(formatCost)).toEqual(["$0.10", "$0.10", "$0.099", "$0.10"]);
    expect(formatDuration(2400)).toBe("2.4s");
    expect(formatDuration(59_600)).toBe("1m 00s");
    expect(formatDuration(64_000)).toBe("1m 04s");
    expect(formatDuration(3_599_700)).toBe("1h 00m");
    expect(formatDuration(3_720_000)).toBe("1h 02m");
    expect(formatDuration(3 * 86_400_000 + 4 * 3_600_000)).toBe("3d 4h");
    expect(formatDuration(1900, true)).toBe("1s");
    expect(formatDuration(-5)).toBe("0ms");
    expect(formatDuration(NaN)).toBe("–");
  });
  it("clocks", () => {
    expect(formatClock(42_900)).toBe("0:42");
    expect(formatClock(725_000)).toBe("12:05");
    expect(formatClock(3_723_000)).toBe("1:02:03");
  });
  it("counts never show 1000K", () => {
    expect(formatCount(842)).toBe("842");
    expect(formatCount(12_400)).toBe("12.4K");
    expect(formatCount(999_970)).toBe("1M");
    expect(formatCount(142_000)).toBe("142K");
    expect(formatCount(6_200_000)).toBe("6.2M");
  });
  it("costs keep tiny amounts visible", () => {
    expect(formatCost(0.0042)).toBe("$0.0042");
    expect(formatCost(0.42)).toBe("$0.42");
    expect(formatCost(41.6)).toBe("$41.60");
    expect(formatCost(1204.4)).toBe("$1,204");
    expect(formatCost(0)).toBe("$0.00");
    expect(formatCost(0.00001)).toBe("<$0.0001");
    expect(formatCost(-0.5)).toBe("−$0.50");
  });
  it("ago, percent, plural", () => {
    const now = 1e12;
    expect(formatAgo(now - 10_000, now)).toBe("now");
    expect(formatAgo(now - 4 * 60_000, now)).toBe("4m");
    expect(formatAgo(now - 59.8 * 60_000, now)).toBe("1h");
    expect(formatAgo(now - 3 * 86_400_000, now)).toBe("3d");
    expect(formatPercent(0.982, 1)).toBe("98.2%");
    expect(formatPercent(0.9996)).toBe("99%");
    expect(formatPercent(1)).toBe("100%");
    expect(formatPercent(0.002)).toBe("<1%");
    expect(plural(1, "agent")).toBe("1 agent");
    expect(plural(0, "agent")).toBe("0 agents");
  });
});

describe("scale", () => {
  it("maps, inverts and survives an empty domain", () => {
    const s = linear([0, 200], [10, 110]);
    expect(s(100)).toBe(60);
    expect(s.invert(60)).toBe(100);
    expect(linear([5, 5], [0, 100])(5)).toBe(0);
    expect(linear([0, 1], [0, 10], true)(3)).toBe(10);
  });
  it("value ticks are round and cover the maximum", () => {
    for (const max of [1, 7, 9.3, 42, 999, 142_000, 0.034]) {
      const t = niceTicks(0, max);
      expect(t[0]).toBe(0);
      expect(t[t.length - 1]).toBeGreaterThanOrEqual(max);
      expect(t.length).toBeLessThanOrEqual(7);
    }
    expect(niceTicks(3, 3)).toEqual([3]);
  });
  it("time ticks keep their distance", () => {
    for (const len of [900, 12_000, 95_000, 3_600_000, 90_000_000]) {
      const t = timeTicks(len, 600);
      if (t.length > 1) expect(((t[1] - t[0]) / len) * 600).toBeGreaterThanOrEqual(64);
      expect(t[t.length - 1]).toBeLessThanOrEqual(len);
    }
  });
  it("a live axis grows in steps, never shrinks and always has room", () => {
    let last = 0;
    const seen = new Set<number>();
    for (let ms = 0; ms < 4 * 3_600_000; ms += 1700) {
      const a = axisSpan(ms);
      expect(a).toBeGreaterThanOrEqual(ms);
      expect(a).toBeGreaterThanOrEqual(last);
      last = a;
      seen.add(a);
    }
    expect(seen.size).toBeLessThan(40);
  });
});

describe("paths", () => {
  it("start and end where asked and hold no NaN", () => {
    const a = { x: 10, y: 20 };
    for (const b of [{ x: 10, y: 90 }, { x: 80, y: 90 }, { x: -40, y: 21 }, { x: 11, y: 20 }]) {
      for (const d of [elbow(a, b), elbow(a, b, 8, "right"), curve(a, b), curve(a, b, "down"), loopBack(a, b), loopBack(a, b, -30)]) {
        expect(d.startsWith("M10 20")).toBe(true);
        expect(d).not.toMatch(/NaN|Infinity/);
      }
    }
    expect(band(0, 0, 10, 50, 5, 15)).not.toMatch(/NaN/);
  });
  it("gaps break the line, smooth lines never overshoot", () => {
    expect(linePath([{ x: 0, y: 0 }, null, { x: 2, y: 2 }])).toBe("M0 0M2 2");
    const d = smoothPath([{ x: 0, y: 100 }, { x: 10, y: 100 }, { x: 20, y: 0 }, { x: 30, y: 0 }]);
    const ys = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(100);
  });
});

describe("curve", () => {
  it("bends between its two ends, also when it runs left or up", () => {
    expect(curve({ x: 0, y: 0 }, { x: 200, y: 100 })).toBe("M0 0C100 0 100 100 200 100");
    expect(curve({ x: 300, y: 0 }, { x: 100, y: 100 })).toBe("M300 0C200 0 200 100 100 100");
    expect(curve({ x: 0, y: 200 }, { x: 80, y: 0 }, "down")).toBe("M0 200C0 100 80 100 80 0");
  });
});

describe("tree layout", () => {
  it("never overlaps, for 60 random trees in both directions", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rnd = random(seed);
      let id = 0;
      const make = (d: number): TreeInput<unknown> => ({ id: `n${id++}`, children: d >= 4 ? [] : Array.from({ length: Math.floor(rnd() * 4) }, () => make(d + 1)) });
      const root = make(0);
      const sizes = new Map<string, { width: number; height: number }>();
      const size = (k: string) => sizes.get(k) ?? (sizes.set(k, { width: 60 + rnd() * 120, height: 30 + rnd() * 60 }), sizes.get(k)!);
      for (const direction of ["down", "right"] as const) {
        const { nodes, width, height } = layoutTree(root, { size, gapX: 12, gapY: 24, direction });
        for (const [i, a] of nodes.entries()) {
          expect(a.x).toBeGreaterThanOrEqual(-0.01);
          expect(a.y).toBeGreaterThanOrEqual(-0.01);
          expect(a.x + a.width).toBeLessThanOrEqual(width + 0.01);
          expect(a.y + a.height).toBeLessThanOrEqual(height + 0.01);
          for (const b of nodes.slice(i + 1)) {
            const apart = a.x + a.width <= b.x + 0.01 || b.x + b.width <= a.x + 0.01 || a.y + a.height <= b.y + 0.01 || b.y + b.height <= a.y + 0.01;
            expect(apart).toBe(true);
          }
        }
      }
    }
  });
});

describe("layered layout", () => {
  const size = () => ({ width: 100, height: 40 });
  it("runs forward and reports loops as back edges", () => {
    const ids = ["plan", "build", "qa", "review", "ship"];
    const edges = [["plan", "build"], ["build", "qa"], ["qa", "build"], ["qa", "review"], ["review", "plan"], ["review", "ship"]].map(([from, to]) => ({ from, to }));
    const { nodes, back } = layoutLayers(ids, edges, { size });
    const x = new Map(nodes.map((n) => [n.id, n.x]));
    expect(back.map((e) => `${e.from}>${e.to}`).sort()).toEqual(["qa>build", "review>plan"]);
    for (const e of edges) if (!back.includes(e)) expect(x.get(e.to)!).toBeGreaterThan(x.get(e.from)!);
  });
  it("copes with self loops, unknown ids, cycles without an entry and unconnected nodes", () => {
    const { nodes, back } = layoutLayers(["a", "b", "c"], [{ from: "a", to: "b" }, { from: "b", to: "a" }, { from: "a", to: "a" }, { from: "a", to: "nope" }], { size, direction: "down" });
    expect(nodes).toHaveLength(3);
    expect(back).toHaveLength(2);
    expect(nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);
  });
  it("puts nothing on top of anything else", () => {
    const rnd = random(7);
    const ids = Array.from({ length: 24 }, (_, i) => `n${i}`);
    const edges = Array.from({ length: 40 }, () => ({ from: ids[Math.floor(rnd() * 24)], to: ids[Math.floor(rnd() * 24)] }));
    const { nodes } = layoutLayers(ids, edges, { size });
    for (const [i, a] of nodes.entries()) for (const b of nodes.slice(i + 1)) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
  });
});

describe("lanes and rows", () => {
  it("rewinding opens a new lane, the first line keeps its own", () => {
    const { lane, lanes } = assignLanes([{ id: "1" }, { id: "2", parentId: "1" }, { id: "3", parentId: "2" }, { id: "2b", parentId: "1" }, { id: "3b", parentId: "2b" }]);
    expect([lane.get("1"), lane.get("2"), lane.get("3")]).toEqual([0, 0, 0]);
    expect([lane.get("2b"), lane.get("3b")]).toEqual([1, 1]);
    expect(lanes).toBe(2);
  });
  it("a finished branch gives its lane back", () => {
    const { lanes } = assignLanes([{ id: "a" }, { id: "b", parentId: "a" }, { id: "x", parentId: "a" }, { id: "c", parentId: "b" }, { id: "d", parentId: "c" }, { id: "y", parentId: "c" }, { id: "e", parentId: "d" }]);
    expect(lanes).toBe(2);
  });
  it("overlapping calls never share a row", () => {
    const rnd = random(3);
    const items = Array.from({ length: 80 }, () => { const start = rnd() * 100; return { start, end: start + rnd() * 20 }; });
    const { row } = packRows(items, 0.5);
    for (const a of items) for (const b of items) if (a !== b && row.get(a) === row.get(b)) expect(a.end + 0.5 <= b.start || b.end + 0.5 <= a.start).toBe(true);
  });
});

describe("treemap and flow", () => {
  it("tiles fill the area in proportion and stay inside", () => {
    const items = [50, 30, 12, 5, 2, 1, 0].map((v, i) => ({ v, i }));
    const area = { x: 10, y: 20, width: 300, height: 180 };
    const rects = treemap(items, area, (t) => t.v, { gap: 0 });
    expect(rects.size).toBe(6);
    let sum = 0;
    for (const [t, r] of rects) {
      sum += r.width * r.height;
      expect(r.width * r.height).toBeCloseTo((t.v / 100) * 300 * 180, 4);
      expect(r.x).toBeGreaterThanOrEqual(area.x - 1e-6);
      expect(r.y + r.height).toBeLessThanOrEqual(area.y + area.height + 1e-6);
    }
    expect(sum).toBeCloseTo(300 * 180, 4);
    expect(treemap(items, { ...area, width: 0 }, (t) => t.v).size).toBe(0);
  });
  it("bands leaving a node add up to its height and nothing exceeds the diagram", () => {
    const links = [{ from: "sys", to: "opus", value: 30 }, { from: "tool", to: "opus", value: 50 }, { from: "tool", to: "haiku", value: 20 }, { from: "opus", to: "ok", value: 70 }, { from: "opus", to: "retry", value: 10 }, { from: "haiku", to: "ok", value: 20 }];
    const { nodes, bands, scale } = layoutFlow([["sys", "tool"], ["opus", "haiku"], ["ok", "retry"]], links, 200);
    for (const n of nodes) expect(n.y + n.height).toBeLessThanOrEqual(200.01);
    const tool = nodes.find((n) => n.id === "tool")!;
    expect(bands.filter((b) => b.from === "tool").reduce((s, b) => s + b.thickness, 0)).toBeCloseTo(tool.height, 5);
    expect(scale).toBeGreaterThan(0);
    expect(layoutFlow([["a"], ["b"]], [], 100).bands).toEqual([]);
  });
  it("ring spreads evenly and centers a single slot", () => {
    expect(ring(4, { rx: 10 })).toHaveLength(4);
    expect(ring(1, { rx: 10, from: 120, to: 240 })[0].angle).toBe(180);
    expect(ring(0, { rx: 10 })).toEqual([]);
  });
});

describe("run model", () => {
  const spans = [span("lead", { kind: "agent", end: 100, cost: 1 }), span("b", { parentId: "lead", start: 20, end: 60, cost: 2, tokensIn: 5 }), span("a", { parentId: "lead", start: 5, end: 30, cost: 3 }), span("deep", { parentId: "a", start: 6, end: 9, cost: 4, status: "failed" })];
  it("nests in start order and rolls up own costs once", () => {
    const { roots, orphans } = nestSpans(spans);
    expect(orphans).toEqual([]);
    expect(roots[0].children.map((c) => c.id)).toEqual(["a", "b"]);
    expect(rollup(roots[0])).toEqual({ cost: 10, tokens: 5, spans: 4 });
    expect(flatten(roots).map((n) => n.id)).toEqual(["lead", "a", "deep", "b"]);
    expect(flatten(roots, new Set(["a"])).map((n) => n.id)).toEqual(["lead", "a", "b"]);
    expect(branchStatus(roots[0])).toBe("failed");
  });
  it("holds back spans whose parent is missing or that form a loop", () => {
    const { roots, orphans } = nestSpans([span("r"), span("late", { parentId: "not-here-yet" }), span("x", { parentId: "y" }), span("y", { parentId: "x" })]);
    expect(roots.map((n) => n.id)).toEqual(["r"]);
    expect(orphans.map((o) => o.id).sort()).toEqual(["late", "x", "y"]);
  });
  it("finds the chain that decides the end", () => {
    const s = [span("a", { start: 0, end: 10 }), span("b", { agentId: "b", start: 0, end: 25 }), span("c", { start: 25, end: 40, dependsOn: ["a", "b"] })];
    expect(criticalPath(s)).toEqual(["b", "c"]);
    expect(criticalPath([])).toEqual([]);
    const two = [span("d", { start: 0, end: 10 }), span("e", { start: 12, end: 30 })];
    expect(criticalPath(two)).toEqual(["d", "e"]);
    // An empty list is an answer, not a gap to guess
    expect(criticalPath([two[0], { ...two[1], dependsOn: [] }])).toEqual(["e"]);
  });
  it("counts parallel time once and lets running spans reach now", () => {
    expect(unionLength([[0, 10], [5, 15], [20, 30], [22, 24], [9, 3]])).toBe(25);
    expect(runLength([span("a", { end: 40 }), span("b", { status: "running", start: 30, end: undefined })], 90)).toBe(90);
  });
  it("lists only open approvals, oldest first", () => {
    const approvals = (["pending", "approved", "pending"] as const).map((status, i) => ({ id: `${i}`, agentId: "a", title: "", risk: "low" as const, status, at: 10 - i }));
    expect(needsYou({ approvals } as unknown as Run).map((a) => a.id)).toEqual(["2", "0"]);
  });
});

describe("stream", () => {
  it("splitting into words loses nothing", () => {
    for (const t of ["Hello  world\n\nNew paragraph. ", "  leading", "one", "", "日本語 テキスト\n- item"]) expect(words(t).join("")).toBe(t);
  });
  it("holds back the half word only while more is coming", () => {
    expect(wholeWords("Send the resto", true)).toBe("Send the ");
    expect(wholeWords("Send the resto", false)).toBe("Send the resto");
    expect(wholeWords("Send the ", true)).toBe("Send the ");
    expect(wholeWords("こんにちは", true)).toBe("こんにちは");
  });
});

describe("listed", () => {
  it("puts names into a sentence and stops at three when there are five", () => {
    expect([[], ["A"], ["A", "B"], ["A, Inc.", "B", "C"], ["A", "B", "C", "D", "E"]].map(listed)).toEqual(["", "A", "A and B", "A, Inc., B and C", "A, B, C and 2 more"]);
  });
});

describe("rows of a layered diagram", () => {
  it("spreads a row without changing its order", () => {
    expect(spreadRow([100, 100], [40, 40], 10)).toEqual([75, 125]);
    expect(spreadRow([0, 200], [40, 40], 10)).toEqual([0, 200]);
  });
  it("gives lines that would hide each other a height of their own, and lines to one card the same", () => {
    expect(trackRows([{ from: "a", a: 0, ends: [100] }, { from: "b", a: 200, ends: [100] }]).rows).toBe(1);
    expect(trackRows([{ from: "a", a: 0, ends: [150] }, { from: "b", a: 200, ends: [50] }]).rows).toBe(2);
    // b starts right above where a ends, so b leaves first
    const { row } = trackRows([{ from: "a", a: 0, ends: [200] }, { from: "b", a: 200, ends: [300] }]);
    expect(row.get("b")!).toBeLessThan(row.get("a")!);
  });
});

describe("money and names on their way out", () => {
  it("writes short dollars, and cells that can't run in a spreadsheet", () => {
    expect([0, 850, 1500, 2_100_000, -40, NaN].map(formatDollars)).toEqual(["$0", "$850", "$1.5K", "$2.1M", "−$40", "–"]);
    expect(["=1+1", "a,b", 'say "hi"', 1.23456, null].map(csvCell)).toEqual(["'=1+1", '"a,b"', '"say ""hi"""', "1.2346", ""]);
  });
});
