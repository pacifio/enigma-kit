// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseStream, type ResponseStatus } from "./response-stream";

const full = "One two three four five six seven eight nine ten.";
const tick = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const shown = () => document.querySelector(".ds-resp__body")!.textContent!.trim();

describe("ResponseStream", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("neither repeats nor drops a word over Stop and Continue", async () => {
    const at = (status: ResponseStatus, text = full) => <ResponseStream text={text} status={status} />;
    const { rerender } = render(at("streaming", full.slice(0, 24)));
    await tick(120);
    rerender(at("stopped", full.slice(0, 24)));
    const kept = shown();
    expect(full.startsWith(kept)).toBe(true);
    await tick(3000);
    expect(shown()).toBe(kept);
    rerender(at("streaming"));
    await tick(200);
    expect(shown().startsWith(kept)).toBe(true);
    rerender(at("done"));
    await tick(3000);
    expect(shown()).toBe(full);
  });

  it("waits while someone selects text, then catches up", async () => {
    render(<ResponseStream text={full} status="streaming" />);
    await tick(150);
    const node = document.querySelector(".ds-resp__body p")!.firstChild!;
    act(() => { document.getSelection()!.setBaseAndExtent(node, 0, node, 3); document.dispatchEvent(new Event("selectionchange")); });
    const before = shown();
    await tick(2000);
    expect(shown()).toBe(before);
    expect(document.getSelection()!.toString()).toBe("One");
    act(() => { document.getSelection()!.removeAllRanges(); document.dispatchEvent(new Event("selectionchange")); });
    await tick(100);
    expect(shown().length).toBeGreaterThan(before.length);
  });

  it("stops on Escape from inside only, and only while it writes", () => {
    const onStop = vi.fn();
    const { rerender } = render(<ResponseStream text="Hi" status="streaming" onStop={onStop} />);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onStop).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("button", { name: "Stop" }), { key: "Escape" });
    expect(onStop).toHaveBeenCalledTimes(1);
    rerender(<ResponseStream text="Hi" status="done" onStop={onStop} />);
    fireEvent.keyDown(screen.getByRole("article"), { key: "Escape" });
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("shows an open code block from its first line", async () => {
    render(<ResponseStream text={"Look:\n\n```ts\nconst a = 1;\nhalf"} status="streaming" />);
    await tick(3000);
    expect(document.querySelector(".ds-resp__body")!.textContent).not.toContain("```");
    expect(shown()).toContain("const a = 1;");
    // The last word may still be growing, so it waits
    expect(shown()).not.toContain("half");
  });

  it("says once that it is ready, and never the words", async () => {
    const { rerender } = render(<ResponseStream text={full} status="streaming" />);
    await tick(3000);
    const live = document.querySelector('[aria-live="polite"]')!;
    expect(live.textContent).toBe("");
    rerender(<ResponseStream text={full} status="done" />);
    await tick(1000);
    expect(live.textContent).toBe("Answer ready");
  });

  it("offers only what is wired", () => {
    render(<ResponseStream text="Hi" status="failed" error="The key has expired. Add a new one in Settings." />);
    expect(screen.getByText(/The key has expired/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("doesn't leave half a word standing when it breaks off", () => {
    render(<ResponseStream text="Round once, on the su" status="failed" />);
    expect(shown()).toBe("Round once, on the");
  });
});
