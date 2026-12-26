// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { spread, thin, TrendChart } from "./trend-chart";

const labels = ["Mon", "Tue", "Wed", "Thu"];
beforeAll(() => {
  // jsdom has no layout; the chart waits for a width before it draws
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 500 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 180 });
});

describe("thin", () => {
  it("keeps the ends and every spike of a thousand points", () => {
    const v = Array.from({ length: 1000 }, (_, i) => Math.sin(i / 40) * 10);
    v[333] = 500;
    v[777] = -500;
    const kept = thin(v, 200);
    expect(kept.length).toBeLessThanOrEqual(202);
    for (const i of [0, 333, 777, 999]) expect(kept).toContain(i);
    expect(kept).toEqual([...kept].sort((a, b) => a - b));
  });
  it("keeps gaps, and leaves short data alone", () => {
    const v: (number | null)[] = Array.from({ length: 1000 }, () => 1);
    v[500] = v[501] = null;
    expect(thin(v, 100)).toContain(500);
    expect(thin([1, null, 3], 100)).toEqual([0, 1, 2]);
  });
});

describe("spread", () => {
  it("keeps every label near its line instead of pushing all of them down", () => {
    expect(spread([50, 52, 60], 15, 0, 100)).toEqual([39, 54, 69]);
    expect(spread([20, 60, 90], 15, 0, 100)).toEqual([20, 60, 90]);
    expect(spread([], 15, 0, 100)).toEqual([]);
  });
  it("separates labels without changing their order or leaving the box", () => {
    const out = spread([50, 52, 51, 98], 15, 0, 100);
    const sorted = [out[0], out[2], out[1], out[3]];
    for (let i = 1; i < 4; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(15);
    expect(Math.max(...out)).toBeLessThanOrEqual(100);
  });
});

describe("TrendChart", () => {
  it("walks through the points and reads them out", () => {
    render(<TrendChart label="Runs" labels={labels} series={[{ label: "Now", values: [10, 20, null, 40] }, { label: "Before", values: [1, 2, 3, 4], previous: true }]} />);
    const s = screen.getByRole("slider", { name: "Runs" });
    fireEvent.keyDown(s, { key: "Home" });
    expect(s.getAttribute("aria-valuetext")).toBe("Mon: Now 10, Before 1");
    fireEvent.keyDown(s, { key: "ArrowRight" });
    fireEvent.keyDown(s, { key: "ArrowRight" });
    expect(s.getAttribute("aria-valuetext")).toBe("Wed: Now no data, Before 3");
    fireEvent.keyDown(s, { key: "End" });
    fireEvent.keyDown(s, { key: "ArrowRight" });
    expect(s.getAttribute("aria-valuenow")).toBe("3");
  });

  it("keeps two charts with one index in step", () => {
    function Two() {
      const [i, set] = useState<number | null>(null);
      return <>{["A", "B"].map((l) => <TrendChart key={l} label={l} labels={labels} series={[{ label: l, values: [1, 2, 3, 4] }]} index={i} onIndexChange={set} />)}</>;
    }
    render(<Two />);
    fireEvent.keyDown(screen.getByRole("slider", { name: "A" }), { key: "Home" });
    expect(screen.getByRole("slider", { name: "B" }).getAttribute("aria-valuetext")).toBe("Mon: 1");
  });

  it("draws a gap as a gap, and says when the axis doesn't start at zero", () => {
    const { container, rerender } = render(<TrendChart label="x" labels={labels} zero={false} series={[{ label: "x", values: [90, null, 94, 96] }]} />);
    expect(container.querySelectorAll('path[stroke="currentColor"]')).toHaveLength(1);
    expect(container.querySelectorAll('circle[r="2"]')).toHaveLength(1);
    expect(screen.getByText("The axis starts at 90.")).toBeTruthy();
    rerender(<TrendChart label="x" labels={labels} zero={false} variant="bar" series={[{ label: "x", values: [90, null, 94, 96] }]} />);
    expect(screen.queryByText(/The axis starts/)).toBeNull();
  });

  it("copes with nothing, one point and a flat line", () => {
    const { container, rerender } = render(<TrendChart label="x" labels={[]} series={[]} />);
    expect(screen.getByText("No data for this period")).toBeTruthy();
    for (const values of [[5], [7, 7, 7], [0, 0, 0]]) {
      rerender(<TrendChart label="x" labels={values.map(String)} zero={false} series={[{ label: "x", values }]} />);
      expect(container.innerHTML).not.toContain("NaN");
      expect(container.innerHTML).not.toContain("Infinity");
    }
  });
});
