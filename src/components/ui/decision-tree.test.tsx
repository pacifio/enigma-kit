// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DecisionTree, optionsAlong, type TreeDecision } from "./decision-tree";

const decision: TreeDecision = {
  id: "dupes", agent: "Billing agent", question: "Three customers pay twice. What now?",
  options: [
    { id: "cancel", title: "Cancel the newer ones", risk: "low", effects: ["Sends 3 emails"], followUp: { question: "And the money?", options: [{ id: "credit", title: "Keep it as credit" }, { id: "back", title: "Pay it back", risk: "medium" }] } },
    { id: "both", title: "Cancel both", risk: "high" },
    { id: "ask", title: "Ask them", suggested: true },
  ],
};
const item = (name: string) => screen.getByRole("treeitem", { name: new RegExp(`^${name}`) });
const names = () => screen.getAllByRole("treeitem").map((t) => t.querySelector(".ds-node__name")!.textContent);
const settle = () => act(async () => {});
/** A native button turns Enter into a click unless the keydown was stopped */
const press = (el: HTMLElement, init = {}) => void (fireEvent.keyDown(el, { key: "Enter", ...init }) && fireEvent.click(el));

it("finds the options along a path, as far as they exist", () => {
  expect(optionsAlong(decision.options, ["cancel", "back"]).map((o) => o.id)).toEqual(["cancel", "back"]);
  expect(optionsAlong(decision.options, ["cancel", "gone"]).map((o) => o.id)).toEqual(["cancel"]);
});

it("chooses with arrows and Enter, starting at the suggestion", async () => {
  const onChoose = vi.fn();
  render(<DecisionTree decision={decision} onChoose={onChoose} />);
  expect(screen.getAllByRole("treeitem").filter((t) => t.tabIndex === 0)).toEqual([item("Ask them")]);
  item("Ask them").focus();
  fireEvent.keyDown(item("Ask them"), { key: "ArrowUp" });
  expect(document.activeElement).toBe(item("Cancel both"));
  press(item("Cancel both"));
  await settle();
  expect(onChoose.mock.calls).toEqual([[{ path: ["both"] }]]);
  expect(item("Cancel both").getAttribute("aria-selected")).toBe("true");
  expect(screen.getByText("You chose “Cancel both”")).toBeTruthy();
  expect(document.activeElement).toBe(item("Cancel both"));
});

it("opens a follow-up only on its branch, and closes it with another one", async () => {
  const onChoose = vi.fn();
  render(<DecisionTree decision={decision} onChoose={onChoose} />);
  const first = ["Cancel the newer ones", "Cancel both", "Ask them"];
  expect(names()).toEqual(first);
  expect(item("Cancel the newer ones").getAttribute("aria-expanded")).toBe("false");
  expect(item("Cancel both").hasAttribute("aria-expanded")).toBe(false);
  item("Cancel the newer ones").focus();
  press(item("Cancel the newer ones"));
  expect(names()).toEqual([first[0], "Keep it as credit", "Pay it back", first[1], first[2]]);
  expect(onChoose).not.toHaveBeenCalled();
  expect(within(screen.getByRole("group", { name: "And the money?" })).getAllByRole("treeitem").map((t) => t.getAttribute("aria-level"))).toEqual(["2", "2"]);
  // Opening is not choosing: left closes it again, right opens it and goes in
  fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
  expect(names()).toEqual(first);
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  expect(document.activeElement).toBe(item("Keep it as credit"));
  press(item("Pay it back"));
  await settle();
  expect(onChoose.mock.calls).toEqual([[{ path: ["cancel", "back"] }]]);
  expect(screen.getByText("You chose “Cancel the newer ones”, then “Pay it back”")).toBeTruthy();
});

it("drops the follow-up when another branch is taken", async () => {
  render(<DecisionTree decision={decision} />);
  fireEvent.click(item("Cancel the newer ones"));
  fireEvent.click(item("Cancel both"));
  await settle();
  expect(screen.queryByText("And the money?")).toBeNull();
});

it("ignores a key held down", () => {
  const onChoose = vi.fn();
  render(<DecisionTree decision={decision} onChoose={onChoose} />);
  press(item("Cancel both"), { repeat: true });
  expect(onChoose).not.toHaveBeenCalled();
});

