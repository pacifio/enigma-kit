// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { keepColors } from "@/kernel";
import { breakdown, CompactBreakdown } from "./compact-breakdown";

beforeAll(() => {
  // Numbers go to their value at once
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
const items = (...v: number[]) => v.map((value, i) => ({ label: "abcdefghijklmnop"[i], value }));

describe("breakdown", () => {
  it("hands out percents that add up to 100", () => {
    for (const v of [[1, 1, 1], [1, 1, 1, 1, 1, 1], [33.4, 33.3, 33.3], [9999, 1], [0.5, 12.5, 87], [7]]) {
      const { parts } = breakdown(items(...v));
      expect(sum(parts.map((p) => p.percent))).toBe(100);
      expect(Math.min(...parts.map((p) => p.percent))).toBeGreaterThan(0);
    }
  });
  it("ranks, adds up before rounding, and puts the small ones together", () => {
    const { total, parts } = breakdown(items(1.4, 9, 1.4, 5, 1.4), 4);
    expect(total).toBeCloseTo(18.2);
    expect(parts.map((p) => p.label)).toEqual(["b", "d", "a", "2 more"]);
    expect(parts[3].value).toBeCloseTo(2.8);
    expect(breakdown(items(1, 2, 3, 4), 4).parts).toHaveLength(4);
  });
  it("copes with nothing, zeros and nonsense", () => {
    expect(breakdown([])).toEqual({ total: 0, parts: [] });
    expect(breakdown(items(0, 0)).parts.map((p) => p.percent)).toEqual([0, 0]);
    expect(breakdown(items(NaN, -4, 6)).total).toBe(6);
  });
});

describe("keepColors", () => {
  it("never takes a color back and gives neighbors different ones", () => {
    const known = keepColors(new Map(), ["Coder", "Scout", "Lead"]);
    const before = new Map(known);
    keepColors(known, ["Lead", "Zoe", "Scout", "Writer", "Tester", "Archivist", "Coder"]);
    for (const [id, c] of before) expect(known.get(id)).toBe(c);
    expect(new Set(known.values()).size).toBe(7);
    // The order they come in is their rank, and must not matter
    expect(keepColors(new Map(), ["Lead", "Coder", "Scout"])).toEqual(before);
  });
});

const swatch = (name: RegExp) => screen.getByRole("group", { name }).querySelector("i")!.getAttribute("style");
const top = (c: HTMLElement) => c.querySelector("strong")!.textContent;

describe("CompactBreakdown", () => {
  const data: Record<string, { label: string; value: number }[]> = {
    a: [{ label: "Coder", value: 60 }, { label: "Scout", value: 40 }],
    b: [{ label: "Scout", value: 70 }, { label: "Writer", value: 20 }, { label: "Coder", value: 10 }],
  };
  function Two() {
    const [p, set] = useState("a");
    return <CompactBreakdown title="Cost" periods={[{ id: "a", label: "7d" }, { id: "b", label: "30d" }]} period={p} onPeriodChange={set} items={data[p]} />;
  }
  const order = () => within(screen.getByRole("list")).getAllByRole("group").map((r) => r.getAttribute("aria-label"));

  it("keeps each color and element when the period changes the ranks", () => {
    render(<Two />);
    const [coder, scout] = [swatch(/^Coder/), swatch(/^Scout/)];
    const row = screen.getByRole("group", { name: /^Coder/ });
    expect(order()).toEqual(["Coder, 60, 60%", "Scout, 40, 40%"]);
    fireEvent.click(screen.getByRole("radio", { name: "30d" }));
    expect(order()).toEqual(["Scout, 70, 70%", "Writer, 20, 20%", "Coder, 10, 10%"]);
    expect([swatch(/^Coder/), swatch(/^Scout/)]).toEqual([coder, scout]);
    // Same element, or it couldn't glide
    expect(screen.getByRole("group", { name: /^Coder/ })).toBe(row);
    fireEvent.click(screen.getByRole("radio", { name: "7d" }));
    expect(swatch(/^Coder/)).toBe(coder);
  });

  it("puts the number of a row on top, by pointer and by keyboard", () => {
    const { container } = render(<CompactBreakdown title="Cost" totalLabel="in total" items={data.b} />);
    expect(top(container)).toBe("100");
    fireEvent.pointerEnter(screen.getByRole("group", { name: /^Writer/ }).parentElement!);
    expect(top(container)).toBe("20");
    expect(container.querySelectorAll(".ds-brk__bar [data-at]")).toHaveLength(1);
    fireEvent.pointerLeave(container.querySelector("section")!);
    expect(top(container)).toBe("100");
    const scout = screen.getByRole("group", { name: /^Scout/ });
    fireEvent.focus(scout);
    expect(top(container)).toBe("70");
    fireEvent.keyDown(scout, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("group", { name: /^Coder/ }));
    expect(top(container)).toBe("10");
    fireEvent.blur(document.activeElement!);
    expect(top(container)).toBe("100");
  });

  it("opens the small ones", () => {
    render(<CompactBreakdown title="Calls" max={3} items={items(9, 8, 3, 2, 1)} />);
    const more = screen.getByRole("button", { name: /^3 more, 6/ });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(within(screen.getByRole("list", { name: "3 more" })).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["c3", "d2", "e1"]);
  });

  it("says when it is empty, loading or failed, and keeps old numbers while it loads", () => {
    const retry = vi.fn();
    const { container, rerender } = render(<CompactBreakdown title="Cost" items={[]} />);
    expect(screen.getByText("No data for this period")).toBeTruthy();
    expect(top(container)).toBe("–");
    rerender(<CompactBreakdown title="Cost" items={[]} loading />);
    expect(screen.queryByText("No data for this period")).toBeNull();
    expect(container.querySelector("section")!.getAttribute("aria-busy")).toBe("true");
    rerender(<CompactBreakdown title="Cost" items={data.a} loading />);
    expect(top(container)).toBe("100");
    rerender(<CompactBreakdown title="Cost" items={[]} error="The bill couldn't be loaded." onRetry={retry} />);
    expect(screen.getByRole("alert").textContent).toContain("couldn't be loaded");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
