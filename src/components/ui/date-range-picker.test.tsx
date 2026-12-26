// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { countDays, formatRange, parseDay } from "@/kernel";
import { DateRangePicker, pickDay, RANGE_PRESETS, resolveRange, type DateRangeValue } from "./date-range-picker";

const today = "2026-12-26";
const trigger = () => screen.getByRole("button", { name: /^Report/ });
const day = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name: new RegExp(`${name}(,|$)`) });
const field = (name: "Start" | "End") => screen.getByRole("textbox", { name }) as HTMLInputElement;
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (name: "Start" | "End", text: string) => {
  act(() => field(name).focus());
  fireEvent.change(field(name), { target: { value: text } });
};
const setup = (props: Partial<Parameters<typeof DateRangePicker>[0]> = {}) => {
  const onChange = vi.fn();
  render(<DateRangePicker label="Report" today={today} onChange={onChange} {...props} />);
  fireEvent.click(trigger());
  return onChange;
};

describe("days", () => {
  it("reads what people type, and refuses days that don't exist", () => {
    for (const text of ["2026-12-01", "Dec 1", "december 1st, 2026", "1 Dec 2026", "12/1/2026", "1.12.2026", "12/1/26"]) expect([text, parseDay(text, today)]).toEqual([text, "2026-12-01"]);
    // Without a year: the last one up to today
    expect(parseDay("Dec 30", today)).toBe("2025-12-30");
    expect(parseDay("26/12/2026", today)).toBe(today);
    expect(parseDay("yesterday", today)).toBe("2026-12-25");
    for (const text of ["", "Feb 30, 2026", "2026-13-01", "soon", "deceased 1", "12"]) expect([text, parseDay(text, today)]).toEqual([text, null]);
  });
  it("says what both ends share only once", () => {
    expect(formatRange({ start: "2026-12-01", end: "2026-12-12" })).toBe("Dec 1 – 12, 2026");
    expect(formatRange({ start: "2026-11-27", end: today })).toBe("Nov 27 – Dec 26, 2026");
    expect(formatRange({ start: "2026-12-28", end: "2027-01-08" })).toBe("Dec 28, 2026 – Jan 8, 2027");
    expect(formatRange({ start: today, end: today })).toBe("Dec 26, 2026");
  });
  it("compares with the same number of days right before, also across a clock change", () => {
    const { range, compare } = resolveRange({ start: "2026-03-20", end: "2026-04-05", compare: "previous" }, today)!;
    expect(compare).toEqual({ start: "2026-03-03", end: "2026-03-19" });
    expect(countDays(compare!)).toBe(countDays(range));
    expect(resolveRange({ start: "2024-02-29", end: "2024-02-29", compare: "year" }, today)!.compare).toEqual({ start: "2023-02-28", end: "2023-02-28" });
  });
  it("cuts a preset at the limits, and knows when nothing is left of it", () => {
    expect(resolveRange({ preset: "this-year" }, today, RANGE_PRESETS, { min: "2026-06-01" })!.range).toEqual({ start: "2026-06-01", end: today });
    expect(resolveRange({ preset: "last-month" }, today, RANGE_PRESETS, { min: "2026-12-01" })).toBeNull();
    expect(resolveRange({ preset: "gone" }, today)).toBeNull();
  });
  it("begins again from a day before the first one", () => {
    expect(pickDay({ first: "2026-12-10" }, "2026-12-04")).toEqual({ first: "2026-12-04" });
    expect(pickDay({ first: "2026-12-10" }, "2026-12-10")).toEqual({ start: "2026-12-10", end: "2026-12-10" });
    expect(pickDay({ preset: "today" }, "2026-12-10")).toEqual({ first: "2026-12-10" });
  });
});

