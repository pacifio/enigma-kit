// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { focusOn, readChart, readKpis, RevenueChat, type QueryResult, type RevenueTurn } from "./revenue-chat";

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 700 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 400 });
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.scrollTo ??= (() => {}) as never;
});

const query: QueryResult = {
  source: "Orders",
  columns: [{ key: "week", label: "Week", type: "day" }, { key: "revenue", label: "Revenue", type: "number", unit: "money" }, { key: "before", label: "Last year", type: "number", unit: "money" }, { key: "rate", label: "Refund rate", type: "number", unit: "percent" }, { key: "region", label: "Region", type: "text" }],
  rows: [
    { week: "2026-01-05", revenue: 1000, before: 500, rate: 0.02, region: "Europe" },
    { week: "2026-01-12", revenue: 2000, before: 1500, rate: 0.03, region: "Asia" },
    { week: "2026-01-19", revenue: 3000, before: null, rate: 0.04, region: "Europe" },
  ],
};
const trend = { kind: "trend", title: "Revenue per week", x: "week", value: "revenue", previous: "before" };
const answer = (more: Partial<Extract<RevenueTurn, { role: "assistant" }>> = {}): RevenueTurn => ({ id: "a", role: "assistant", status: "done", text: "It grew.", query, chart: trend, ...more });
const question: RevenueTurn = { id: "q", role: "user", text: "How did it go?" };

describe("readChart", () => {
  it("takes a chart that fits", () => {
    expect(readChart(trend, query)).toHaveProperty("chart.kind", "trend");
    expect(readChart({ kind: "split", by: "region", value: "revenue" }, query)).toHaveProperty("chart.title", "Revenue by region");
  });
  it("says why one doesn't", () => {
    const why = (spec: unknown, q: QueryResult | undefined = query) => (readChart(spec, q) as { problem?: string }).problem;
    expect(why({ ...trend, value: "margin" })).toContain("margin");
    expect(why({ ...trend, value: "region" })).toContain("no numbers");
    expect(why({ ...trend, x: undefined })).toContain("x");
    expect(why({ kind: "pie" })).toContain("isn't known");
    expect(why({ kind: "split", by: "region", value: "rate" })).toContain("Shares");
    for (const wrong of ["trend", 7, [], () => 1]) expect(why(wrong)).toBeTruthy();
    expect(why(trend, { ...query, rows: query.rows.slice(0, 1) })).toContain("One row");
    expect(why({ kind: "split", by: "region", value: "revenue" }, { ...query, rows: [{ region: "Europe", revenue: -5 }, { region: "Asia", revenue: 5 }] })).toContain("below zero");
    expect(why(trend, { ...query, rows: [] })).toContain("no rows");
  });
});

describe("numbers", () => {
  it("come from the rows, and compare only what both years know", () => {
    const [a, b, c] = readKpis([{ label: "Revenue", value: "revenue", against: "before", amount: 99 }, { label: "Latest", value: "revenue", how: "last" }, { label: "Refunds", value: "rate" }, { label: "Lost", value: "nope" }, null], query);
    expect(a).toMatchObject({ value: 6000, change: 0.5 });
    expect(b.value).toBe(3000);
    expect(c.value).toBe(0.04);
    expect(readKpis([{ label: "Lost", value: "nope" }, null], query)).toEqual([]);
    expect(readKpis("x", query)).toEqual([]);
  });
  it("of a stretch are added up from its rows, in either direction", () => {
    const { chart } = readChart(trend, query) as { chart: Parameters<typeof focusOn>[1] };
    expect(focusOn("a", chart, query, 1, 0)).toMatchObject({ from: "2026-01-05", to: "2026-01-12", label: "Jan 5 – Jan 12", detail: "$3,000, up 50%" });
    expect(focusOn("a", { ...chart, value: query.columns[3], previous: undefined } as typeof chart, query, 0, 2)?.detail).toBe("2% to 4%");
  });
});

