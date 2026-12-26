// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { StatCard } from "./stat-card";
import { TrendChart } from "./trend-chart";

beforeAll(() => {
  // No layout in jsdom, and numbers should be where they are going at once
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 200 });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});

const spark = <TrendChart label="Per day" variant="sparkline" labels={["Mon", "Tue"]} series={[{ label: "Runs", values: [3, 4] }]} />;
const badge = (c: HTMLElement) => c.querySelector<HTMLElement>(".ui-bdgc");
const arrow = (c: HTMLElement) => badge(c)!.querySelector("path")?.getAttribute("d");

describe("StatCard", () => {
  it("keeps every row while loading, so its height stays", () => {
    const rows = (c: HTMLElement) => [".ds-stat__value", ".ds-stat__change", ".ds-stat__chart", ".ds-trend__plot"].map((s) => c.querySelectorAll(s).length);
    const { container, rerender } = render(<StatCard label="Runs" value={null} loading changeLabel="vs last week" chart={spark} />);
    const loading = rows(container);
    expect(loading).toEqual([1, 1, 1, 1]);
    expect(container.querySelector(".ds-stat")!.getAttribute("aria-busy")).toBe("true");
    expect(container.querySelector(".ds-stat__chart")!.hasAttribute("inert")).toBe(true);
    rerender(<StatCard label="Runs" value={12} change={0.1} changeLabel="vs last week" chart={spark} />);
    expect(rows(container)).toEqual(loading);
    expect(container.querySelector("[aria-busy], [inert], .ui-sklc")).toBeNull();
  });

  it("shows up and down with different arrows, whatever the color says", () => {
    const { container, rerender } = render(<StatCard label="Errors" value={4} change={0.124} />);
    const up = arrow(container);
    expect(badge(container)!.dataset.tone).toBe("success");
    rerender(<StatCard label="Errors" value={4} change={0.124} lowerIsBetter />);
    expect(arrow(container)).toBe(up);
    expect(badge(container)!.dataset.tone).toBe("danger");
    rerender(<StatCard label="Errors" value={4} change={-0.124} lowerIsBetter />);
    expect(arrow(container)).toBeTruthy();
    expect(arrow(container)).not.toBe(up);
    expect(badge(container)!.dataset.tone).toBe("success");
    rerender(<StatCard label="Errors" value={4} change={0} />);
    expect(arrow(container)).toBeUndefined();
    expect(badge(container)!.dataset.tone).toBe("neutral");
  });

  it("says number, change and comparison in one name", () => {
    render(<StatCard label="Cost" value={2741} format={(n) => `$${n}`} change={0.165} changeLabel="vs last week" onClick={() => {}} />);
    expect(screen.getByRole("button", { name: "Cost $2741, up 16.5% vs last week" })).toBeTruthy();
  });

  it("is one link, and its small control and its chart stay usable", () => {
    const open = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    const menu = vi.fn();
    render(<StatCard label="Cost" value={3} href="#cost" onClick={open} action={<button type="button" onClick={menu}>More</button>} chart={spark} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link").getAttribute("href")).toBe("#cost");
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect([menu.mock.calls.length, open.mock.calls.length]).toEqual([1, 0]);
    const chart = screen.getByRole("slider", { name: "Per day" });
    fireEvent.keyDown(chart, { key: "Home" });
    expect(chart.getAttribute("aria-valuetext")).toBe("Mon: 3");
    // The chart lies on top of the link and hands the click on, once
    fireEvent.click(chart);
    expect(open).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("link"));
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("can be one of a set", () => {
    const { rerender } = render(<StatCard label="Runs" value={1} onClick={() => {}} selected />);
    expect(screen.getByRole("button").getAttribute("aria-pressed")).toBe("true");
    rerender(<StatCard label="Runs" value={1} onClick={() => {}} selected hitProps={{ role: "radio", "aria-checked": true, tabIndex: 0 }} />);
    expect(screen.getByRole("radio", { name: "Runs 1" }).hasAttribute("aria-pressed")).toBe(false);
  });

  it("tells unknown from zero, and failed from empty", () => {
    const { container, rerender } = render(<StatCard label="Runs" value={null} change={null} />);
    expect(container.querySelector(".ds-stat__value")!.textContent).toBe("–");
    expect(container.querySelector(".ds-stat__change")!.textContent).toBe("No data for this period");
    rerender(<StatCard label="Runs" value={0} change={Infinity} />);
    expect(container.querySelector(".ds-stat__value")!.textContent).toBe("0");
    expect(container.querySelector(".ds-stat__change")!.textContent).toBe("Nothing to compare with");
    rerender(<StatCard label="Runs" value={12} change={0.2} error="Not updated since 9:40" />);
    expect(container.querySelector(".ds-stat__value")!.textContent).toBe("12");
    expect(container.querySelector(".ds-stat__change")!.textContent).toBe("Not updated since 9:40");
    expect(badge(container)).toBeNull();
  });
});
