// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beatsOf, DecisionLoop, judge, stepLoop, type DecisionLoopProps, type LoopEvent, type LoopRule, type LoopState } from "./decision-loop";

const actions = [{ id: "refund", name: "Refund" }, { id: "reply", name: "Reply" }];
const event = (id: string, amount: number, sure = 0.94, extra: Partial<LoopEvent> = {}): LoopEvent => ({ id, title: `Event ${id}`, text: `Text of ${id}`, fields: [{ label: "Amount", value: String(amount) }], decision: { choice: "refund", scores: { refund: sure, reply: 1 - sure } }, ...extra });
const amount = (e: LoopEvent) => Number(e.fields![0].value);
const rules: LoopRule[] = [{ id: "small", code: "amount <= 50", why: "Bigger refunds go to a person", test: (e) => amount(e) <= 50 }, { id: "some", code: "amount > 0", test: (e) => amount(e) > 0 }];
const events = [event("small", 38, 0.94, { outcome: "right" }), event("big", 240, 0.91, { outcome: "wrong" }), event("vague", 10, 0.6)];
const base: DecisionLoopProps = { events, actions, rules, model: { id: "m", name: "Triage" }, person: { name: "Ada Lind" } };
const card = (id: string) => document.querySelector<HTMLElement>(`[data-node="${id}"]`)!;
const marks = () => within(card("rules")).getAllByRole("img").map((g) => g.getAttribute("aria-label"));
const step = () => fireEvent.click(screen.getByRole("button", { name: /^(Next step|Next event|Again)$/ }));

describe("judging", () => {
  it("lets the first rule that doesn't hold decide, and asks none after it", () => {
    const later = vi.fn(() => true);
    const v = judge(events[1], actions, [rules[0], { id: "x", code: "x", test: later }], 0.85);
    expect(v).toMatchObject({ held: [true, false, undefined], stop: { code: "amount <= 50" }, to: null });
    expect(later).not.toHaveBeenCalled();
    expect(judge(events[0], actions, rules, 0.85)).toEqual({ held: [true, true, true], to: "refund" });
    expect(judge(events[2], actions, rules, 0.85)).toMatchObject({ held: [false, undefined, undefined], stop: { why: "It is only 60% sure" } });
  });
  it("sends what it can't judge to the person", () => {
    expect(judge(events[0], actions, [{ id: "t", code: "boom", test: () => { throw new Error("no"); } }], 0.5)).toMatchObject({ held: [true, false], to: null });
    expect(judge(event("odd", 1, 0.9, { decision: { choice: "fly", scores: { fly: 0.9 } } }), actions, [], 0.5)).toMatchObject({ stop: { code: "fly" }, to: null });
  });
  it("has a beat for each rule that was asked", () => {
    expect(beatsOf(judge(events[0], actions, rules, 0.85))).toEqual(["arrive", "decide", "check", "check", "check", "route", "done"]);
    expect(beatsOf(judge(events[2], actions, rules, 0.85))).toEqual(["arrive", "decide", "check", "route", "done"]);
  });
  it("walks through all events and starts over", () => {
    const verdict = (e: LoopEvent) => judge(e, actions, rules, 0.85);
    let s: LoopState = { id: "small", beat: 0, turn: 0 };
    const seen: string[] = [];
    for (let i = 0; i < 19; i++) { seen.push(`${s.id} ${s.beat}`); s = stepLoop(s, events, verdict); }
    expect(seen).toContain("vague 4");
    expect(s).toEqual({ id: "small", beat: 1, turn: 3 });
  });
});

/** Everything a person can see, without the button that differs between playing and standing still */
const seen = () => document.querySelector(".ds-dloop__canvas")!.textContent;

