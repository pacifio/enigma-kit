// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HandoffRequest, type HandoffRequestProps, type HandoffState } from "./handoff-request";
import { waitInWords } from "@/kernel";

const button = (name: string) => screen.getByRole("button", { name });
const settle = () => act(async () => {});
const me = { id: "jo", name: "Jo Adler" };
const mara = { id: "mara", name: "Mara Lind" };
const START = 1_000_000;
const base: HandoffRequestProps = { customer: "Tyler Brooks", waitingSince: START, now: START + 185_000, agents: [{ id: "a", name: "Triage" }, { id: "b", name: "Billing agent" }], me };

describe("HandoffRequest", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("shows the second person who has it, when the answer to their click says so", async () => {
    const onStateChange = vi.fn();
    render(<HandoffRequest {...base} onTakeOver={async () => ({ takenBy: mara })} onStateChange={onStateChange} />);
    fireEvent.click(button("Take over"));
    await settle();
    expect(screen.getByText(/Mara Lind took over just now/)).toBeTruthy();
    expect(onStateChange).toHaveBeenCalledExactlyOnceWith({ status: "taken", by: mara, at: base.now });
  });

  it("keeps a colleague who arrived with the data, even if the own click succeeds or fails later", async () => {
    for (const outcome of ["resolve", "reject"] as const) {
      let end = () => {};
      const onTakeOver = () => new Promise<void>((res, rej) => (end = outcome === "resolve" ? res : () => rej(new Error("Too late"))));
      const onStateChange = vi.fn();
      const props = { ...base, onTakeOver, onStateChange };
      const { rerender, unmount } = render(<HandoffRequest {...props} state={{ status: "waiting" }} />);
      fireEvent.click(button("Take over"));
      rerender(<HandoffRequest {...props} state={{ status: "taken", by: mara, at: START }} />);
      await act(async () => end());
      expect(screen.getByText(/Mara Lind took over/)).toBeTruthy();
      expect(onStateChange).not.toHaveBeenCalled();
      expect(screen.queryByRole("alert")).toBeNull();
      unmount();
    }
  });

  it("says the wait in words that change once a minute, and hides the ticking clock", async () => {
    vi.setSystemTime(START + 61_000);
    render(<HandoffRequest {...base} now={undefined} />);
    expect(screen.getByText("Waiting for 1 minute")).toBeTruthy();
    expect(screen.getByText(/1m 01s/).closest("[aria-hidden='true']")).toBeTruthy();
    await act(async () => void vi.advanceTimersByTime(30_000));
    expect(screen.getByText(/1m 31s/)).toBeTruthy();
    expect(screen.getByText("Waiting for 1 minute")).toBeTruthy();
    await act(async () => void vi.advanceTimersByTime(30_000));
    expect(screen.getByText("Waiting for 2 minutes")).toBeTruthy();
  });

  it("finds words for any wait", () => {
    expect([0, 59_999, 60_000, 3_599_000, 3_600_000, 90_000_000, 259_200_000].map(waitInWords)).toEqual(["less than a minute", "less than a minute", "1 minute", "59 minutes", "1 hour", "25 hours", "3 days"]);
  });

  it("says when the wait passes the target, and announces it once", async () => {
    const { rerender } = render(<HandoffRequest {...base} target={200_000} />);
    expect(screen.queryByText(/target/)).toBeNull();
    rerender(<HandoffRequest {...base} target={200_000} now={START + 201_000} />);
    expect(screen.getByText(/, target 3 minutes/)).toBeTruthy();
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("status").textContent).toBe("Tyler Brooks has waited longer than 3 minutes");
  });

  it("takes over once however often it is pressed, then hands back with the note", async () => {
    let finish = () => {};
    const onTakeOver = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const onHandBack = vi.fn();
    const states: HandoffState["status"][] = [];
    render(<HandoffRequest {...base} onTakeOver={onTakeOver} onHandBack={onHandBack} onStateChange={(s) => states.push(s.status)} />);
    const only = button("Take over");
    only.focus();
    fireEvent.click(only);
    fireEvent.click(only);
    expect(onTakeOver).toHaveBeenCalledTimes(1);
    expect(states).toEqual([]);
    await act(async () => finish());
    expect(document.activeElement).toBe(button("Hand back"));
    fireEvent.change(screen.getByLabelText(/Note for the agents/), { target: { value: " Refund approved " } });
    // The second half of a double click on "Take over"
    fireEvent.click(button("Hand back"), { detail: 2 });
    expect(onHandBack).not.toHaveBeenCalled();
    fireEvent.click(button("Hand back"), { detail: 1 });
    expect(onHandBack).toHaveBeenCalledExactlyOnceWith("Refund approved");
    expect(states).toEqual(["taken", "returned"]);
    expect(screen.getByText("“Refund approved”")).toBeTruthy();
    // The button is gone, so the title has the focus instead of the page
    expect(document.activeElement).toBe(screen.getByRole("heading"));
  });

  it("stays open and says why when taking over fails", async () => {
    const onTakeOver = vi.fn().mockRejectedValueOnce(new Error("You are offline.")).mockResolvedValueOnce(undefined);
    render(<HandoffRequest {...base} onTakeOver={onTakeOver} />);
    fireEvent.click(button("Take over"));
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("You are offline.");
    fireEvent.click(button("Take over"));
    await settle();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("With you for less than a minute")).toBeTruthy();
  });

  it("focuses nothing by itself and answers Cmd+Enter only from inside", () => {
    const onTakeOver = vi.fn();
    render(<HandoffRequest {...base} onTakeOver={onTakeOver} />);
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: "Enter", metaKey: true });
    fireEvent.keyDown(button("Take over"), { key: "Enter" });
    expect(onTakeOver).not.toHaveBeenCalled();
    fireEvent.keyDown(button("Take over"), { key: "Enter", metaKey: true });
    expect(onTakeOver).toHaveBeenCalledTimes(1);
  });

  it("shows no button without a handler, and counts the agents it leaves out", () => {
    const agents = ["A", "B", "C", "D", "E"].map((name) => ({ id: name, name }));
    render(<HandoffRequest {...base} agents={agents} />);
    expect(screen.queryByRole("button", { name: "Take over" })).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(button("2 more"));
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });
});
