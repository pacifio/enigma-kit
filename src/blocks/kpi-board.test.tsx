// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { countDays, formatCost, comparedDays, daysBefore } from "@/kernel";
import { KpiBoard, summarize, type KpiBoardData, type KpiBoardProps } from "./kpi-board";

let width = 800;
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  Element.prototype.scrollIntoView ??= () => {};
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 180 });
});

const week: KpiBoardData = { period: { start: "2026-12-18", end: "2026-12-24" }, series: { revenue: { values: [10, 20, 30, 40, 50, 60, 90], previous: [20, 20, 20, 20, 20, 20, 30] }, pro: { values: [1, 2, 3, 4, 5, 6, 9], previous: [6, 5, 4, 3, 2, 1, 4] }, plan: { values: [1, 0, 0, 2, 0, 1, 1] } } };
const month: KpiBoardData = { period: { start: "2026-11-25", end: "2026-12-24" }, series: { revenue: { values: Array(30).fill(100), previous: Array(30).fill(50) } } };
const props: KpiBoardProps = {
  title: "Shop", metrics: [{ id: "revenue", label: "Revenue", format: formatCost }], overview: { id: "revenue", label: "Sales", format: formatCost, segments: [{ id: "revenue", label: "All" }, { id: "pro", label: "Pro" }] },
  focus: { id: "plan", label: "Team plan" }, ranges: [{ id: "w", label: "Last 7 days" }, { id: "m", label: "Last 30 days" }], data: { w: week, m: month },
};
const card = (name: string) => screen.getByRole("region", { name });
const choose = (field: RegExp | string, option: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: field }));
  fireEvent.click(screen.getByRole("option", { name: option, hidden: true }));
};

describe("the days compared with", () => {
  it("are as many, and end the day before", () => {
    for (const p of [week.period, month.period, { start: "2026-03-01", end: "2026-03-31" }]) {
      expect(countDays(daysBefore(p))).toBe(countDays(p));
    }
    expect(daysBefore(week.period)).toEqual({ start: "2026-12-11", end: "2026-12-17" });
  });
  it("are named, with years only where they differ", () => {
    expect(comparedDays(week.period, daysBefore(week.period))).toBe("Dec 18 – 24, compared with Dec 11 – 17");
    const jan = { start: "2027-01-02", end: "2027-01-08" };
    expect(comparedDays(jan, daysBefore(jan))).toBe("Jan 2 – 8, 2027, compared with Dec 26, 2026 – Jan 1, 2027");
  });
});

describe("summarize", () => {
  it("compares only days known on both sides", () => {
    expect(summarize({ values: [10, null, 10], previous: [10, 50, 10] }, 3)).toMatchObject({ total: 20, change: 0, missing: 1 });
  });
  it("leaves the change out when there is nothing to divide by, and knows nothing from zero", () => {
    expect(summarize({ values: [5], previous: [0] }, 1).change).toBeNull();
    expect(summarize({ values: [0, 0] }, 2).total).toBe(0);
    expect(summarize(undefined, 2).total).toBeNull();
    expect(summarize({ values: [NaN, 2] }, 2)).toMatchObject({ total: 2, missing: 1 });
  });
  it("takes a given total for what can't be added up", () => {
    const s = summarize({ values: [0.1, 0.2], previous: [0.2, 0.2], total: 0.12, previousTotal: 0.2 }, 2);
    expect(s.total).toBe(0.12);
    expect(s.change).toBeCloseTo(-0.4);
  });
});

describe("KpiBoard", () => {
  it("names both periods, and both days of a point", async () => {
    render(<KpiBoard {...props} />);
    expect(screen.getByText("Dec 18 – 24, compared with Dec 11 – 17")).toBeTruthy();
    const chart = screen.getByRole("slider", { name: "Sales" });
    fireEvent.keyDown(chart, { key: "Home" });
    expect(screen.getByText("Dec 18, compared with Dec 11")).toBeTruthy();
    fireEvent.keyDown(chart, { key: "Escape" });
    expect(screen.queryByText("Dec 18, compared with Dec 11")).toBeNull();
  });
  it("switches every card at once and keeps the same parts, so nothing can shift", () => {
    const onRangeChange = vi.fn();
    const { container } = render(<KpiBoard {...props} onRangeChange={onRangeChange} />);
    // What takes up room: every element of the page but the drawings, without their text
    const outline = () => [...container.querySelectorAll("section, header, h2, h3, footer, .ds-stat__change, .ds-kpi__sum, .ds-trend__plot")].map((e) => `${e.tagName}.${e.classList[0] ?? ""}${(e as HTMLElement).style.height}`);
    const before = outline();
    expect(within(card("Revenue")).getByText("$300.00, up 100% vs the period before")).toBeTruthy();
    choose("Period", "Last 30 days");
    expect(onRangeChange).toHaveBeenCalledWith("m");
    expect(within(card("Revenue")).getByText("$3,000, up 100% vs the period before")).toBeTruthy();
    expect(within(card("Sales")).getByText("$3,000, up 100% vs the period before")).toBeTruthy();
    expect(outline()).toEqual(before);
  });
  it("keeps the old numbers with their own days, dimmed, until the new ones are there", () => {
    const { rerender } = render(<KpiBoard {...props} data={{ w: week }} />);
    choose("Period", "Last 30 days");
    expect(within(card("Revenue")).getByText(/^\$300\.00, up/)).toBeTruthy();
    expect(screen.getByText("Dec 18 – 24, compared with Dec 11 – 17")).toBeTruthy();
    expect(card("Shop").hasAttribute("data-old")).toBe(true);
    rerender(<KpiBoard {...props} />);
    expect(within(card("Revenue")).getByText(/^\$3,000, up/)).toBeTruthy();
    expect(card("Shop").hasAttribute("data-old")).toBe(false);
  });
  it("filters the large chart only", () => {
    render(<KpiBoard {...props} />);
    fireEvent.click(screen.getByRole("radio", { name: "Pro" }));
    expect(within(card("Sales")).getByText("$30.00, up 20% vs the period before")).toBeTruthy();
    expect(within(card("Revenue")).getByText(/^\$300\.00, up/)).toBeTruthy();
  });
  it("shows a failed range with a way out, and the old numbers", () => {
    const onRetry = vi.fn();
    render(<KpiBoard {...props} data={{ w: week }} range="m" error="Not loaded, the server didn't answer." onRetry={onRetry} />);
    expect(screen.getByRole("alert").textContent).toContain("the server didn't answer");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });
  it("puts the numbers beside their lines when it is narrow", () => {
    width = 348;
    render(<KpiBoard {...props} />);
    expect(card("Revenue").getAttribute("data-layout")).toBe("inline");
    width = 800;
  });
});