it("reaches the same end stepped by hand and played", () => {
  vi.useFakeTimers();
  const ends: Record<string, (string | null)[]> = { hand: [], played: [] };
  const hand = render(<DecisionLoop {...base} />);
  for (const [i, e] of events.entries()) {
    const beats = beatsOf(judge(e, actions, rules, 0.85)).length;
    for (let b = i ? 0 : 1; b < beats; b++) step();
    ends.hand.push(seen());
  }
  hand.unmount();
  render(<DecisionLoop {...base} interval={2_000} />);
  const at = () => screen.queryByText(/^Event \d of 3$/)!.textContent;
  for (let i = 0; i < 1_200 && ends.played.length < 3; i++) {
    act(() => void vi.advanceTimersByTime(200));
    if (/Next event|Again/.test(document.querySelector(".ds-dloop__play")!.textContent!) && at() === `Event ${ends.played.length + 1} of 3`) ends.played.push(seen());
  }
  expect(ends.played).toEqual(ends.hand);
  expect(new Set(ends.hand).size).toBe(3);
  vi.useRealTimers();
});

it("shows one thing after the other", () => {
  render(<DecisionLoop {...base} />);
  expect(card("model").textContent).toContain("Reads the event");
  expect(marks()).toEqual(["Still to check", "Still to check", "Still to check"]);
  step();
  expect(card("model").textContent).toContain("Picks “Refund”");
  expect(card("model").textContent).toContain("94%");
  step();
  expect(marks()).toEqual(["Holds", "Still to check", "Still to check"]);
  step(); step();
  expect(card("to refund").textContent).not.toContain("Goes here");
  step();
  expect(card("to refund").textContent).toContain("Goes here");
  expect(card("model").textContent).toContain("None judged yet");
  step();
  expect(card("model").textContent).toContain("Right in 1 of 1");
});

it("names the rule that stopped it at the exit, and leaves the later ones unchecked", () => {
  render(<DecisionLoop {...base} events={[events[1]]} autoPlay={false} />);
  expect(card("person").textContent).toContain("Stopped by amount <= 50. Bigger refunds go to a person");
  expect(card("person").textContent).toContain("Needs you");
  expect(card("to refund").textContent).not.toContain("Goes here");
  expect(marks()).toEqual(["Holds", "Doesn't hold", "Not checked"]);
});

it("judges anew when the threshold moves", () => {
  const onThresholdChange = vi.fn();
  render(<DecisionLoop {...base} events={[events[2]]} defaultThreshold={0.65} autoPlay={false} onThresholdChange={onThresholdChange} />);
  expect(card("person").textContent).toContain("Stopped by sure >= 65%");
  const field = screen.getByRole("spinbutton", { name: "How sure the model has to be" });
  fireEvent.keyDown(field, { key: "ArrowDown" });
  expect(onThresholdChange).toHaveBeenLastCalledWith(0.6);
  expect(card("to refund").textContent).toContain("Goes here");
});

it("stands still after a step by hand", () => {
  vi.useFakeTimers();
  render(<DecisionLoop {...base} />);
  step();
  act(() => void vi.advanceTimersByTime(10_000));
  expect(marks()[0]).toBe("Still to check");
  expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
  vi.useRealTimers();
});

it("opens the whole event, is empty, loads, and announces only ends", () => {
  vi.useFakeTimers();
  const { container, rerender } = render(<DecisionLoop {...base} events={[]} autoPlay={false} />);
  expect(screen.getByText(/No events yet/)).toBeTruthy();
  rerender(<DecisionLoop {...base} events={[]} autoPlay={false} loading />);
  expect(card("event")).toBeTruthy();
  rerender(<DecisionLoop {...base} autoPlay={false} />);
  act(() => void vi.advanceTimersByTime(1_000));
  expect(container.querySelector("[role=status]")!.textContent).toBe("Event small: Refund, 94% sure. Goes to Refund");
  fireEvent.click(card("event"));
  expect(screen.getByRole("dialog", { name: "Event small" }).textContent).toContain("Text of small");
  vi.useRealTimers();
});

describe("in a wide place", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);
  it("writes on the way back what came of it", () => {
    render(<DecisionLoop {...base} events={[events[1]]} />);
    const label = () => document.querySelector(".ds-wirelabel")!;
    expect(label().textContent).toBe("Learns from it");
    for (let i = 0; i < 5; i++) step();
    expect([label().textContent, label().getAttribute("data-tone")]).toEqual(["It was wrong", "failed"]);
  });
});