describe("DateRangePicker", () => {
  it("picks with two clicks, previews in between, and tells the caller only on Apply", () => {
    const onChange = setup();
    fireEvent.click(day("December 1, 2026"));
    expect(screen.getByText("Starts Dec 1, 2026. Choose the last day.")).toBeTruthy();
    fireEvent.pointerEnter(day("December 9, 2026"));
    expect(day("December 5, 2026").closest("[role=gridcell]")!.getAttribute("aria-selected")).toBe("true");
    fireEvent.click(day("December 12, 2026"));
    expect(field("End").value).toBe("Dec 12, 2026");
    expect(onChange).not.toHaveBeenCalled();
    click("Apply");
    expect(onChange).toHaveBeenCalledExactlyOnceWith(
      { start: "2026-12-01", end: "2026-12-12", compare: "previous" },
      { range: { start: "2026-12-01", end: "2026-12-12" }, compare: { start: "2026-11-19", end: "2026-11-30" } },
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger().textContent).toContain("Dec 1 – 12, 2026");
  });

  it("does the same by typing", () => {
    const onChange = setup();
    type("Start", "Oct 3");
    fireEvent.keyDown(field("Start"), { key: "Enter" });
    expect(document.activeElement).toBe(field("End"));
    type("End", "2026-10-20");
    fireEvent.keyDown(field("End"), { key: "Enter" });
    expect(onChange.mock.calls[0][0]).toEqual({ start: "2026-10-03", end: "2026-10-20", compare: "previous" });
  });

  it("complains when a field is left, not while typing, and stops as soon as it is right", () => {
    const onChange = setup();
    type("End", "Dec 40");
    expect(screen.queryByRole("alert")).toBeNull();
    act(() => field("Start").focus());
    expect(screen.getByRole("alert").textContent).toContain("Write the end like Dec 26, 2026");
    expect(field("End").getAttribute("aria-invalid")).toBe("true");
    click("Apply");
    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field("End"));
    fireEvent.change(field("End"), { target: { value: "Dec 20" } });
    expect(screen.queryByRole("alert")).toBeNull();
    type("End", "Nov 1");
    act(() => field("Start").focus());
    expect(screen.getByRole("alert").textContent).toBe("The end is before the start, Nov 27, 2026.");
    type("End", "2027-01-02");
    act(() => field("Start").focus());
    expect(screen.getByRole("alert").textContent).toBe("Dec 26, 2026 is the last day you can choose.");
  });

  it("goes to the missing last day instead of applying half a range", () => {
    const onChange = setup();
    fireEvent.click(day("December 1, 2026"));
    click("Apply");
    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field("End"));
  });

  it("keeps “Last 30 days” relative: the saved value has no days in it and means other ones tomorrow", () => {
    const onChange = setup({ defaultValue: null });
    click("Last 30 days");
    click("Apply");
    const saved = JSON.parse(JSON.stringify(onChange.mock.calls[0][0])) as DateRangeValue;
    expect(saved).toEqual({ preset: "last-30" });
    const { rerender } = render(<DateRangePicker aria-label="Saved" value={saved} today="2027-01-31" />);
    expect(screen.getByRole("button", { name: /^Saved/ }).textContent).toBe("Last 30 daysJan 2 – 31, 2027");
    rerender(<DateRangePicker aria-label="Saved" value={saved} today="2027-02-01" />);
    expect(screen.getByRole("button", { name: /^Saved/ }).textContent).toBe("Last 30 daysJan 3 – Feb 1, 2027");
  });

  it("walks the days with the keyboard, as one tab stop, and turns the months on the way", () => {
    setup();
    const at = () => document.activeElement?.getAttribute("data-day");
    const key = (k: string, more = {}) => fireEvent.keyDown(document.activeElement!, { key: k, ...more });
    expect(at()).toBe(today);
    key("ArrowRight");
    // Today is the last one that can be chosen
    expect(at()).toBe(today);
    key("ArrowUp");
    key("Home");
    expect(at()).toBe("2026-12-14");
    key("End");
    expect(at()).toBe("2026-12-20");
    key("PageUp", { shiftKey: true });
    expect(at()).toBe("2025-12-20");
    expect(screen.getByRole("grid", { name: "December 2025" })).toBeTruthy();
    expect(within(screen.getByRole("dialog")).getAllByRole("button").filter((b) => b.dataset.day && b.tabIndex === 0)).toHaveLength(1);
  });

  it("forgets the draft on Cancel and gives the focus back", async () => {
    vi.useFakeTimers();
    const onChange = setup();
    click("Today");
    click("Cancel");
    await act(async () => void vi.runAllTimers());
    expect(document.activeElement).toBe(trigger());
    fireEvent.click(trigger());
    expect(screen.getByRole("button", { name: "Last 30 days" }).getAttribute("aria-pressed")).toBe("true");
    expect(onChange).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("says nothing when the same thing is applied again, and saves the comparison with the range", () => {
    const onChange = setup();
    click("Apply");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole("radio", { name: "Year before" }));
    click("Apply");
    expect(onChange.mock.calls[0]).toEqual([{ preset: "last-30", compare: "year" }, { range: { start: "2026-11-27", end: today }, compare: { start: "2025-11-27", end: "2025-12-26" } }]);
  });

  it("can't choose a day outside the limits", () => {
    setup({ min: "2026-12-05" });
    fireEvent.click(day("December 4, 2026"));
    expect(field("Start").value).toBe("Dec 5, 2026");
    expect(day("December 4, 2026").getAttribute("aria-disabled")).toBe("true");
    // Nothing before it to turn to
    expect(screen.getByRole("button", { name: "Previous month" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("works controlled, open as well", () => {
    const onOpenChange = vi.fn();
    render(<DateRangePicker label="Report" today={today} value={null} open={false} onOpenChange={onOpenChange} />);
    fireEvent.click(trigger());
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger().textContent).toBe("Choose dates");
  });
});