it("sends once, shows that it does, and stays open when it fails", async () => {
  let fail = (_: Error) => {};
  const onChoose = vi.fn(() => new Promise((_, no) => (fail = no)));
  render(<DecisionTree decision={decision} onChoose={onChoose} />);
  fireEvent.click(item("Cancel both"));
  fireEvent.click(item("Ask them"));
  expect(onChoose).toHaveBeenCalledTimes(1);
  expect(item("Cancel both").getAttribute("aria-busy")).toBe("true");
  await act(async () => fail(new Error("Billing is down")));
  expect(screen.getByRole("alert").textContent).toBe("Billing is down");
  expect(screen.getByText("Needs you")).toBeTruthy();
  fireEvent.click(item("Ask them"));
  expect(onChoose).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("takes an instruction with Enter, a new line with Shift, and nothing empty", async () => {
  const onChoose = vi.fn();
  render(<DecisionTree decision={decision} onChoose={onChoose} />);
  const field = screen.getByRole("textbox", { name: "Your own instruction" });
  fireEvent.change(field, { target: { value: "  " } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  fireEvent.change(field, { target: { value: "Ask me on Monday " } });
  fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
  expect(onChoose).not.toHaveBeenCalled();
  field.focus();
  fireEvent.keyDown(field, { key: "Enter" });
  await settle();
  expect(onChoose.mock.calls).toEqual([[{ text: "Ask me on Monday" }]]);
  expect(screen.getByText("Ask me on Monday")).toBeTruthy();
  // The field is gone, so the focus goes to the title
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Decision" }));
});

it("is locked once answered, and leaves a controlled answer to its owner", async () => {
  const onChoose = vi.fn();
  const { rerender } = render(<DecisionTree decision={decision} answer={{ path: ["both"] }} onChoose={onChoose} />);
  fireEvent.click(item("Ask them"));
  expect(onChoose).not.toHaveBeenCalled();
  expect(screen.queryByRole("textbox")).toBeNull();
  rerender(<DecisionTree decision={decision} answer={null} onChoose={onChoose} />);
  fireEvent.click(item("Ask them"));
  await settle();
  expect(onChoose).toHaveBeenCalledTimes(1);
  expect(item("Ask them").getAttribute("aria-selected")).toBe("false");
});

it("starts over with the next decision and keeps the focus", async () => {
  const { rerender } = render(<DecisionTree decision={decision} />);
  item("Cancel both").focus();
  fireEvent.click(item("Cancel both"));
  await settle();
  rerender(<DecisionTree decision={{ id: "next", question: "Go on?", options: [{ id: "yes", title: "Yes" }] }} />);
  expect(screen.queryByText(/You chose/)).toBeNull();
  expect(names()).toEqual(["Yes"]);
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Decision" }));
});

it("cuts too many ways, but never the suggestion", () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ id: `${i}`, title: `Way ${i}`, suggested: i === 7 }));
  render(<DecisionTree decision={{ id: "m", question: "Which?", options: many }} />);
  expect(names()).toEqual(["Way 0", "Way 1", "Way 2", "Way 3", "Way 7"]);
  fireEvent.click(screen.getByRole("button", { name: "4 more" }));
  expect(names()).toHaveLength(9);
});

it("shows none and none yet", () => {
  const { container, rerender } = render(<DecisionTree />);
  expect(screen.getByText(/Nothing to decide/)).toBeTruthy();
  rerender(<DecisionTree loading />);
  expect(container.querySelectorAll(".ds-node")).toHaveLength(4);
  expect(screen.queryByRole("treeitem")).toBeNull();
});

describe("in a wide place", () => {
  let width = 760;
  beforeEach(() => {
    width = 760;
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  });
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

  it("wires question, ways and own words, lights the path, and runs one light when answered", async () => {
    const { container } = render(<DecisionTree decision={decision} />);
    expect(container.querySelectorAll(".ds-wire")).toHaveLength(4);
    fireEvent.click(item("Cancel the newer ones"));
    expect(container.querySelectorAll(".ds-wire")).toHaveLength(6);
    expect(container.querySelector(".ds-wire-light")).toBeNull();
    fireEvent.click(item("Pay it back"));
    await settle();
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(1);
  });

  it("is a list from the start if the follow-up would not fit", () => {
    width = 640;
    const { container, rerender } = render(<DecisionTree decision={decision} />);
    expect(container.querySelector("[data-wide]")).toBeNull();
    rerender(<DecisionTree decision={{ ...decision, options: decision.options.slice(1) }} />);
    expect(container.querySelector("[data-wide]")).toBeTruthy();
  });
});
