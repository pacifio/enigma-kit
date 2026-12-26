// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { changeWindow, rulerTicks, RunWindow, timeOfDay, windowPieces, windowState } from "./run-window";

const H = 60;
const DAY: [number, number] = [0, 24 * H];
const night = { start: 22 * H, end: 2 * H };
const day = { range: DAY, step: 15 };
const slider = (name: string) => screen.getByRole("slider", { name });
const says = (name: string) => slider(name).getAttribute("aria-valuetext");

describe("windowPieces", () => {
  it("cuts a window at midnight, and doesn't where the ruler goes over it", () => {
    expect(windowPieces(night, DAY).map((p) => [p.start / H, p.end / H, p.first, p.last])).toEqual([[0, 2, false, true], [22, 24, true, false]]);
    expect(windowPieces(night, [18 * H, 30 * H])).toEqual([{ start: 22 * H, end: 26 * H, first: true, last: true }]);
    expect(windowPieces({ start: 22 * H, end: 24 * H }, DAY)).toHaveLength(1);
    expect(windowPieces({ start: 0, end: 0 }, DAY)).toEqual([{ start: 0, end: 24 * H, first: true, last: true }]);
  });
});

describe("changeWindow", () => {
  it("pushes a window over midnight and back", () => {
    const over = changeWindow({ start: 20 * H, end: 23 * H }, "move", 2 * H, day);
    expect(over).toEqual({ start: 22 * H, end: H });
    expect(changeWindow(over, "move", -2 * H, day)).toEqual({ start: 20 * H, end: 23 * H });
    expect(changeWindow({ start: H, end: 3 * H }, "move", -2 * H, day)).toEqual({ start: 23 * H, end: H });
  });
  it("moves each end over midnight on its own, never past the other", () => {
    expect(changeWindow({ start: 21 * H, end: 23 * H }, "end", 3 * H, day)).toEqual({ start: 21 * H, end: 2 * H });
    expect(changeWindow({ start: H, end: 3 * H }, "start", -2 * H, day)).toEqual({ start: 23 * H, end: 3 * H });
    expect(changeWindow(night, "end", -9 * H, day)).toEqual({ start: 22 * H, end: 22 * H + 30 });
    expect(changeWindow(night, "start", 9 * H, day)).toEqual({ start: 90, end: 2 * H });
  });
  it("snaps to its step and stays on a ruler that is shorter than a day", () => {
    const short = { range: [8 * H, 12 * H] as [number, number], step: 15 };
    expect(changeWindow({ start: 9 * H, end: 10 * H }, "move", 22, short)).toEqual({ start: 9 * H + 15, end: 10 * H + 15 });
    expect(changeWindow({ start: 9 * H, end: 10 * H }, "move", 900, short)).toEqual({ start: 11 * H, end: 12 * H });
    expect(changeWindow({ start: 9 * H, end: 10 * H }, "end", 900, short)).toEqual({ start: 9 * H, end: 12 * H });
  });
});

describe("words", () => {
  it("writes times, and what is left or still to come", () => {
    expect([0, 12 * H, 13 * H + 5, 24 * H].map((t) => timeOfDay(t))).toEqual(["12 AM", "12 PM", "1:05 PM", "12 AM"]);
    expect(windowState(night, 23 * H)).toEqual({ open: true, text: "Open now, 3h left" });
    expect(windowState(night, H + 30)).toEqual({ open: true, text: "Open now, 30 minutes left" });
    expect(windowState(night, 2 * H)).toEqual({ open: false, text: "Opens in 20h" });
    expect(windowState(night, 22 * H - 0.5).text).toBe("Opens in less than a minute");
  });
  it("keeps the times on the ruler apart at any width", () => {
    for (const range of [DAY, [510, 690], [18 * H, 30 * H], [600, 630]] as [number, number][]) {
      for (const px of [240, 420, 760]) {
        const t = rulerTicks(range, px);
        if (t.length > 1) expect(((t[1] - t[0]) / (range[1] - range[0])) * px).toBeGreaterThanOrEqual(60);
        expect(t.every((m) => m >= range[0] && m <= range[1])).toBe(true);
      }
    }
  });
});

