// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Span } from "@/kernel";
import { LiveSession, planOf, type LiveSessionProps } from "./live-session";

const span = (id: string, agentId: string, start: number, more: Partial<Span> = {}): Span => ({ id, agentId, kind: "agent", name: `Job ${id}`, status: "running", start, parentId: "root", ...more });
const run = (more: Partial<LiveSessionProps["run"]> = {}): LiveSessionProps["run"] => ({
  title: "Fix the total", status: "running", startedAt: 1_000_000,
  agents: [{ id: "a", name: "Lead" }, { id: "b", name: "Scout" }, { id: "c", name: "Coder" }],
  spans: [span("root", "a", 0, { parentId: undefined }), span("1", "b", 1_000, { status: "done", end: 9_000 }), span("2", "c", 10_000), span("ok", "a", 30_000, { kind: "human", name: "Merge it?", status: "waiting" }), span("3", "b", 0, { status: "queued" })],
  context: { limit: 1000, parts: [{ id: "x", kind: "chat", label: "Conversation", tokens: 400 }] },
  messages: [{ id: "m1", from: "a", to: "b", kind: "handoff", text: "Find it", at: 1_000 }, { id: "m2", from: "a", to: "c", kind: "handoff", text: "Fix it", at: 10_000 }],
  ...more,
});
const part = (name: "chat" | "plan" | "context") => document.querySelector<HTMLElement>(`[id$='-${name}']`)!;
const agentButton = (name: string) => within(screen.getByRole("toolbar", { name: "Show one agent" })).getByRole("button", { name: new RegExp(name) });

let width = 1100;
let old: PropertyDescriptor;
beforeEach(() => {
  width = 1100;
  old = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;
  Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => width });
});
afterEach(() => void Object.defineProperty(Element.prototype, "clientWidth", old));

it("reads the plan from the spans: the run itself is no step, planned ones come last, a question is yours", () => {
  expect(planOf(run().spans, 1_000_000).map((s) => [s.id, s.agentId, s.startedAt])).toEqual([["1", "b", 1_001_000], ["2", "c", 1_010_000], ["ok", "you", 1_030_000], ["3", "b", undefined]]);
  // An agent on its own is the plan
  expect(planOf([span("root", "a", 0, { parentId: undefined })], 0).map((s) => s.id)).toEqual(["root"]);
});

describe("LiveSession", () => {
  it("chooses an agent in the conversation, the plan and the context at once, and lets go with Escape", () => {
    const onAgentChange = vi.fn();
    render(<LiveSession run={run()} now={40_000} contexts={{ c: { limit: 1000, parts: [] } }} onAgentChange={onAgentChange} />);
    expect(part("plan").textContent).toContain("Scout: Job 1");
    fireEvent.click(agentButton("Coder"));
    expect(onAgentChange).toHaveBeenCalledWith("c");
    expect(agentButton("Coder").getAttribute("aria-pressed")).toBe("true");
    expect(part("plan").textContent).toContain("Job 2");
    expect(part("plan").textContent).not.toContain("Job 1");
    expect(part("context").textContent).toContain("Context of Coder");
    fireEvent.keyDown(part("plan"), { key: "Escape" });
    expect(onAgentChange).toHaveBeenLastCalledWith(null);
    expect(part("plan").textContent).toContain("Job 1");
    expect(part("context").textContent).toContain("Shared context");
  });

  it("shows an agent's question to you with the agent that asks", () => {
    render(<LiveSession run={run()} now={40_000} agent="a" />);
    expect(part("plan").textContent).toContain("Merge it?");
  });

  it("says so when the chosen agent has nothing in the plan, and follows from outside", () => {
    const { rerender } = render(<LiveSession run={run({ spans: [] })} now={40_000} agent="c" />);
    expect(part("plan").textContent).toContain("Nothing for Coder");
    rerender(<LiveSession run={run()} now={40_000} agent={null} />);
    expect(part("plan").textContent).toContain("Coder: Job 2");
  });

  it("sends a message while everything streams: the draft and the focus stay, and it goes out once", async () => {
    const onSend = vi.fn(() => Promise.resolve());
    const grow = (i: number) => run({ messages: [...run().messages!, { id: "m3", from: "b", to: "a", kind: "share", text: "x".repeat(i), at: 20_000, writing: true }] });
    const { rerender } = render(<LiveSession run={grow(1)} now={20_000} onSend={onSend} />);
    const field = within(part("chat")).getByRole<HTMLTextAreaElement>("combobox");
    field.focus();
    for (let i = 1; i <= 20; i++) {
      fireEvent.change(field, { target: { value: "Leave the receipts alone".slice(0, i + 4) } });
      rerender(<LiveSession run={grow(i * 5)} now={20_000 + i * 2_000} onSend={onSend} />);
    }
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe("Leave the receipts alone");
    await act(async () => fireEvent.keyDown(field, { key: "Enter" }));
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith(expect.objectContaining({ text: "Leave the receipts alone" }));
    expect(field.isConnected).toBe(true);
    expect(field.value).toBe("");
  });

  it("calls the newest onSend, though the conversation is only drawn when it changes", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const r = run();
    const { rerender } = render(<LiveSession run={r} now={20_000} onSend={first} />);
    rerender(<LiveSession run={r} now={20_100} onSend={second} />);
    const field = within(part("chat")).getByRole("combobox");
    fireEvent.change(field, { target: { value: "Hi" } });
    await act(async () => fireEvent.keyDown(field, { key: "Enter" }));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("is three tabs on a phone, and the draft survives turning it", () => {
    width = 340;
    render(<LiveSession run={run()} now={40_000} onSend={() => {}} />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Conversation", "Plan", "Context"]);
    const field = within(part("chat")).getByRole<HTMLTextAreaElement>("combobox");
    fireEvent.change(field, { target: { value: "Half a sen" } });
    fireEvent.click(screen.getByRole("tab", { name: "Plan" }));
    expect([part("chat"), part("plan"), part("context")].map((p) => p.hasAttribute("data-off"))).toEqual([true, false, true]);
    fireEvent.click(screen.getByRole("tab", { name: "Conversation" }));
    expect(field.isConnected).toBe(true);
    expect(field.value).toBe("Half a sen");
  });

  it("pauses, and says how a run ended instead of a pause button", () => {
    const onPause = vi.fn();
    const { rerender } = render(<LiveSession run={run()} now={40_000} onPause={onPause} onResume={() => {}} />);
    fireEvent.click(within(part("plan")).getByRole("button", { name: /Pause/ }));
    expect(onPause).toHaveBeenCalled();
    rerender(<LiveSession run={run({ status: "failed", endedAt: 1_040_000 })} now={90_000} onPause={onPause} onResume={() => {}} />);
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(within(part("plan")).queryByRole("button", { name: /Pause/ })).toBeNull();
    // The clock of a run that is over stands still
    expect(part("plan").textContent).toContain("40s");
  });

  it("keeps what it knows when loading fails", () => {
    const onReload = vi.fn();
    render(<LiveSession run={run()} now={40_000} error="The connection broke." onReload={onReload} />);
    expect(screen.getByText("Find it")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onReload).toHaveBeenCalled();
  });
});
