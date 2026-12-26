// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentSequence, readSequence, type SeqMessage, type SeqParticipant } from "./agent-sequence";

const people: SeqParticipant[] = [{ id: "you", name: "You", kind: "person" }, { id: "lead", name: "Lead", role: "Plans" }, { id: "ada", name: "Ada" }, { id: "gh", name: "GitHub", kind: "tool" }];
const m = (id: string, from: string, to: string, more: Partial<SeqMessage> = {}): SeqMessage => ({ id, from, to, text: `Text ${id}`, ...more });
const re = (id: string, from: string, to: string, replyTo?: string, more: Partial<SeqMessage> = {}) => m(id, from, to, { kind: "reply", replyTo, ...more });
const read = (list: SeqMessage[], live = false) => readSequence(people, list, live);
const bars = (s: ReturnType<typeof read>) => s.bars.map((b) => [b.id, b.who, b.from, b.to, b.depth]);
const row = (id: string) => document.querySelector<HTMLElement>(`[data-message="${id}"]`)!;

describe("readSequence", () => {
  it("lets a reply find its call with others in between", () => {
    const s = read([m("1", "you", "lead"), m("2", "lead", "ada"), m("3", "lead", "gh"), m("4", "ada", "gh"), re("5", "gh", "lead", "3"), re("6", "gh", "ada", "4"), re("7", "ada", "lead", "2"), re("8", "lead", "you", "1")]);
    expect(bars(s)).toEqual([["1", "lead", 0, 7, 0], ["2", "ada", 1, 6, 0], ["3", "gh", 2, 4, 0], ["4", "gh", 3, 5, 1]]);
    expect([s.answerOf.get("2")?.id, s.callOf.get("5")?.id, s.callOf.get("6")?.id]).toEqual(["7", "3", "4"]);
  });
  it("finds the latest question of that participant when a reply doesn't say which", () => {
    const s = read([m("1", "you", "ada"), m("2", "lead", "ada"), re("3", "ada", "you"), re("4", "ada", "lead")]);
    expect([s.callOf.get("3")?.id, s.callOf.get("4")?.id]).toEqual(["1", "2"]);
  });
  it("passes the question on with a handoff, and the answer may come from the other one", () => {
    const s = read([m("1", "you", "lead"), m("2", "lead", "ada", { kind: "handoff" }), re("3", "ada", "you", "1")]);
    expect(bars(s)).toEqual([["1", "lead", 0, 1, 0], ["2", "ada", 1, 2, 0]]);
    expect(s.answerOf.get("1")?.id).toBe("3");
  });
  it("keeps bars open while it runs, and tells who works from who waits", () => {
    const list = [m("1", "you", "lead"), m("2", "lead", "ada"), m("3", "lead", "gh", { status: "failed" }), m("4", "lead", "ada", { kind: "share" })];
    expect(bars(read(list, true))).toEqual([["1", "lead", 0, undefined, 0], ["2", "ada", 1, undefined, 0]]);
    expect([...read(list, true).active]).toEqual(["2"]);
    expect(bars(read(list)).map((b) => b[3])).toEqual([3, 3]);
  });
  it("holds up with broken data", () => {
    const s = read([m("1", "you", "nobody"), re("2", "gh", "lead", "gone"), m("3", "you", "lead"), m("3", "you", "ada"), re("4", "lead", "you", "3"), re("5", "lead", "you", "3")]);
    expect(s.rows.map((x) => x.id)).toEqual(["2", "3", "4", "5"]);
    expect(s.answerOf.get("3")?.id).toBe("4");
    expect(bars(s)).toEqual([["3", "lead", 1, 2, 0]]);
  });
  it("puts neighbors with the same frame in one box, and later ones in another", () => {
    const s = read([m("1", "lead", "ada", { frame: "par" }), m("2", "lead", "gh", { frame: "par" }), m("3", "you", "lead"), m("4", "lead", "ada", { frame: "par" })]);
    expect(s.frames).toEqual([{ id: "1", name: "par", from: 0, to: 1, who: ["lead", "ada", "gh"] }, { id: "4", name: "par", from: 3, to: 3, who: ["lead", "ada"] }]);
  });
});

