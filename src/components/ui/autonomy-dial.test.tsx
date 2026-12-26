// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asksFirst, AutonomyDial, groupActions, levelSentence, type AgentAction, type AutonomyLevel } from "./autonomy-dial";

const actions: AgentAction[] = [
  { id: "read", label: "Read files", risk: "low" },
  { id: "send", label: "Send emails", risk: "medium" },
  { id: "delete", label: "Delete files", risk: "high" },
  { id: "draft", label: "Draft emails", risk: "low" },
];
const LEVELS: AutonomyLevel[] = ["always", "risky", "never"];
const names = (group: string) => within(screen.getByRole("region", { name: group })).queryAllByRole("button", { name: /Always ask/ }).map((b) => b.getAttribute("aria-label")!.slice(12));
const lock = (name: string) => screen.getByRole("button", { name: `Always ask: ${name}` });
const pick = (name: string) => {
  const from = screen.getByRole("radio", { checked: true });
  const all = screen.getAllByRole("radio");
  const steps = all.indexOf(screen.getByRole("radio", { name })) - all.indexOf(from);
  for (let i = 0; i < Math.abs(steps); i++) fireEvent.keyDown(screen.getByRole("radio", { checked: true }), { key: steps > 0 ? "ArrowRight" : "ArrowLeft" });
};

describe("the rule", () => {
  it("puts every action into exactly one list, at every level and with every lock", () => {
    const ids = actions.map((a) => a.id);
    for (const level of LEVELS) for (let mask = 0; mask < 2 ** ids.length; mask++) {
      const pinned = ids.filter((_, i) => mask & (1 << i));
      const { alone, asks } = groupActions([...actions, actions[0]], level, [...pinned, "gone"]);
      expect([...alone, ...asks].map((a) => a.id).sort()).toEqual([...ids].sort());
      expect(asks.map((a) => a.id)).toEqual(actions.filter((a) => asksFirst(a, level, pinned)).map((a) => a.id));
      for (const id of pinned) expect(asks.some((a) => a.id === id)).toBe(true);
    }
  });

  it("lets only low risk through in the middle", () => {
    expect(groupActions(actions, "always").alone).toEqual([]);
    expect(groupActions(actions, "risky").alone.map((a) => a.id)).toEqual(["read", "draft"]);
    expect(groupActions(actions, "never").asks).toEqual([]);
  });

  it("says plainly what the highest level allows, the riskiest first", () => {
    expect(levelSentence("never", actions)).toBe("It does all of this without asking, including “Delete files” and “Send emails”.");
    expect(levelSentence("never", actions.filter((a) => a.risk === "low"))).not.toContain("including");
    expect(levelSentence("never", [])).toContain("still asks");
    const many = Array.from({ length: 6 }, (_, i): AgentAction => ({ id: `${i}`, label: `A${i}`, risk: "high" }));
    expect(levelSentence("never", many)).toContain("“A0”, “A1” and 4 more risky actions");
  });
});

describe("AutonomyDial", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("moves the actions when the dial turns, and says so", async () => {
    const onLevelChange = vi.fn();
    render(<AutonomyDial actions={actions} onLevelChange={onLevelChange} />);
    expect(names("Runs on its own")).toEqual(["Read files", "Draft emails"]);
    pick("Full auto");
    expect(onLevelChange).toHaveBeenCalledExactlyOnceWith("never");
    expect(names("Runs on its own")).toEqual(["Read files", "Send emails", "Delete files", "Draft emails"]);
    expect(screen.getByText("Nothing. It never stops to ask.")).toBeTruthy();
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("status").textContent).toMatch(/^Full auto: 4 run on their own, 0 ask first\. It does all of this without asking, including “Delete files”/);
  });

  it("locks an action whatever the level, and the focus goes with the row", () => {
    const onPinnedChange = vi.fn();
    render(<AutonomyDial actions={actions} defaultLevel="never" onPinnedChange={onPinnedChange} />);
    lock("Delete files").focus();
    fireEvent.click(lock("Delete files"));
    expect(names("Asks you first")).toEqual(["Delete files"]);
    expect(lock("Delete files").getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(lock("Delete files"));
    fireEvent.click(lock("Delete files"));
    expect(names("Asks you first")).toEqual([]);
    expect(onPinnedChange.mock.calls).toEqual([[["delete"]], [[]]]);
    expect(document.activeElement).toBe(lock("Delete files"));
  });

  it("is one tab stop for all locks, with arrow keys across both lists", () => {
    render(<AutonomyDial actions={actions} />);
    expect(screen.getAllByRole("button").filter((b) => b.tabIndex === 0)).toHaveLength(1);
    lock("Draft emails").focus();
    fireEvent.keyDown(lock("Draft emails"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(lock("Send emails"));
  });

  it("does only what it is told when it is controlled", () => {
    const onLevelChange = vi.fn();
    render(<AutonomyDial actions={actions} level="always" pinned={[]} onLevelChange={onLevelChange} />);
    pick("Ask if risky");
    expect(onLevelChange).toHaveBeenCalledWith("risky");
    expect(names("Runs on its own")).toEqual([]);
  });

  it("counts what it leaves out, and never moves an action out of sight", () => {
    const many = Array.from({ length: 10 }, (_, i): AgentAction => ({ id: `a${i}`, label: `Action ${i}`, risk: "low" }));
    render(<AutonomyDial actions={many} limit={3} defaultPinned={["a0", "a1", "a2"]} />);
    expect(names("Runs on its own")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "4 more" })).toBeTruthy();
    lock("Action 5").focus();
    fireEvent.click(lock("Action 5"));
    expect(names("Asks you first")).toContain("Action 5");
    expect(document.activeElement).toBe(lock("Action 5"));
  });

  it("has words for nothing and for a failure", () => {
    const { rerender } = render(<AutonomyDial actions={[]} />);
    expect(screen.getByText(/No actions yet/)).toBeTruthy();
    rerender(<AutonomyDial actions={actions} error="You are offline." />);
    expect(screen.getByRole("alert").textContent).toBe("You are offline.");
  });
});
