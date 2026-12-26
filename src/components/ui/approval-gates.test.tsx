// @vitest-environment jsdom
import { act, createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextInLine } from "@/kernel";
import { ApprovalGates, editsOf, type ApprovalGate } from "./approval-gates";

const NOW = Date.UTC(2026, 2, 3, 14, 30);
const gate = (id: string, more: Partial<ApprovalGate> = {}): ApprovalGate => ({ id, agent: { id: "coder", name: "Coder" }, title: `do ${id}`, status: "pending", at: NOW - 240_000, ...more });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const front = () => document.querySelector(".ds-deck__card[data-front] h3")?.textContent;
const settle = () => act(async () => {});
// Clicks far enough apart not to count as one double click, unless a test wants that
let time = 0;
async function press(name: string | RegExp, after = 1000) {
  const el = button(name);
  const e = createEvent.click(el);
  Object.defineProperty(e, "timeStamp", { value: (time += after) });
  el.focus();
  fireEvent(el, e);
  await settle();
}
beforeEach(() => void (time += 10_000));

describe("nextInLine", () => {
  it("keeps who is in front, then takes the one behind, then starts over", () => {
    expect(nextInLine(["a", "b", "c"], "b", ["x", "b", "c"])).toBe("b");
    expect(nextInLine(["a", "b", "c"], "b", ["a", "c", "x"])).toBe("c");
    expect(nextInLine(["a", "b", "c"], "c", ["a", "b"])).toBe("a");
    expect(nextInLine(["a", "b", "c"], "a", ["c"])).toBe("c");
    expect(nextInLine(["a"], "a", [])).toBeNull();
  });
});

describe("editsOf", () => {
  it("reports only what changed, as the type it was", () => {
    const g = { input: { amount: 1 }, files: [{ path: "a.ts", before: "1", after: "2" }] };
    expect(editsOf(g, {})).toBeUndefined();
    expect(editsOf(g, { input: JSON.stringify(g.input, null, 2), "a.ts": "2" })).toBeUndefined();
    expect(editsOf(g, { input: '{"amount": 2}' })).toEqual({ input: { amount: 2 } });
    expect(editsOf(g, { "a.ts": "3" })).toEqual({ files: [{ path: "a.ts", before: "1", after: "3" }] });
    expect(() => editsOf(g, { input: "{" })).toThrow();
  });
});