describe("RevenueChat", () => {
  it("never breaks on a chart that doesn't fit: the reason and the rows are there instead", () => {
    const bad = [{ kind: "trend", value: "margin", x: "week" }, "nonsense", { kind: "split", by: {}, value: [] }, 5];
    render(<RevenueChat onAsk={() => {}} turns={[question, ...bad.map((chart, i) => answer({ id: `b${i}`, chart, kpis: { a: 1 } })), answer({ id: "none", chart: trend, query: undefined }), answer({ id: "good", text: "Still here." })]} />);
    expect(screen.getByText(/asks for “margin”/)).toBeTruthy();
    expect(screen.getAllByText("Rows").length).toBe(4);
    expect(screen.getByText("Still here.")).toBeTruthy();
    expect(screen.getByRole("slider", { name: /Revenue per week/ })).toBeTruthy();
  });
  it("shows the rows behind a line, and behind bars", () => {
    render(<RevenueChat onAsk={() => {}} turns={[answer(), answer({ id: "s", chart: { kind: "split", by: "region", value: "revenue" } })]} />);
    const buttons = screen.getAllByRole("button", { name: "Show 3 rows" });
    expect(buttons).toHaveLength(2);
    for (const b of buttons) {
      fireEvent.click(b);
      expect(b.getAttribute("aria-expanded")).toBe("true");
    }
    expect(screen.getAllByText("Rows behind the chart")).toHaveLength(2);
    expect(screen.getAllByText("Jan 19").length).toBeGreaterThanOrEqual(2);
  });
  it("marks a stretch with the keyboard and sends it with the question", async () => {
    const onAsk = vi.fn();
    render(<RevenueChat onAsk={onAsk} turns={[question, answer()]} />);
    const chart = screen.getByRole("slider");
    const press = (key: string) => fireEvent.keyDown(chart, { key });
    ["Home", "Enter", "ArrowRight", "Escape", "Home", "Enter", "ArrowRight", "Enter"].forEach(press);
    const field = screen.getByRole("textbox", { name: "Your question" });
    expect(document.activeElement).toBe(field);
    expect(screen.getByText("Jan 5 – Jan 12")).toBeTruthy();
    fireEvent.change(field, { target: { value: "Why?" } });
    await act(async () => { fireEvent.keyDown(field, { key: "Enter" }); });
    expect(onAsk).toHaveBeenCalledWith("Why?", expect.objectContaining({ turn: "a", from: "2026-01-05", to: "2026-01-12" }));
    // The chip belonged to that question
    expect(screen.queryByText("Jan 5 – Jan 12")).toBeNull();
  });
  it("asks about a bar", () => {
    render(<RevenueChat onAsk={() => {}} turns={[answer({ chart: { kind: "split", by: "region", value: "revenue" } })]} />);
    fireEvent.click(screen.getByRole("button", { name: /^Europe/ }));
    expect(document.querySelector(".ds-composer")!.textContent).toContain("Europe$4,000");
  });
  it("marks a stretch by dragging, and Escape in the middle leaves what was marked before", () => {
    render(<RevenueChat onAsk={() => {}} turns={[question, answer()]} />);
    const chart = screen.getByRole("slider");
    // jsdom has no pointer events with a place
    const pointer = (el: Element | Window, type: string, clientX: number) => act(() => void el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 9 }), { pointerId: 1, isPrimary: true })));
    pointer(chart, "pointerdown", 60);
    pointer(window, "pointermove", 2000);
    expect(document.querySelector(".ds-revenue__band")).toBeTruthy();
    pointer(window, "pointerup", 2000);
    expect(screen.getByText("Jan 5 – Jan 19")).toBeTruthy();
    pointer(chart, "pointerdown", 2000);
    pointer(window, "pointermove", 1000);
    act(() => void chart.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    pointer(window, "pointerup", 60);
    expect(screen.getByText("Jan 5 – Jan 19")).toBeTruthy();
  });
  it("keeps the question when it couldn't be sent", async () => {
    render(<RevenueChat onAsk={() => Promise.reject(new Error("You're offline."))} turns={[question, answer()]} />);
    const field = screen.getByRole("textbox", { name: "Your question" }) as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Why?" } });
    await act(async () => { fireEvent.keyDown(field, { key: "Enter" }); });
    expect(field.value).toBe("Why?");
    expect(screen.getByText("You're offline.")).toBeTruthy();
  });
  it("stops, retries, and asks what is suggested", async () => {
    const [onAsk, onStop, onRetry] = [vi.fn(), vi.fn(), vi.fn()];
    const { rerender } = render(<RevenueChat turns={[]} suggestions={["How is it?"]} {...{ onAsk, onStop, onRetry }} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "How is it?" })); });
    expect(onAsk).toHaveBeenCalledWith("How is it?");
    rerender(<RevenueChat turns={[question, answer({ status: "running", text: "", doing: "Reading the orders" })]} {...{ onAsk, onStop, onRetry }} />);
    expect(screen.getByText("Reading the orders")).toBeTruthy();
    // No chart before the sentence is there
    expect(screen.queryByRole("slider")).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Stop" })); });
    expect(onStop).toHaveBeenCalled();
    rerender(<RevenueChat turns={[question, answer({ status: "failed", chart: undefined, error: "The connection dropped." })]} {...{ onAsk, onStop, onRetry }} />);
    await act(async () => { fireEvent.click(within(screen.getByText("The connection dropped.").parentElement!).getByRole("button", { name: "Try again" })); });
    expect(onRetry).toHaveBeenCalledWith("a");
  });
});
