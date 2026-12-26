// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CollaborationStream, openQuestions, type StreamMessage } from "./collaboration-stream";

const agents = [{ id: "lead", name: "Lead" }, { id: "scout", name: "Scout" }, { id: "coder", name: "Test Coder" }];
const msg = (id: string, over: Partial<StreamMessage> = {}): StreamMessage => ({ id, from: "scout", to: "lead", kind: "share", text: `Text ${id}`, at: 0, ...over });
const messages = [msg("1", { from: "you", to: "lead", kind: "ask" }), msg("2"), msg("3", { from: "coder", kind: "handoff" }), msg("4", { from: "lead", to: "you", kind: "question", replyTo: "1" })];
const rows = () => screen.getAllByRole("article");
const field = () => screen.getByLabelText("Message the agents") as HTMLTextAreaElement;

/** jsdom has no layout, so the box says how high it is */
function layout(el: HTMLElement, height: number) {
  Object.defineProperty(el, "scrollHeight", { configurable: true, get: () => height + within(el).queryAllByRole("article").length * 50 });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: 100 });
}

describe("openQuestions", () => {
  it("waits for an answer from you, not from somebody else", () => {
    expect(openQuestions(messages).map((m) => m.id)).toEqual(["4"]);
    expect(openQuestions([...messages, msg("5", { replyTo: "4" })])).toHaveLength(1);
    expect(openQuestions([...messages, msg("5", { from: "you", replyTo: "4" })])).toHaveLength(0);
    expect(openQuestions([msg("6", { kind: "question", to: "lead" }), msg("7", { kind: "question", to: "you", writing: true })])).toHaveLength(0);
  });
});

describe("CollaborationStream", () => {
  it("names both sides of every message, and tags what matters", () => {
    render(<CollaborationStream agents={agents} messages={[...messages, msg("5", { from: "lead", to: "coder", kind: "start", text: "Fix it" })]} now={120_000} />);
    expect(rows().map((r) => r.getAttribute("aria-label"))).toEqual(["You to Lead, 2m ago: Text 1", "Scout to Lead, 2m ago: Text 2", "Test Coder to Lead, Handoff, 2m ago: Text 3", "Lead to You, Needs you, 2m ago: Text 4", "Lead started Test Coder: Fix it"]);
  });

  it("follows at the end, and leaves somebody who reads older messages alone", async () => {
    const { rerender } = render(<CollaborationStream agents={agents} messages={messages} />);
    const log = screen.getByRole("log");
    layout(log, 400);
    log.scrollTop = 100;
    fireEvent.scroll(log);
    rerender(<CollaborationStream agents={agents} messages={[...messages, msg("5"), msg("6"), msg("7", { writing: true })]} />);
    expect(log.scrollTop).toBe(100);
    await userEvent.click(screen.getByRole("button", { name: "3 new" }));
    expect(log.scrollTop).toBe(log.scrollHeight);
    expect(screen.queryByRole("button", { name: /new/ })).toBeNull();
    expect(document.activeElement).toBe(rows().at(-1));
  });

  it("adds older messages on top without moving what is being read", async () => {
    const many = Array.from({ length: 50 }, (_, i) => msg(`m${i}`));
    render(<CollaborationStream agents={agents} messages={many} limit={10} />);
    const log = screen.getByRole("log");
    layout(log, 0);
    expect(rows()).toHaveLength(10);
    log.scrollTop = 20;
    fireEvent.scroll(log);
    await userEvent.click(screen.getByRole("button", { name: "Show earlier" }));
    expect(rows()).toHaveLength(20);
    expect(log.scrollTop).toBe(20 + 10 * 50);
  });

  it("jumps to what a message answers, also when it isn't shown yet", async () => {
    const many = [msg("first"), ...Array.from({ length: 30 }, (_, i) => msg(`m${i}`)), msg("last", { replyTo: "first" })];
    render(<CollaborationStream agents={agents} messages={many} limit={5} />);
    await userEvent.click(screen.getByRole("button", { name: /^Answers Scout/ }));
    expect(document.activeElement?.getAttribute("data-id")).toBe("first");
    // Right below the message it answers there is no quote
    expect(screen.getAllByRole("button", { name: /^Answers/ })).toHaveLength(1);
  });

  it("is one stop that starts at the newest message, and walks with the arrows", async () => {
    const onSelectedChange = vi.fn();
    render(<CollaborationStream agents={agents} messages={messages} onSelectedChange={onSelectedChange} />);
    expect(rows().map((r) => r.tabIndex)).toEqual([-1, -1, -1, 0]);
    act(() => rows()[3].focus());
    await userEvent.keyboard("{ArrowUp}{ArrowUp}{Enter}");
    expect(onSelectedChange).toHaveBeenLastCalledWith("2");
    expect(rows()[1].getAttribute("aria-current")).toBe("true");
    await userEvent.keyboard("{Escape}");
    expect(onSelectedChange).toHaveBeenLastCalledWith(null);
  });

  it("fades the others when an agent is picked, and keeps every message in place", async () => {
    render(<CollaborationStream agents={agents} messages={messages} />);
    await userEvent.click(screen.getByRole("button", { name: "Test Coder" }));
    expect(rows().map((r) => r.hasAttribute("data-dim"))).toEqual([true, true, false, true]);
    await userEvent.keyboard("{Escape}");
    expect(rows().some((r) => r.hasAttribute("data-dim"))).toBe(false);
  });

  it("picks an agent with @ and the keyboard alone", async () => {
    const onSend = vi.fn();
    render(<CollaborationStream agents={agents} messages={messages} onSend={onSend} />);
    act(() => field().focus());
    await userEvent.keyboard("@te");
    expect(screen.getByRole("option", { hidden: true }).textContent).toContain("Test Coder");
    await userEvent.keyboard("{Enter}please stop{Shift>}{Enter}{/Shift}now");
    expect(field().value).toBe("@Test Coder please stop\nnow");
    expect(onSend).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledWith({ text: "@Test Coder please stop\nnow", to: ["coder"] });
    await waitFor(() => expect(field().value).toBe(""));
    await userEvent.keyboard("hello{Enter}");
    expect(onSend).toHaveBeenLastCalledWith({ text: "hello", to: ["all"] });
  });

  it("answers a message, and keeps text and answer when sending fails", async () => {
    const onSend = vi.fn().mockRejectedValueOnce(new Error("You're offline.")).mockResolvedValue(undefined);
    render(<CollaborationStream agents={agents} messages={messages} onSend={onSend} />);
    await userEvent.click(within(rows()[3]).getByRole("button", { name: "Answer" }));
    expect(document.activeElement).toBe(field());
    await userEvent.keyboard("Yes{Enter}");
    expect(onSend).toHaveBeenCalledWith({ text: "Yes", to: ["lead"], replyTo: "4" });
    expect(await screen.findByText("You're offline.")).toBeTruthy();
    expect(field().value).toBe("Yes");
    expect(screen.getByRole("button", { name: "Don't answer this message" })).toBeTruthy();
    act(() => field().focus());
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Don't answer this message" })).toBeNull());
    // Escape drops the answer, not the text
    await userEvent.click(within(rows()[3]).getByRole("button", { name: "Answer" }));
    await userEvent.keyboard("Hm{Escape}");
    expect(screen.queryByRole("button", { name: "Don't answer this message" })).toBeNull();
    expect(field().value).toBe("Hm");
  });
});
