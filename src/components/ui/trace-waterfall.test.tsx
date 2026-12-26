// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RUN_LENGTH, sampleRun } from "@/gallery/sample-run";
import { TraceWaterfall } from "./trace-waterfall";

const row = (id: string) => document.querySelector<HTMLElement>(`[data-row="${id}"]`)!;
const left = (id: string) => row(id).querySelector<HTMLElement>(".ds-trace__fill")!.style.insetInlineStart;

describe("TraceWaterfall", () => {
  it("keeps bars where they are while the run gets a little longer", () => {
    const { rerender } = render(<TraceWaterfall run={sampleRun(66_000)} now={66_000} />);
    const before = left("s3");
    rerender(<TraceWaterfall run={sampleRun(69_000)} now={69_000} />);
    expect(left("s3")).toBe(before);
  });

  it("marks the slowest call, never an agent", () => {
    render(<TraceWaterfall run={sampleRun(RUN_LENGTH)} now={RUN_LENGTH} />);
    const tag = screen.getByText("Slowest");
    expect(tag.closest("[data-row]")!.getAttribute("data-row")).toBe("t3");
  });

  it("opens the error under its row, with Retry", () => {
    const onRetry = vi.fn();
    render(<TraceWaterfall run={sampleRun(66_000)} now={66_000} onRetry={onRetry} />);
    fireEvent.click(row("t1"));
    expect(screen.getByText(/expected 41.60, received 41.61/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledWith("t1");
    fireEvent.keyDown(row("t1"), { key: "Escape" });
    expect(screen.queryByText(/expected 41.60/)).toBeNull();
  });

  it("folds with the arrow keys and keeps one tab stop", () => {
    render(<TraceWaterfall run={sampleRun(66_000)} now={66_000} />);
    expect(document.querySelectorAll('[data-row][tabindex="0"]')).toHaveLength(1);
    fireEvent.keyDown(row("scout"), { key: "ArrowLeft" });
    expect(row("s1")).toBeNull();
    fireEvent.keyDown(row("scout"), { key: "ArrowRight" });
    expect(row("s1")).toBeTruthy();
  });

  it("says something useful before the first step", () => {
    render(<TraceWaterfall run={{ agents: [], spans: [], startedAt: 0 }} now={0} />);
    expect(screen.getByText(/No steps yet/)).toBeTruthy();
  });
});
