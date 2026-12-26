// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RunControls, runKeys, steerPlace, type RunControlsStatus } from "./run-controls";

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: /Message|Tell/ });
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
const settle = () => act(async () => {});
const handlers = () => ({ onSend: vi.fn(), onSteer: vi.fn(), onQueue: vi.fn(), onStop: vi.fn(), onResume: vi.fn(), onRetry: vi.fn(), onDismiss: vi.fn(), onUnqueue: vi.fn(), onQueueEdit: vi.fn() });
const all = { stop: true, resume: true, steer: true, queue: true };

beforeEach(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  globalThis.CSS ??= {} as typeof CSS;
  CSS.escape ??= (s: string) => s;
});

describe("runKeys", () => {
  it("is the table", () => {
    const row = (s: RunControlsStatus, text: boolean) => { const k = runKeys(s, text, all); return [k.button, k.enter, k.altEnter, k.escape]; };
    expect(row("idle", true)).toEqual(["send", "send", "send", null]);
    expect(row("running", false)).toEqual(["stop", null, null, "stop"]);
    expect(row("running", true)).toEqual(["stop", "steer", "queue", "stop"]);
    expect(row("stopped", false)).toEqual(["resume", null, null, null]);
    expect(row("failed", true)).toEqual(["send", "send", "send", null]);
    expect(row("done", false)).toEqual(["send", null, null, null]);
  });
  it("queues on Enter where steering isn't possible", () => {
    expect(runKeys("running", true, { queue: true })).toMatchObject({ button: "send", enter: "queue", altEnter: "queue", escape: null });
  });
});

describe("steerPlace", () => {
  it("waits for the end of a word, of bold and of code", () => {
    expect(steerPlace("one two three", 5)).toBe(7);
    expect(steerPlace("one **two three** four", 9)).toBe(17);
    expect(steerPlace("a\n```ts\nx = 1\n```\nb", 10)).toBe(17);
    expect(steerPlace("one", 99)).toBe(3);
    expect(steerPlace("一二三四", 2)).toBe(2);
  });
});