describe("RunWindow", () => {
  it("shows a window over midnight as two pieces with one label", () => {
    render(<RunWindow value={{ start: 17 * H, end: 2 * H }} onChange={() => {}} now={23 * H} agent={{ id: "x", name: "Indexer" }} label="Reindex" />);
    expect(document.querySelectorAll(".ds-window__piece")).toHaveLength(2);
    expect(screen.getAllByText("Indexer")).toHaveLength(1);
    expect(screen.getByText("5:00 PM to 2:00 AM")).toBeTruthy();
    expect(screen.getByText("Open now, 3h left")).toBeTruthy();
  });

  it("speaks its times: the window and both grips are sliders", () => {
    render(<RunWindow defaultValue={night} now={0} label="Reindex" />);
    expect(says("Reindex")).toBe("10:00 PM to 2:00 AM, 4h");
    expect(says("Reindex, start")).toBe("10:00 PM");
    expect(says("Reindex, end")).toBe("2:00 AM");
    for (const s of screen.getAllByRole("slider")) {
      const n = Number(s.getAttribute("aria-valuenow"));
      expect(n >= Number(s.getAttribute("aria-valuemin")) && n <= Number(s.getAttribute("aria-valuemax"))).toBe(true);
    }
  });

  it("moves with the arrows, by half an hour with Shift, and reports every step", () => {
    const onChange = vi.fn();
    render(<RunWindow defaultValue={{ start: 23 * H, end: 24 * H }} onChange={onChange} now={0} label="Reindex" />);
    fireEvent.keyDown(slider("Reindex"), { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith({ start: 23 * H + 15, end: 15 });
    fireEvent.keyDown(slider("Reindex, end"), { key: "ArrowRight", shiftKey: true });
    expect(says("Reindex, end")).toBe("12:45 AM");
    fireEvent.keyDown(slider("Reindex, start"), { key: "ArrowLeft" });
    expect(says("Reindex, start")).toBe("11:00 PM");
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("keeps the focus while the longer part changes sides at midnight", () => {
    render(<RunWindow defaultValue={{ start: 22 * H, end: H }} now={0} step={60} label="Reindex" />);
    const body = slider("Reindex");
    body.focus();
    fireEvent.keyDown(body, { key: "ArrowRight" });
    fireEvent.keyDown(body, { key: "ArrowRight" });
    expect(says("Reindex")).toBe("12:00 AM to 3:00 AM, 3h");
    expect(document.activeElement).toBe(slider("Reindex"));
  });

  it("follows a drag and reports it once, at the end. Escape takes it back", () => {
    // The hook swallows the click after a drag until the next tick
    vi.useFakeTimers();
    const onChange = vi.fn();
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1440);
    render(<RunWindow defaultValue={{ start: 9 * H, end: 10 * H }} onChange={onChange} now={0} label="Reindex" />);
    const drag = (dx: number) => {
      fireEvent.pointerDown(slider("Reindex"), { button: 0, isPrimary: true, pointerId: 1, clientX: 0, clientY: 0 });
      act(() => void window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: dx, clientY: 0 })));
    };
    drag(62);
    expect(says("Reindex, start")).toBe("10:00 AM");
    expect(onChange).not.toHaveBeenCalled();
    act(() => void window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: 62, clientY: 0 })));
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ start: 10 * H, end: 11 * H });
    drag(200);
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(says("Reindex, start")).toBe("10:00 AM");
    expect(onChange).toHaveBeenCalledTimes(1);
    vi.runAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("has no sliders when nobody listens", () => {
    render(<RunWindow value={night} now={0} />);
    expect(screen.queryAllByRole("slider")).toHaveLength(0);
  });

  it("offers a window when there is none", () => {
    const onChange = vi.fn();
    const { rerender } = render(<RunWindow onChange={onChange} now={10 * H + 12} />);
    fireEvent.click(screen.getByRole("button", { name: "Set a window" }));
    expect(onChange).toHaveBeenCalledWith({ start: 11 * H, end: 12 * H });
    rerender(<RunWindow value={null} now={0} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("No window is set")).toBeTruthy();
  });

  it("reads the clock when nobody gives it the time", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 11, 21, 59, 50) });
    render(<RunWindow value={night} />);
    expect(screen.getByText("Opens in less than a minute")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(15_000));
    expect(screen.getByText(/^Open now/)).toBeTruthy();
    vi.useRealTimers();
  });
});
