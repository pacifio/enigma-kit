// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeedbackMemory, rulesInSight, type FeedbackMemoryProps, type MemoryFeedback, type MemoryRule } from "./feedback-memory";

const NOW = 1_000_000_000;
const agent = { id: "w", name: "Writer" };
const feedback: MemoryFeedback[] = [
  { id: "a", text: "Use the first name", author: "Mira Sandoval", source: "Inbox", at: NOW - 3_600_000, rule: "name" },
  { id: "b", text: "Too long", author: "Jonas Weber", at: NOW - 60_000, rule: "short" },
  { id: "c", text: "Fits no phone", rule: "short" },
  { id: "d", text: "Answer in Portuguese" },
];
const rules: MemoryRule[] = [{ id: "name", text: "Greet by first name", topic: "Tone", used: 41, state: "kept" }, { id: "short", text: "Under 120 words", state: "new" }];
const show = (props: Partial<FeedbackMemoryProps> = {}) => <FeedbackMemory agent={agent} now={NOW} feedback={feedback} rules={rules} {...props} />;
const rule = (name: string) => screen.getByRole("group", { name });
const said = (text: string) => screen.getAllByText(text).map((e) => e.closest<HTMLElement>(".ds-node")).find((n) => n?.dataset.node?.startsWith("said"))!;
const settle = () => act(async () => {});

it("marks a new rule as not in use, and only that one asks", () => {
  render(show({ onKeep: () => {}, onForget: () => {} }));
  expect(within(rule("Under 120 words")).getByText("Not in use yet")).toBeTruthy();
  expect(within(rule("Under 120 words")).getByRole("button", { name: "Keep" })).toBeTruthy();
  expect(within(rule("Greet by first name")).queryByText("Not in use yet")).toBeNull();
  expect(within(rule("Greet by first name")).queryByRole("button", { name: "Keep" })).toBeNull();
  expect(rule("Greet by first name").textContent).toContain("Used 41×");
  expect(document.querySelector(".ds-diagram__sum")!.textContent).toBe("1 rule in use, 1 new one waits for you");
});

it("hands a rule over to be kept, says when that fails, and puts the focus somewhere", async () => {
  const onKeep = vi.fn().mockRejectedValueOnce(new Error("Admins only")).mockResolvedValueOnce(undefined);
  const { rerender } = render(show({ onKeep, onForget: () => {} }));
  const keep = () => within(rule("Under 120 words")).getByRole("button", { name: "Keep" });
  fireEvent.click(keep());
  await settle();
  expect(onKeep).toHaveBeenLastCalledWith("short");
  expect(within(rule("Under 120 words")).getByRole("alert").textContent).toBe("Admins only");
  expect(within(rule("Under 120 words")).getByText("Not in use yet")).toBeTruthy();
  keep().focus();
  fireEvent.click(keep());
  rerender(show({ onKeep, onForget: () => {}, rules: rules.map((r) => ({ ...r, state: "kept" })) }));
  await settle();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByText("Not in use yet")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Feedback memory" }));
});

it("keeps what people said when its rule is forgotten", async () => {
  const onForget = vi.fn();
  const { rerender } = render(show({ onForget }));
  fireEvent.click(within(rule("Under 120 words")).getByRole("button", { name: "Forget" }));
  await settle();
  expect(onForget).toHaveBeenCalledWith("short");
  rerender(show({ onForget, rules: rules.slice(0, 1) }));
  expect(screen.queryByRole("group", { name: "Under 120 words" })).toBeNull();
  expect(said("Too long").textContent).toContain("Not kept as a rule");
  expect(said("Fits no phone").textContent).toContain("Not kept as a rule");
  expect(said("Answer in Portuguese").textContent).toContain("Writer still learns from this");
});

it("leads from a rule to every word behind it, also the folded ones", async () => {
  render(show({ limit: 2 }));
  expect(screen.queryByText("Use the first name")).toBeNull();
  const from = within(rule("Greet by first name")).getByRole("button", { name: "1 correction" });
  fireEvent.click(from);
  expect(within(screen.getByRole("dialog")).getByText("Use the first name")).toBeTruthy();
  expect(within(screen.getByRole("dialog")).getByText("Mira Sandoval, Inbox")).toBeTruthy();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await settle();
  expect(screen.queryByRole("dialog")).toBeNull();
  // And brings them back into the list
  fireEvent.click(screen.getByRole("button", { name: "2 earlier" }));
  expect(said("Use the first name")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /earlier/ })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Feedback memory" }));
});

it("never folds a rule that waits or that belongs to what is in sight", () => {
  const list: MemoryRule[] = [{ id: "0", text: "", state: "new" }, ...["1", "2", "3", "4"].map((id): MemoryRule => ({ id, text: "", state: "kept" }))];
  expect(rulesInSight(list, [], 2).map((r) => r.id)).toEqual(["0", "4"]);
  expect(rulesInSight(list, [{ id: "f", text: "", rule: "1" }], 2).map((r) => r.id)).toEqual(["0", "1"]);
  render(show({ feedback: [], rules: list.map((r) => ({ ...r, text: `Rule ${r.id}` })), limit: 2 }));
  fireEvent.click(screen.getByRole("button", { name: "3 more rules" }));
  expect(screen.getAllByRole("group")).toHaveLength(5);
});

it("says what each correction became where there are no wires", () => {
  render(show());
  expect(said("Too long").querySelector(".ds-memory__became")!.textContent).toBe("Became: Under 120 words");
});

it("has words for nothing and an outline for loading", () => {
  const { container, rerender } = render(show({ feedback: [], rules: [] }));
  expect(screen.getByText(/No corrections yet/)).toBeTruthy();
  rerender(show({ feedback: [], rules: [], loading: true }));
  expect(screen.queryByText(/No corrections yet/)).toBeNull();
  expect(container.querySelectorAll(".ds-node")).toHaveLength(6);
});

describe("in a wide place", () => {
  beforeEach(() => void Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);
  const near = () => [...document.querySelectorAll<HTMLElement>("[data-near]")].map((n) => n.dataset.node).sort();
  const lit = () => [...document.querySelectorAll<SVGElement>(".ds-wire")].filter((w) => w.style.color === "var(--ds-wire-active)").length;

  it("lights the corrections of a rule, for the pointer and for the keyboard", () => {
    render(show());
    expect(document.querySelectorAll(".ds-wire")).toHaveLength(3);
    fireEvent.pointerEnter(rule("Under 120 words"));
    expect(near()).toEqual(["rule short", "said b", "said c"]);
    expect(lit()).toBe(2);
    fireEvent.pointerLeave(rule("Under 120 words"));
    expect(near()).toEqual([]);
    act(() => within(rule("Greet by first name")).getByRole("button").focus());
    expect(near()).toEqual(["rule name", "said a"]);
  });

  it("ties folded corrections to their rules through the count", () => {
    render(show({ limit: 2 }));
    act(() => screen.getByRole("button", { name: "2 earlier" }).focus());
    expect(near()).toEqual(["earlier", "rule name", "rule short"]);
  });

  it("draws the wire of a new rule dashed, and runs a light when a correction becomes a rule", () => {
    const { container, rerender } = render(show());
    expect([...container.querySelectorAll(".ds-wire > path:first-child")].filter((w) => w.hasAttribute("stroke-dasharray"))).toHaveLength(2);
    expect(container.querySelector(".ds-wire-light")).toBeNull();
    rerender(show({ feedback: feedback.map((f) => (f.id === "d" ? { ...f, rule: "name" } : f)) }));
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(1);
  });
});
