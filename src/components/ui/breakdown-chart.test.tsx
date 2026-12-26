// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { BreakdownChart, breakDown, type BreakdownDimension, type BreakdownMeasure } from "./breakdown-chart";

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 600 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 180 });
  // jsdom has no popovers; the list only has to be there
  HTMLElement.prototype.showPopover ??= () => {};
  HTMLElement.prototype.hidePopover ??= () => {};
  HTMLElement.prototype.scrollIntoView ??= () => {};
});

const status: BreakdownDimension = { key: "status", label: "Status", values: ["To do", "Doing", "Done"] };
const team: BreakdownDimension = { key: "team", label: "Team" };
const count: BreakdownMeasure = { key: "count", label: "Tasks", unit: "tasks" };
const points: BreakdownMeasure = { key: "points", label: "Points", unit: "points", field: "points" };
const records = [
  { status: "Done", team: "A", points: 1.1 }, { status: "Done", team: "B", points: 2.2 }, { status: "Done", team: "B", points: 3.3 },
  { status: "To do", team: "B", points: 5 }, { status: "Doing", team: "C", points: 40 }, { status: "To do", team: "A", points: undefined },
];
const props = { title: "Sprint", records, dimensions: [status, team], measures: [count, points] };
const bars = (c: HTMLElement) => [...c.querySelectorAll("[data-bar]:not([data-gone])")];
const choose = (picker: string, option: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: picker }));
  fireEvent.click(screen.getByRole("option", { name: option, hidden: true }));
};

describe("breakDown", () => {
  it("keeps a given order along the axis, and stacks the largest at the bottom of every bar", () => {
    const b = breakDown(records, count, status, team);
    expect(b.rows.map((r) => r.label)).toEqual(["To do", "Doing", "Done"]);
    expect(b.segments.map((s) => s.label)).toEqual(["B", "A", "C"]);
    expect(b.rows.map((r) => r.cells)).toEqual([[1, 1, 0], [0, 0, 1], [2, 1, 0]]);
  });
  it("sorts by size where there is no order", () => {
    expect(breakDown(records, points, team, null).rows.map((r) => r.label)).toEqual(["C", "B", "A"]);
  });
  it("folds everything over six segments and twelve bars, without losing any", () => {
    const many = Array.from({ length: 400 }, (_, i) => ({ status: `S${i % 9}`, team: `T${(i * i) % 31}` }));
    const b = breakDown(many, count, team, status);
    expect(b.segments).toHaveLength(6);
    expect(b.segments[5].label).toBe("Other");
    expect(b.rows.length).toBeLessThanOrEqual(12);
    expect(b.rows[b.rows.length - 1].label).toMatch(/^\d+ more$/);
    expect(b.total).toBe(400);
    expect(b.rows.reduce((a, r) => a + r.total, 0)).toBe(400);
  });
  it("names what has no value, and counts unusable numbers instead of taking them for zero", () => {
    const b = breakDown([{ points: 3 }, { status: "Done", points: NaN }, { status: "Done", points: 2 }], points, status, null);
    expect(b.rows.map((r) => [r.label, r.total])).toEqual([["Done", 2], ["No status", 3]]);
    expect(b.unknown).toBe(1);
  });
});

describe("BreakdownChart", () => {
  it("shows totals that match the table exactly", () => {
    const { container } = render(<BreakdownChart {...props} defaultView={{ measure: "points" }} />);
    const table = within(screen.getByRole("table"));
    const rows = table.getAllByRole("row").map((r) => [...r.querySelectorAll("td")].map((d) => Number(d.textContent)));
    const [body, foot] = [rows.slice(1, -1), rows[rows.length - 1]];
    for (const r of rows.slice(1)) expect(r.slice(0, -1).reduce((a, b) => a + b, 0)).toBeCloseTo(r[r.length - 1]);
    foot.forEach((n, i) => expect(body.reduce((a, r) => a + r[i], 0)).toBeCloseTo(n));
    expect(foot[foot.length - 1]).toBe(51.6);
    expect(container.querySelector(".ds-bdc__sum")!.textContent).toMatch(/^51.6 points/);
    expect(screen.getByText("Points unknown for 1 record. It is not in these numbers.")).toBeTruthy();
  });

  it("moves the same bars when a picker changes instead of drawing new ones", () => {
    const { container } = render(<BreakdownChart {...props} />);
    const before = bars(container);
    const heights = before.map((g) => g.querySelector("rect")!.getAttribute("height"));
    choose("Measure", "Points");
    expect(bars(container)).toEqual(before);
    expect(before.map((g) => g.querySelector("rect")!.getAttribute("height"))).not.toEqual(heights);
    choose("Stacked by", "Nothing");
    expect(bars(container)).toEqual(before);
    choose("Bars", "Team");
    expect(bars(container)).toEqual(before);
    expect(screen.getByRole("rowheader", { name: "C" })).toBeTruthy();
  });

  it("swaps the two when the axis is set to what it is stacked by", () => {
    const seen = vi.fn();
    render(<BreakdownChart {...props} onViewChange={seen} />);
    choose("Bars", "Team");
    expect(seen).toHaveBeenCalledWith({ measure: "count", slice: "team", segment: "status" });
  });

  it("shares the highlight between bar and row, both ways", () => {
    const { container } = render(<BreakdownChart {...props} />);
    const row = screen.getByRole("rowheader", { name: "Doing" }).closest("tr")!;
    fireEvent.pointerEnter(row);
    expect(container.querySelector(".ds-tip")!.textContent).toMatch(/^Doing/);
    const s = screen.getByRole("slider", { name: "Tasks by Status" });
    fireEvent.keyDown(s, { key: "End" });
    expect(row.hasAttribute("data-at")).toBe(false);
    expect(screen.getByRole("rowheader", { name: "Done" }).closest("tr")!.hasAttribute("data-at")).toBe(true);
    expect(s.getAttribute("aria-valuetext")).toBe("Done: A 1, B 2, Total 3");
  });

  it("keeps a segment's color when the order changes", () => {
    const { container } = render(<BreakdownChart {...props} />);
    const color = () => Object.fromEntries([...container.querySelectorAll("thead th:not(:first-child):not(:last-child)")].map((t) => [t.textContent, t.querySelector("i")!.style.background]));
    const before = color();
    choose("Measure", "Points");
    expect(Object.keys(color())).toEqual(["C", "B", "A"]);
    expect(color()).toEqual(before);
  });

  it("reports a picked bar, from the chart and from the table", () => {
    const pick = vi.fn();
    render(<BreakdownChart {...props} onPick={pick} />);
    fireEvent.click(screen.getByRole("button", { name: "Doing" }));
    const s = screen.getByRole("slider");
    fireEvent.keyDown(s, { key: "Home" });
    fireEvent.keyDown(s, { key: "Enter" });
    expect(pick.mock.calls).toEqual([["Doing"], ["To do"]]);
  });

  it("survives nothing, a view that names nothing, and offers another try", () => {
    const retry = vi.fn();
    const { rerender } = render(<BreakdownChart {...props} records={[]} />);
    expect(screen.getByText("Nothing to break down yet.")).toBeTruthy();
    rerender(<BreakdownChart {...props} dimensions={[]} measures={[]} />);
    expect(screen.queryByRole("table")).toBeNull();
    rerender(<BreakdownChart {...props} records={[]} error="Couldn't load." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
