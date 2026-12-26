// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { formatIn } from "@/kernel";
import { runsOut, UsageMeter, usageReason } from "./usage-meter";

beforeAll(() => {
  // No layout in jsdom, and numbers go to their value at once
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 300 });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});

const day = (d: number, h = 0) => new Date(2026, 0, d, h).getTime();
const cycle = { startedAt: day(1), resetAt: day(31), now: day(16) };
const reason = (used: number, more: Partial<Parameters<typeof usageReason>[0]> = {}) => usageReason({ used, total: 100, unit: "credits", format: String, now: day(16), ...more });

describe("usageReason", () => {
  it("finds none while the plan lasts", () => {
    expect(reason(79)).toBeNull();
    expect(reason(50, cycle)).toBeNull();
    expect(reason(1e9, { total: null, ...cycle })).toBeNull();
    expect(reason(0, { total: 0 })).toBeNull();
    expect(reason(10, { limits: [{ label: "Seats", used: 9, total: 10 }, { label: "Projects", used: 99, total: null }] })).toBeNull();
  });
  it("speaks up at 80 percent and gets urgent at 95", () => {
    expect(reason(80)).toEqual({ kind: "near", urgent: false, text: "20 credits left." });
    expect(reason(95)).toMatchObject({ kind: "near", urgent: true });
  });
  it("tells full from over", () => {
    expect(reason(100)).toMatchObject({ kind: "over", text: "All 100 credits are used." });
    expect(reason(112)).toMatchObject({ kind: "over", text: "12 credits over the plan." });
  });
  it("says on which day it runs out", () => {
    // 75 in 15 days are 5 a day: the last 25 are gone after 5 more, which is Wednesday the 21st
    expect(reason(75, cycle)).toEqual({ kind: "pace", urgent: false, text: "At this pace the plan runs out on Wednesday, 10 days too early." });
    expect(reason(90, cycle)!.text).toBe("10 credits left. At this pace the plan runs out tomorrow, 14 days too early.");
    expect(reason(52, cycle)!.text).toContain("around Jan 29, 2 days too early");
  });
  it("names a limit that is full", () => {
    expect(reason(10, { limits: [{ label: "Seats", used: 10, total: 10 }] })).toMatchObject({ kind: "limit", text: "Seats: all 10 are taken." });
  });
});

describe("runsOut and formatIn", () => {
  it("doesn't guess on the first day, or after the end", () => {
    expect(runsOut({ used: 40, total: 100, ...cycle, now: day(1, 9) })).toBeNull();
    expect(runsOut({ used: 40, total: 100, ...cycle, now: day(31) })).toBeNull();
    expect(runsOut({ used: 0, total: 100, ...cycle })).toBeNull();
  });
  it("counts days, then hours", () => {
    expect([formatIn(day(25), day(16)), formatIn(day(17), day(16)), formatIn(day(16, 5), day(16)), formatIn(day(16) + 60_000, day(16))]).toEqual(["in 9 days", "in 1 day", "in 5 hours", "in less than an hour"]);
  });
});

const bar = () => screen.getByRole("meter", { name: "credits" });

