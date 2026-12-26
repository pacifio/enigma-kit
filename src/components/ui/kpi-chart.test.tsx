// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { KpiChart, pickLines } from "./kpi-chart";

const labels = ["Mon", "Tue", "Wed"];
beforeAll(() => {
  // No layout in jsdom, and the chart waits for a width; numbers go to their value at once
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 600 });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});

const line = (label: string, ...values: (number | null)[]) => ({ label, values });

describe("pickLines", () => {
  const many = [line("a", 1, 1), line("b", 9, 9), line("c", 3, null), line("d", 8, 8), line("e", null, null), { ...line("before", 5, 5), previous: true }];
  it("adds up the small ones and keeps the order of the big ones", () => {
    const { lines, left } = pickLines(many, 3);
    expect(lines.map((l) => l.label)).toEqual(["b", "d", "before", "3 more"]);
    expect(lines[3].values).toEqual([4, 1]);
    expect(left).toBe(3);
  });
  it("keeps a gap where none of them was measured", () => {
    expect(pickLines([line("a", 9, 9), line("b", 1, null), line("c", 1, null)], 2).lines[1].values).toEqual([2, null]);
  });
  it("leaves out what can't be added, and leaves few lines alone", () => {
    expect(pickLines(many, 3, "hide").lines.map((l) => l.label)).toEqual(["b", "c", "d", "before"]);
    expect(pickLines(many, 5)).toEqual({ lines: many, left: 0 });
  });
});

describe("KpiChart", () => {
  it("walks through the points with the arrows and reads out every line", () => {
    const { container } = render(<KpiChart title="Cost" value="$41" labels={labels} series={[line("Coder", 1, 5, 3), line("Scout", 4, null, 9)]} />);
    const chart = screen.getByRole("slider", { name: "Cost" });
    expect(container.querySelector(".ds-trend__tip")).toBeNull();
    fireEvent.keyDown(chart, { key: "Home" });
    expect(chart.getAttribute("aria-valuetext")).toBe("Mon: Coder 1, Scout 4");
    // Listed by value, not by the order they came in
    expect(container.querySelector(".ds-trend__tip")!.textContent).toBe("MonScout4Coder1");
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    expect(chart.getAttribute("aria-valuetext")).toBe("Tue: Coder 5, Scout no data");
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(chart.getAttribute("aria-valuenow")).toBe("1");
    fireEvent.keyDown(chart, { key: "Escape" });
    expect(container.querySelector(".ds-trend__tip")).toBeNull();
  });

  it("says so when everything is zero, instead of drawing it", () => {
    const { rerender } = render(<KpiChart title="Errors" value={0} labels={labels} series={[line("Errors", 0, null, 0)]} />);
    expect(screen.getByText("0 the whole time, Mon to Wed")).toBeTruthy();
    expect(screen.queryByRole("slider")).toBeNull();
    rerender(<KpiChart title="Errors" value={1} labels={labels} series={[line("Errors", 0, 1, 0)]} />);
    expect(screen.queryByText(/the whole time/)).toBeNull();
    expect(screen.getByRole("slider")).toBeTruthy();
    // No data is not zero
    rerender(<KpiChart title="Errors" value={null} labels={labels} series={[line("Errors", null, null, null)]} />);
    expect(screen.getByText("No data for this period")).toBeTruthy();
  });

  it("reads the headline with its change, and says what is left out", () => {
    render(<KpiChart title="Cost" value={2741} format={(n) => `$${n}`} change={-0.1} changeLabel="vs last week" labels={labels} rest="hide" max={1} series={[line("a", 1, 2, 3), line("b", 4, 5, 6), line("c", 1, 1, 1)]} />);
    expect(screen.getByText("$2741, down 10% vs last week")).toBeTruthy();
    expect(screen.getByText("2 smaller lines left out")).toBeTruthy();
  });

  it("keeps the old lines while loading, and offers another try when it failed", () => {
    const retry = vi.fn();
    const { container, rerender } = render(<KpiChart title="Runs" value={null} labels={[]} series={[]} loading />);
    expect(container.querySelector(".ui-sklc")).toBeTruthy();
    rerender(<KpiChart title="Runs" value={6} labels={labels} series={[line("Runs", 1, 2, 3)]} loading />);
    expect(container.querySelector(".ui-sklc")).toBeNull();
    expect(screen.getByRole("slider")).toBeTruthy();
    expect(container.querySelector("section")!.getAttribute("aria-busy")).toBe("true");
    rerender(<KpiChart title="Runs" value={null} labels={[]} series={[]} error="The numbers couldn't be loaded." onRetry={retry} />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByText("No data for this period")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