describe("ApprovalGates", () => {
  it("doesn't let a new request replace the one being read", () => {
    const { rerender } = render(<ApprovalGates gates={[gate("a"), gate("b")]} now={NOW} />);
    fireEvent.click(button("Next request"));
    expect(front()).toContain("do b");
    const card = document.querySelector(".ds-deck__card[data-front]");
    // One on top of the list, one at its end: neither comes in front
    rerender(<ApprovalGates gates={[gate("new"), gate("a"), gate("b"), gate("c")]} now={NOW} />);
    expect(front()).toContain("do b");
    expect(document.querySelector(".ds-deck__card[data-front]")).toBe(card);
    expect(screen.getByText("3 of 4")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Approve", hidden: true }).filter((b) => !b.closest("[inert]"))).toHaveLength(1);
  });

  it("doesn't give a card that was gone the front back when it returns", () => {
    const { rerender } = render(<ApprovalGates gates={[gate("a"), gate("b"), gate("c")]} now={NOW} />);
    fireEvent.click(button("Next request"));
    rerender(<ApprovalGates gates={[gate("a"), gate("c")]} now={NOW} />);
    expect(front()).toContain("do c");
    rerender(<ApprovalGates gates={[gate("a"), gate("b"), gate("c")]} now={NOW} />);
    expect(front()).toContain("do c");
  });

  it("keeps a decision with who and when, and what was changed", async () => {
    const onDecide = vi.fn();
    render(<ApprovalGates gates={[gate("a", { input: "Hello all" }), gate("b", { status: "denied", decidedAt: NOW - 7_200_000, decidedBy: "Mara" })]} now={NOW} person="Jon" onDecide={onDecide} />);
    await press("Change it");
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Hello everyone" } });
    await press("Approve with changes");
    expect(onDecide).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "a" }), "approved", { input: "Hello everyone" });
    const list = within(screen.getByRole("region", { name: "Decided" }));
    const [first, second] = list.getAllByRole("listitem");
    expect(first.textContent).toContain("Approved by Jon, with changes");
    expect(within(first).getByText("now").getAttribute("datetime")).toBe(new Date(NOW).toISOString());
    expect(second.textContent).toContain("Rejected by Mara");
    expect(within(second).getByText("2h")).toBeTruthy();
    fireEvent.click(within(first).getByRole("button"));
    expect(first.querySelector("del")!.textContent).toContain("all");
    expect(first.querySelector("ins")!.textContent).toContain("everyone");
  });

  it("moves on to the next one, with the focus on its title", async () => {
    render(<ApprovalGates gates={[gate("a"), gate("b"), gate("c")]} now={NOW} onDecide={() => Promise.resolve()} />);
    fireEvent.click(button("Next request"));
    await press("Approve");
    expect(front()).toContain("do c");
    expect(document.activeElement?.textContent).toContain("do c");
    await press("Reject");
    expect(front()).toContain("do a");
    await press("Reject");
    expect(front()).toBeUndefined();
    expect(document.activeElement?.textContent).toBe("Nothing waits for you");
  });

  it("takes a double click and a key held down as one decision", async () => {
    const onDecide = vi.fn();
    render(<ApprovalGates gates={[gate("a"), gate("b")]} now={NOW} onDecide={onDecide} />);
    await press("Approve");
    await press("Approve", 150);
    expect(onDecide).toHaveBeenCalledTimes(1);
    expect(front()).toContain("do b");
    fireEvent.keyDown(document.activeElement!, { key: "Enter", metaKey: true, repeat: true });
    expect(onDecide).toHaveBeenCalledTimes(1);
  });

  it("stays on a card that somebody else answers until you go on", async () => {
    const { rerender } = render(<ApprovalGates gates={[gate("a"), gate("b")]} now={NOW} />);
    rerender(<ApprovalGates gates={[gate("a", { status: "approved", decidedBy: "Mara", decidedAt: NOW - 300_000 }), gate("b")]} now={NOW} />);
    expect(front()).toContain("do a");
    expect(screen.getByText("Approved by Mara, 5m ago")).toBeTruthy();
    expect(document.querySelector("[data-front]")!.textContent).not.toContain("Reject");
    // The pager has the same words; this one is in the card
    fireEvent.click(within(document.querySelector<HTMLElement>("[data-front]")!).getByRole("button", { name: "Next request" }));
    expect(front()).toContain("do b");
    expect(screen.getByRole("region", { name: "Decided" }).textContent).toContain("do a");
  });

  it("says why a decision failed and keeps the request open", async () => {
    render(<ApprovalGates gates={[gate("a")]} now={NOW} onDecide={() => Promise.reject(new Error("The branch is protected."))} />);
    await press("Approve");
    expect(screen.getByRole("alert").textContent).toBe("The branch is protected.");
    expect(front()).toContain("do a");
    expect(document.activeElement).toBe(button("Approve"));
  });

  it("doesn't send broken JSON, and Escape goes back without changes", async () => {
    const onDecide = vi.fn();
    render(<ApprovalGates gates={[gate("a", { input: { n: 1 } })]} now={NOW} onDecide={onDecide} />);
    await press("Change it");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "{ n" } });
    await press("Approve with changes");
    expect(onDecide).not.toHaveBeenCalled();
    expect(screen.getByText(/isn't valid JSON/)).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(document.activeElement).toBe(button("Change it"));
    expect(onDecide).not.toHaveBeenCalled();
    await press("Approve");
    expect(onDecide).toHaveBeenCalledWith(expect.anything(), "approved", undefined);
  });

  it("turns with the arrow keys, but not while typing", async () => {
    render(<ApprovalGates gates={[gate("a", { input: "x" }), gate("b", { input: "y" })]} now={NOW} />);
    button("Approve").focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(front()).toContain("do b");
    expect(document.activeElement?.textContent).toContain("do b");
    await press("Change it");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "ArrowLeft" });
    expect(front()).toContain("do b");
  });

  it("brings the last one back with Undo", async () => {
    const onUndo = vi.fn();
    render(<ApprovalGates gates={[gate("a"), gate("b"), gate("c")]} now={NOW} onDecide={() => {}} onUndo={onUndo} />);
    await press("Approve");
    await press("Undo: do a");
    expect(onUndo).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "a" }));
    expect(front()).toContain("do a");
    expect(screen.queryByRole("region", { name: "Decided" })).toBeNull();
  });

  it("says what will be here while there is nothing", () => {
    render(<ApprovalGates gates={[]} />);
    expect(screen.getByText(/Nothing to approve yet/)).toBeTruthy();
  });
});