describe("RunControls", () => {
  afterEach(() => void vi.useRealTimers());

  it("never has two buttons that look primary", () => {
    for (const status of ["idle", "running", "stopped", "failed", "done"] as const)
      for (const defaultDraft of ["", "Something"]) {
        const { unmount } = render(<RunControls {...handlers()} status={status} prompt="Fix it" answer="One two" queue={[{ id: "a", text: "Later" }]} defaultDraft={defaultDraft} />);
        expect(document.querySelectorAll('[data-variant="primary"]'), `${status}, "${defaultDraft}"`).toHaveLength(1);
        unmount();
      }
  });

  it("steers with Enter, queues with Alt and Enter, breaks the line with Shift, and leaves composing alone", async () => {
    const on = handlers();
    render(<RunControls {...on} status="running" />);
    type("Keep it short");
    fireEvent.keyDown(field(), { key: "Enter", isComposing: true });
    fireEvent.keyDown(field(), { key: "Enter", shiftKey: true });
    expect(on.onSteer).not.toHaveBeenCalled();
    fireEvent.keyDown(field(), { key: "Enter" });
    await settle();
    expect(on.onSteer).toHaveBeenCalledExactlyOnceWith("Keep it short");
    expect(field().value).toBe("");
    type("And a packing list");
    fireEvent.keyDown(field(), { key: "Enter", altKey: true });
    await settle();
    expect(on.onQueue).toHaveBeenCalledExactlyOnceWith("And a packing list");
    expect(on.onSend).not.toHaveBeenCalled();
  });

  it("stops on Escape, also while a note is still on its way, but closes the menu first", async () => {
    const on = handlers();
    on.onSteer.mockReturnValue(new Promise(() => {}));
    render(<RunControls {...on} status="running" defaultDraft="Hm" />);
    fireEvent.keyDown(field(), { key: "Enter" });
    await settle();
    fireEvent.click(button(/^Permissions/));
    fireEvent.keyDown(document.querySelector('[role="menu"]')!, { key: "Escape" });
    expect(on.onStop).not.toHaveBeenCalled();
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(on.onStop).toHaveBeenCalledTimes(1);
  });

  it("doesn't stop what a double click just sent", async () => {
    const on = handlers();
    const { rerender } = render(<RunControls {...on} defaultDraft="Fix it" />);
    fireEvent.click(button("Send"), { detail: 1 });
    await settle();
    rerender(<RunControls {...on} status="running" />);
    fireEvent.click(button("Stop"), { detail: 2 });
    expect(on.onStop).not.toHaveBeenCalled();
    fireEvent.click(button("Stop"), { detail: 1 });
    expect(on.onStop).toHaveBeenCalledTimes(1);
  });

  it("keeps the words when sending fails, and says why", async () => {
    const on = handlers();
    on.onSend.mockRejectedValue(new Error("You are offline."));
    render(<RunControls {...on} defaultDraft="Fix it" />);
    fireEvent.click(button("Send"));
    await settle();
    expect(field().value).toBe("Fix it");
    expect(screen.getByText("You are offline.")).toBeTruthy();
  });

  it("lets a queued message be edited before it is sent, or not", async () => {
    const on = handlers();
    render(<RunControls {...on} status="running" queue={[{ id: "a", text: "Add a test" }]} />);
    fireEvent.click(button("Edit “Add a test”"));
    const edit = screen.getByRole("textbox", { name: "Queued message" });
    expect(document.activeElement).toBe(edit);
    fireEvent.change(edit, { target: { value: "Add two tests" } });
    fireEvent.keyDown(edit, { key: "Enter" });
    await settle();
    expect(on.onQueueEdit).toHaveBeenCalledExactlyOnceWith("a", "Add two tests");
    fireEvent.click(button("Edit “Add a test”"));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Queued message" }), { key: "Escape" });
    expect(on.onStop).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button("Edit “Add a test”"));
  });

  it("rescues an edit when the message leaves the queue meanwhile", () => {
    const on = handlers();
    const { rerender } = render(<RunControls {...on} status="running" queue={[{ id: "a", text: "Add a test" }, { id: "b", text: "Then rest" }]} />);
    fireEvent.click(button("Edit “Add a test”"));
    fireEvent.change(screen.getByRole("textbox", { name: "Queued message" }), { target: { value: "Add two tests" } });
    rerender(<RunControls {...on} status="running" queue={[{ id: "b", text: "Then rest" }]} />);
    expect(field().value).toBe("Add two tests");
  });

  it("draws a note where it landed and counts the words it stopped at", () => {
    render(<RunControls {...handlers()} status="stopped" prompt="Plan it" answer="One two three four " steers={[{ at: 5, text: "Shorter" }]} />);
    expect(document.querySelector(".ds-runc__answer")!.textContent).toBe("One twoYou steered it: Shorterthree four");
    expect(screen.getByText("Stopped after 4 words")).toBeTruthy();
  });

  it("offers permissions only in Act, and marks full access", () => {
    const onPermissionChange = vi.fn();
    render(<RunControls onSend={vi.fn()} onPermissionChange={onPermissionChange} />);
    fireEvent.click(button("Permissions: Ask first"));
    fireEvent.click(document.querySelectorAll('[role="menuitemradio"]')[2]);
    expect(onPermissionChange).toHaveBeenCalledWith("full");
    expect(button("Permissions: Full access").dataset.variant).toBe("destructive");
    fireEvent.click(screen.getByRole("radio", { name: "Chat" }));
    expect(screen.queryByRole("button", { name: /^Permissions/ })).toBeNull();
  });

  it("says how the run stands, not what it writes", async () => {
    vi.useFakeTimers();
    const on = handlers();
    const { rerender } = render(<RunControls {...on} prompt="Go" status="running" answer="One two" />);
    rerender(<RunControls {...on} prompt="Go" status="running" answer="One two three four" queue={[{ id: "a", text: "Later" }]} />);
    await act(async () => void vi.advanceTimersByTime(1000));
    const live = [...document.querySelectorAll('.ds-runc > [aria-live="polite"]')].at(-1)!;
    expect(live.textContent).toBe("Writing. 1 message queued");
    rerender(<RunControls {...on} prompt="Go" status="done" answer="One two three four" took={14_000} />);
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(live.textContent).toBe("Done in 0:14");
  });
});