describe("AgentSequence", () => {
  const list = [m("1", "you", "lead", { at: 0 }), m("2", "lead", "gh", { at: 5000, detail: "cart.ts", frame: "par" }), re("3", "gh", "lead", "2", { at: 6000, text: "3 matches" }), m("4", "lead", "lead", { at: NaN }), m("5", "lead", "you", { at: -5, status: "failed" })];

  it("is an ordered list whose rows say who, to whom, what and when", () => {
    render(<AgentSequence participants={people} messages={list} />);
    expect(within(screen.getByRole("list", { name: "Messages" })).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "You to Lead: Text 1, 0:00", "Lead to GitHub: Text 2, par, 0:05", "GitHub to Lead: 3 matches, reply, 0:06", "Lead to itself: Text 4", "Lead to You: Text 5, failed, 0:00",
    ]);
  });

  it("draws only the rows in view of 200, and reaches the others by keyboard", () => {
    const many = Array.from({ length: 200 }, (_, i) => m(`${i}`, "lead", "ada"));
    const { container } = render(<AgentSequence participants={people} messages={many} maxHeight={400} />);
    const rows = () => container.querySelectorAll("li");
    expect(rows().length).toBeLessThan(30);
    expect(rows()[0].getAttribute("aria-setsize")).toBe("200");
    act(() => row("0").focus());
    fireEvent.keyDown(row("0"), { key: "End" });
    expect(document.activeElement).toBe(row("199"));
    expect(rows().length).toBeLessThan(30);
    const box = container.querySelector<HTMLElement>(".ds-seq__scroll")!;
    box.scrollTop = 100 * 40;
    fireEvent.scroll(box);
    expect(row("102")).toBeTruthy();
    expect(row("40")).toBeNull();
    // The one with the focus stays, wherever the reader looks
    expect(document.activeElement).toBe(row("199"));
  });

  it("walks with the arrows as one tab stop, and opens and closes a card", () => {
    render(<AgentSequence participants={people} messages={list} onOpen={() => {}} />);
    expect(document.querySelectorAll('[data-message][tabindex="0"]')).toHaveLength(1);
    act(() => row("1").focus());
    fireEvent.keyDown(row("1"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(row("2"));
    act(() => row("2").click());
    const card = screen.getByRole("dialog", { name: "Text 2" });
    expect(card.textContent).toContain("cart.ts");
    expect(card.textContent).toMatch(/Answer3 matchesAfter1\.0s/);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(row("2"));
    act(() => row("2").click());
    act(() => row("2").click());
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => screen.getByRole("button", { name: "Lead, Plans" }).click());
    expect(screen.getByRole("dialog", { name: "Lead" }).textContent).toMatch(/Sent3 messagesReceived2 messages/);
  });

  it("asks for an answer until there is one, and says why it didn't arrive", async () => {
    const asks = [m("1", "you", "lead"), m("2", "lead", "you", { status: "waiting", kind: "question" })];
    const onApprove = vi.fn(() => Promise.reject(new Error("The run was stopped")));
    const { rerender } = render(<AgentSequence participants={people} messages={asks} status="running" onApprove={onApprove} />);
    expect(screen.getByText("Needs you")).toBeTruthy();
    act(() => row("2").click());
    await act(async () => screen.getByRole("button", { name: "Approve" }).click());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("The run was stopped"));
    expect(onApprove).toHaveBeenCalledWith(asks[1]);
    rerender(<AgentSequence participants={people} messages={[...asks, re("3", "you", "lead", "2")]} status="running" onApprove={onApprove} />);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByText("Needs you")).toBeNull();
  });

  it("runs in only messages that arrive later", () => {
    const { rerender, container } = render(<AgentSequence participants={people} messages={list} status="running" />);
    expect(container.querySelector("[data-new], .ds-wire-light")).toBeNull();
    rerender(<AgentSequence participants={people} messages={[...list, m("6", "you", "lead")]} status="running" />);
    expect(container.querySelectorAll("[data-new]")).toHaveLength(1);
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(1);
  });

  it("shows waiting and empty", () => {
    const { rerender } = render(<AgentSequence participants={[]} messages={[]} loading />);
    expect(screen.getByRole("region").getAttribute("aria-busy")).toBe("true");
    rerender(<AgentSequence participants={people} messages={[]} />);
    expect(screen.getByText(/^No messages yet/)).toBeTruthy();
  });
});
