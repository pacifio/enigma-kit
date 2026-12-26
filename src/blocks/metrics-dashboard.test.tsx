// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { addDays, countDays, csvCell } from "@/kernel";
import { exportOf, METRICS, MetricsDashboard, salesFor, type SalesExport, type SalesRow } from "./metrics-dashboard";

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 700 });
  Element.prototype.scrollIntoView ??= () => {};
});

const LAST = "2026-12-24";
// 60 days, two channels, two products. The web sells 100 a day in one order, the shop 30 in three
const rows: SalesRow[] = Array.from({ length: 60 }, (_, i) => addDays(LAST, -i)).flatMap((day, i) => [
  { day, channel: "Web", product: "Desk", revenue: 100, orders: 1, refunded: i === 0 ? 50 : 0 },
  { day, channel: "Shop", product: i % 2 ? "Lamp" : "Desk", revenue: 30, orders: 3, refunded: 0 },
]);
const seven = { days: 7 };

describe("salesFor", () => {
  it("adds up any range and as many days before it", () => {
    for (const range of [{ days: 7 }, { days: 30 }, { days: 28, step: 7 }]) {
      const v = salesFor(rows, range)!;
      expect(countDays(v.period)).toBe(range.days);
      expect(countDays(v.before!)).toBe(range.days);
      expect(v.total.revenue).toBe(130 * range.days);
      // A total is the sum of everything shown below it
      for (const list of [v.points.map((p) => p.now!.revenue), v.products.map((p) => p.revenue), v.channels.map((c) => c.revenue)]) expect(list.reduce((a, b) => a + b)).toBe(v.total.revenue);
      expect(v.points.map((p) => p.before!.orders).reduce((a, b) => a + b)).toBe(v.totalBefore!.orders);
    }
  });
  it("works rates out from sums, not from daily rates", () => {
    const v = salesFor([{ day: "2026-12-23", channel: "Web", product: "Desk", revenue: 1000, orders: 10, refunded: 0 }, { day: LAST, channel: "Web", product: "Desk", revenue: 10, orders: 1, refunded: 10 }], seven)!;
    expect(METRICS.average.of(v.total)).toBeCloseTo(1010 / 11);
    expect(METRICS.refunds.of(v.total)).toBeCloseTo(10 / 1010);
    expect(METRICS.average.of({ revenue: 0, orders: 0, refunded: 0 })).toBeNull();
  });
  it("doesn't compare with a period it knows only half of", () => {
    const v = salesFor(rows.filter((r) => r.day > addDays(LAST, -10)), seven)!;
    expect(v.before).toBeNull();
    expect(v.totalBefore).toBeNull();
    expect(salesFor(rows.slice(0, 2), seven)!.points.map((p) => p.now === null)).toEqual([true, true, true, true, true, true, false]);
    expect(salesFor([], seven)).toBeNull();
  });
  it("counts a day without a sale as zero, also at the end of a filtered channel", () => {
    const late = rows.filter((r) => r.channel !== "Shop" || r.day < "2026-12-22");
    const v = salesFor(late, seven, "Shop")!;
    expect(v.period.end).toBe(LAST);
    expect(v.points.slice(-3).map((p) => p.now!.revenue)).toEqual([0, 0, 0]);
  });
});

describe("exportOf", () => {
  const how = { range: { id: "7d", label: "7 days", days: 7 }, metric: "orders" as const, compare: true };
  it("writes the filtered points, and the days before only if they are shown", () => {
    const file = exportOf(salesFor(rows, seven, "Shop")!, { ...how, channel: "Shop" });
    const lines = file.csv.split("\n");
    expect(lines[0]).toBe('From,To,"Orders, Shop","Orders, Shop, period before"');
    expect(lines[1]).toBe("2026-12-18,2026-12-18,3,3");
    expect(lines).toHaveLength(8);
    expect(file.fileName).toBe("orders-shop-2026-12-18-to-2026-12-24.csv");
    expect(exportOf(salesFor(rows, seven)!, { ...how, channel: null, compare: false }).csv.split("\n")[1]).toBe("2026-12-18,2026-12-18,4");
  });
  it("never writes a name a spreadsheet would run", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('5" stand, black')).toBe('"5"" stand, black"');
    expect(csvCell(-2.5)).toBe("-2.5");
  });
});

describe("MetricsDashboard", () => {
  const chart = () => screen.getByRole("slider");
  const pick = (field: string, option: string) => {
    fireEvent.click(screen.getByRole("combobox", { name: field }));
    fireEvent.click(screen.getByRole("option", { name: option, hidden: true }));
  };
  it("has one chosen card, and the chart is called like it", () => {
    render(<MetricsDashboard rows={rows} />);
    const cards = screen.getAllByRole("radio").filter((r) => r.closest(".ds-stat"));
    expect(cards).toHaveLength(4);
    for (const [i, name] of ["Revenue", "Orders", "Average order", "Refund rate"].entries()) {
      fireEvent.click(cards[i]);
      expect(cards.filter((c) => c.getAttribute("aria-checked") === "true")).toEqual([cards[i]]);
      expect(screen.getByRole("heading", { name: `${name} per day` })).toBeTruthy();
      expect(chart().getAttribute("aria-label")).toBe(`${name} per day`);
    }
  });
  it("chooses with the arrows, and is one tab stop", () => {
    render(<MetricsDashboard rows={rows} />);
    const cards = screen.getAllByRole("radio").filter((r) => r.closest(".ds-stat"));
    act(() => cards[0].focus());
    fireEvent.keyDown(cards[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(cards[1]);
    expect(screen.getByRole("heading", { name: "Orders per day" })).toBeTruthy();
    expect(cards.map((c) => c.tabIndex)).toEqual([-1, 0, -1, -1]);
  });
  it("exports what is on the screen: channel, range, metric, compare", async () => {
    const onExport = vi.fn<(v: SalesExport) => void>();
    render(<MetricsDashboard rows={rows} onExport={onExport} />);
    pick("Channel", "Shop");
    fireEvent.click(screen.getByRole("radio", { name: "7 days" }));
    fireEvent.click(screen.getByRole("switch", { name: "Compare" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Export" })); });
    const file = onExport.mock.calls[0][0];
    expect(file).toMatchObject({ channel: "Shop", metric: "revenue", compare: false, total: { revenue: 210 } });
    expect(file.channels).toEqual([{ name: "Shop", revenue: 210 }]);
    expect(file.csv.split("\n")).toHaveLength(8);
    // The same number as on the card
    expect(within(screen.getByRole("region", { name: "Revenue" })).getByText(/^\$210\.00, /)).toBeTruthy();
  });
  it("says why an export failed", async () => {
    render(<MetricsDashboard rows={rows} onExport={() => Promise.reject(new Error("The disk is full."))} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Export" })); });
    expect(screen.getByRole("alert").textContent).toBe("The disk is full.");
  });
  it("offers no comparison and no export without the days for it", () => {
    const { rerender } = render(<MetricsDashboard rows={rows.slice(0, 6)} onExport={() => {}} />);
    expect(screen.queryByRole("switch")).toBeNull();
    rerender(<MetricsDashboard rows={[]} onExport={() => {}} />);
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
    expect(screen.getByText("No sales yet")).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    rerender(<MetricsDashboard rows={[]} error="The sales couldn't be loaded." />);
    expect(screen.queryByText("No sales yet")).toBeNull();
  });
});