describe("UsageMeter", () => {
  it("shows the button only with a reason next to it, and hands the reason over", () => {
    const up = vi.fn();
    const props = { total: 100, onUpgrade: up, format: String };
    const { rerender } = render(<UsageMeter {...props} used={[{ label: "Chat", value: 60 }]} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<UsageMeter {...props} used={[{ label: "Chat", value: 85 }]} />);
    expect(screen.getByText("15 credits left.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Upgrade" }));
    expect(up).toHaveBeenCalledWith({ kind: "near", urgent: false, text: "15 credits left." });
    rerender(<UsageMeter {...props} used={[{ label: "Chat", value: 96 }]} />);
    expect(screen.getByRole("button", { name: "Add credits" })).toBeTruthy();
    // A month that is over can't run out any more
    rerender(<UsageMeter {...props} used={[{ label: "Chat", value: 96 }]} periods={[{ id: "now", label: "Now" }, { id: "last", label: "Last", closed: true }]} period="last" />);
    expect(screen.queryByRole("button")).toBeNull();
    // No handler, no button
    rerender(<UsageMeter {...props} onUpgrade={undefined} used={[{ label: "Chat", value: 96 }]} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("4 credits left.")).toBeTruthy();
  });

  it("draws over differently from full", () => {
    const { container, rerender } = render(<UsageMeter total={100} used={[{ label: "Chat", value: 100 }]} />);
    expect(container.querySelector(".ds-usage__over")).toBeNull();
    expect(screen.getByText("100% used")).toBeTruthy();
    expect(bar().getAttribute("aria-valuetext")).toBe("100 of 100 credits");
    rerender(<UsageMeter total={100} used={[{ label: "Chat", value: 125 }]} />);
    // The line stands where the plan ended: 100 of 125
    expect(container.querySelector<HTMLElement>(".ds-usage__over")!.style.insetInlineStart).toBe("80%");
    expect(screen.getByText("125% used")).toBeTruthy();
    expect(bar().getAttribute("aria-valuetext")).toBe("125 of 100 credits, 25 over");
  });

  it("writes unlimited instead of drawing it", () => {
    render(<UsageMeter total={null} used={[{ label: "Chat", value: 125 }]} limits={[{ label: "Projects", used: 12, total: null }, { label: "Seats", used: 2, total: 10 }]} />);
    expect(screen.getByText("Unlimited")).toBeTruthy();
    expect(screen.getByText("12, unlimited")).toBeTruthy();
    expect(screen.getAllByRole("meter").map((m) => m.getAttribute("aria-label"))).toEqual(["Seats"]);
  });

  it("says when it comes back, as a date and in days", () => {
    render(<UsageMeter total={100} used={[{ label: "Chat", value: 10 }]} resetAt={day(25)} now={day(16)} />);
    expect(screen.getByText("Credits come back Jan 25, in 9 days")).toBeTruthy();
  });

  it("waits for the upgrade, sends it once, and says why it failed", async () => {
    let fail = (_: Error) => {};
    const up = vi.fn(() => new Promise((_, no) => { fail = no; }));
    render(<UsageMeter total={100} used={[{ label: "Chat", value: 99 }]} onUpgrade={up} />);
    const button = screen.getByRole("button");
    fireEvent.click(button);
    fireEvent.click(button);
    expect(up).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("The card was declined.")));
    expect(screen.getByRole("alert").textContent).toBe("The card was declined.");
    fireEvent.click(button);
    expect(up).toHaveBeenCalledTimes(2);
  });

  it("announces the state, not every credit", () => {
    vi.useFakeTimers();
    const at = (value: number) => <UsageMeter total={100} used={[{ label: "Chat", value }]} />;
    const { rerender } = render(at(50));
    const said = () => screen.getByRole("status").textContent;
    for (const v of [81, 82, 83]) {
      rerender(at(v));
      act(() => { vi.advanceTimersByTime(800); });
      expect(said()).toBe("Credits are running low");
    }
    rerender(at(120));
    act(() => { vi.advanceTimersByTime(800); });
    expect(said()).toBe("Credits are used up");
    vi.useRealTimers();
  });

  it("walks through what used it, and opens the small ones", () => {
    const { container } = render(<UsageMeter total={1000} used={"abcdefgh".split("").map((label, i) => ({ label, value: 80 - i * 10 }))} />);
    const list = screen.getByRole("list", { name: "What used the credits" });
    const rows = within(list).getAllByRole("group");
    act(() => rows[0].focus());
    fireEvent.keyDown(rows[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(rows[1]);
    expect(container.querySelectorAll(".ds-usage__bar [data-at]")).toHaveLength(1);
    fireEvent.keyDown(rows[1], { key: "Escape" });
    expect(container.querySelector(".ds-usage__bar [data-at]")).toBeNull();
    const more = within(list).getByRole("button", { name: "3 more, 60 credits" });
    fireEvent.click(more);
    expect(within(screen.getByRole("list", { name: "3 more" })).getAllByRole("listitem")).toHaveLength(3);
  });
});
