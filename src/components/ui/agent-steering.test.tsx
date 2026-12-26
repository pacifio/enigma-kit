// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentSteering, missingNotes, whenRead, type AgentSteeringProps, type SteerStep } from "./agent-steering";

const steps: SteerStep[] = [
  { id: "a", title: "Search", status: "done" },
  { id: "b", title: "Fix", status: "running", startedAt: 0 },
  { id: "c", title: "Test" },
];
const note = { id: "n", text: "Two coupons" };
const card = (props: Partial<AgentSteeringProps> = {}) => <AgentSteering title="Run" steps={steps} queue={[note]} now={5_000} onQueue={() => {}} {...props} />;
const field = () => screen.getByRole("textbox", { name: "Steer the agent" }) as HTMLTextAreaElement;
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
const taken = (id = "n") => steps.map((s) => (s.id === "c" ? { ...s, notes: [{ ...note, id, taken: "next" as const, takenAt: 72_000 }] } : s));

describe("AgentSteering", () => {
  it("never loses a note between the queue and the step", () => {
    const { rerender } = render(card());
    const glide = document.querySelector("[data-note]")!.getAttribute("data-glide");
    // Out of the queue, and no step has it yet
    rerender(card({ queue: [] }));
    expect(screen.getByText("Two coupons")).toBeTruthy();
    expect(screen.getByText("On its way")).toBeTruthy();
    rerender(card({ queue: [], steps: taken() }));
    expect(screen.getAllByText("Two coupons")).toHaveLength(1);
    expect(screen.queryByText("On its way")).toBeNull();
    expect(screen.getByText("Read at 1:12")).toBeTruthy();
    // Same id, so it is the same thing that moves
    expect(screen.getByText("Two coupons").closest("[data-glide]")!.getAttribute("data-glide")).toBe(glide);
  });

  it("knows a note by its words when the server gives it a new id, and lets go of removed ones", () => {
    expect(missingNotes([note], [], [], new Set())).toEqual([note]);
    expect(missingNotes([note], [{ id: "srv-1", text: "Two coupons" }], [], new Set())).toEqual([]);
    expect(missingNotes([note], [], taken("srv-1"), new Set())).toEqual([]);
    expect(missingNotes([note], [], [], new Set(["n"]))).toEqual([]);
  });

  it("queues with Enter and interrupts with Cmd or Ctrl and Enter", () => {
    const onQueue = vi.fn();
    const onInterrupt = vi.fn();
    render(card({ onQueue, onInterrupt }));
    type("  Leave receipts alone ");
    fireEvent.keyDown(field(), { key: "Enter", shiftKey: true });
    expect(onQueue).not.toHaveBeenCalled();
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onQueue).toHaveBeenCalledExactlyOnceWith("Leave receipts alone");
    expect(field().value).toBe("");
    // Nothing written, nothing sent
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onQueue).toHaveBeenCalledTimes(1);
    type("Stop");
    fireEvent.keyDown(field(), { key: "Enter", ctrlKey: true });
    expect(onInterrupt).toHaveBeenCalledExactlyOnceWith("Stop");
  });

  it("labels both ways to send with words", () => {
    const { rerender } = render(card({ onInterrupt: () => {} }));
    expect(screen.getByRole("button", { name: "Interrupt now" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Queue for next step" })).toBeTruthy();
    rerender(card());
    expect(screen.queryByRole("button", { name: "Interrupt now" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Now/ })).toBeNull();
  });

  it("keeps the words when they didn't get through", async () => {
    let fail = (_: Error) => {};
    const onQueue = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    render(card({ onQueue }));
    type("Use the helper");
    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(field().value).toBe("Use the helper");
    await act(async () => fail(new Error("The connection dropped.")));
    expect(onQueue).toHaveBeenCalledTimes(1);
    expect(field().value).toBe("Use the helper");
    expect(screen.getByText("The connection dropped.")).toBeTruthy();
  });

  it("removes a queued note with one key and moves on", () => {
    const second = { id: "m", text: "Second" };
    const onRemove = vi.fn(() => rerender(card({ queue: [second], onRemove })));
    const { rerender } = render(card({ queue: [note, second], onRemove }));
    const first = screen.getByRole("listitem", { name: "Two coupons" });
    first.focus();
    fireEvent.keyDown(first, { key: "Delete" });
    expect(onRemove).toHaveBeenCalledExactlyOnceWith("n");
    expect(screen.queryByText("Two coupons")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("listitem", { name: "Second" }));
  });

  it("interrupts with a note that waits", () => {
    const onInterrupt = vi.fn();
    render(card({ onInterrupt }));
    fireEvent.click(screen.getByRole("button", { name: "Now: interrupt with “Two coupons”" }));
    expect(onInterrupt).toHaveBeenCalledExactlyOnceWith("Two coupons", "n");
  });

  it("says when a note will be read", () => {
    expect(whenRead(steps, "running")).toBe("Read when “Fix” is done");
    expect(whenRead([], "running")).toBe("Read before the next step");
    expect(whenRead(steps, "paused")).toBe("Read when the run goes on");
    render(card({ status: "done" }));
    expect(screen.getByText("Not read: the run was over first")).toBeTruthy();
    expect(field().closest("[inert]")).toBeTruthy();
  });

  it("clears the field with Escape, and leaves a controlled one to the caller", () => {
    const onDraftChange = vi.fn();
    const { unmount } = render(card({ defaultDraft: "Hm" }));
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field().value).toBe("");
    unmount();
    render(card({ draft: "Kept", onDraftChange }));
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(onDraftChange).toHaveBeenCalledWith("");
    expect(field().value).toBe("Kept");
  });
});
