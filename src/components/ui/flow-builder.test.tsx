// @vitest-environment jsdom
import { useState } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { canMove, editItem, FlowBuilder, flowItems, fromTemplate, insertStep, moveStep, placeSteps, readFlow, readRun, removeStep, stepAway, type FlowStep } from "./flow-builder";

const step = (id: string): FlowStep => ({ id, kind: "action", title: id.toUpperCase() });
const flow: FlowStep[] = [
  { ...step("t"), kind: "trigger" }, step("a"),
  { ...step("f"), kind: "branch", paths: [{ id: "yes", label: "Yes", steps: [step("b"), step("c")] }, { id: "no", label: "No", steps: [step("d")] }] },
];
/** "t a f(yes: b c | no: d)" */
const text = (steps: FlowStep[]): string => steps.map((s) => s.id + (s.paths ? `(${s.paths.map((p) => `${p.id}: ${text(p.steps)}`).join(" | ")})` : "")).join(" ");

describe("the tree", () => {
  it("inserts on every line, and a branch takes what follows into its first path", () => {
    expect(text(insertStep(flow, { path: "yes", index: 1 }, step("x")))).toBe("t a f(yes: b x c | no: d)");
    expect(text(insertStep(flow, { path: null, index: 2 }, step("x")))).toBe("t a x f(yes: b c | no: d)");
    const fork = fromTemplate(flow, { kind: "branch", title: "Fork", paths: ["One", "Two"] });
    expect(text(insertStep(flow, { path: "yes", index: 1 }, fork))).toBe("t a f(yes: b branch-1(branch-1-path-1: c | branch-1-path-2: ) | no: d)");
    expect(text(flow)).toBe("t a f(yes: b c | no: d)");
  });
  it("removes, hands the first path of a branch back up, and keeps the trigger", () => {
    expect(text(removeStep(flow, "c"))).toBe("t a f(yes: b | no: d)");
    expect(text(removeStep(flow, "f"))).toBe("t a b c");
    expect(removeStep(flow, "t")).toBe(flow);
    expect(removeStep([flow[0]], "t")).toEqual([]);
  });
  it("moves within a list and between paths, but not into itself, to where it is, or above the trigger", () => {
    expect(text(moveStep(flow, "b", { path: "yes", index: 2 }))).toBe("t a f(yes: c b | no: d)");
    expect(text(moveStep(flow, "c", { path: "no", index: 0 }))).toBe("t a f(yes: b | no: c d)");
    expect(text(moveStep(flow, "f", { path: null, index: 1 }))).toBe("t f(yes: b c a | no: d)");
    for (const [id, path, index] of [["f", "yes", 0], ["a", null, 1], ["a", null, 2], ["a", null, 0], ["t", "no", 0]] as const) {
      expect(canMove(flow, id, { path, index }), `${id} to ${path} ${index}`).toBe(false);
      expect(moveStep(flow, id, { path, index })).toBe(flow);
    }
  });
  it("goes into a path and back out of it one step at a time", () => {
    const into = moveStep(flow, "a", stepAway(flow, "a", 1)!);
    expect(text(into)).toBe("t f(yes: a b c | no: d)");
    expect(text(moveStep(into, "a", stepAway(into, "a", -1)!))).toBe(text(flow));
    expect(stepAway(flow, "a", -1)).toBeNull();
    expect(stepAway(flow, "d", 1)).toBeNull();
  });
  it("puts odd data right: ids that repeat, and steps after a branch", () => {
    expect(text(readFlow([...flow, step("a"), step("z")]))).toBe("t a f(yes: b c z | no: d)");
  });
  it("knows which way a run took", () => {
    const run = readRun(flow, { t: "done", a: "done", f: "done", d: "running" });
    expect([run.get("yes"), run.get("b"), run.get("c"), run.get("no"), run.get("d")]).toEqual(["skipped", "skipped", "skipped", "done", "running"]);
    expect(readRun(flow, { t: "done", yes: "skipped" }).get("b")).toBe("skipped");
    expect(readRun(flow, { t: "done", a: "running" }).get("b")).toBe("idle");
  });
  it("places every step without overlap", () => {
    const { boxes, width } = placeSteps(flow);
    const all = [...boxes.values()];
    expect(boxes.size).toBe(flowItems(flow).length + 2);
    all.forEach((a, i) => { expect(a.x + a.width).toBeLessThanOrEqual(width); all.slice(i + 1).forEach((b) => expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false)); });
  });
});

const node = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}(,|$)`) });
const order = () => [...document.querySelectorAll("[data-node]")].map((n) => n.getAttribute("data-node")!.split(" ")[1]).join(" ");
const all = "t a f yes b c no d";
const undo = () => fireEvent.keyDown(document.activeElement!, { key: "z", metaKey: true });
const choose = (button: string, item: string | RegExp) => { fireEvent.click(screen.getByRole("button", { name: button })); fireEvent.click(screen.getByRole("menuitem", { name: item })); };

describe("the component", () => {
  it("undoes insert, delete, move and rename, one after the other, and does them again", () => {
    const onStepsChange = vi.fn();
    render(<FlowBuilder defaultSteps={flow} onStepsChange={onStepsChange} />);
    const seen = [order()];
    choose("Add a step after A", /^Wait/);
    expect(document.activeElement).toBe(node("Wait"));
    seen.push(order());
    act(() => node("C").focus());
    fireEvent.keyDown(node("C"), { key: "Backspace" });
    expect(document.activeElement).toBe(node("B"));
    seen.push(order());
    fireEvent.keyDown(node("B"), { key: "ArrowUp", altKey: true });
    expect(document.activeElement).toBe(node("B"));
    seen.push(order());
    fireEvent.keyDown(node("B"), { key: "F2" });
    const field = screen.getByRole("textbox", { name: "Name of B" });
    fireEvent.change(field, { target: { value: "Better" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(document.activeElement).toBe(node("Better"));
    expect(seen).toEqual([all, "t a wait-1 f yes b c no d", "t a wait-1 f yes b no d", "t a wait-1 b f yes no d"]);
    undo();
    expect(node("B")).toBeTruthy();
    for (const was of seen.slice(0, -1).reverse()) { undo(); expect(order()).toBe(was); }
    expect(onStepsChange.mock.lastCall![0]).toEqual(flow);
    expect(screen.getByRole("button", { name: "Undo" })).toHaveProperty("disabled", true);
    for (const next of seen.slice(1)) { fireEvent.click(screen.getByRole("button", { name: /^Redo/ })); expect(order()).toBe(next); }
  });
  it("hands the focus on when there is nothing left to undo", () => {
    render(<FlowBuilder defaultSteps={flow} />);
    fireEvent.keyDown(node("B"), { key: "Delete" });
    const button = screen.getByRole("button", { name: "Undo: delete B" });
    act(() => button.focus());
    fireEvent.click(button);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Redo: delete B" }));
  });
  it("is built from nothing with the keyboard alone", () => {
    render(<FlowBuilder />);
    // Buttons and menus answer to Enter by themselves; a click is what Enter does
    choose("Add a trigger", /^On a schedule/);
    expect(document.activeElement).toBe(node("On a schedule"));
    choose("Add a step after On a schedule", /^If/);
    choose("Add a step at the start of No", /^Ask an agent/);
    expect(node("Ask an agent").getAttribute("aria-label")).toContain("in No");
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(node("On a schedule"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(node("If / else"));
    // Step, its actions and its + are the only stops
    expect([...document.querySelectorAll<HTMLElement>("ol button")].filter((b) => b.tabIndex === 0).map((b) => b.getAttribute("aria-label"))).toEqual([expect.stringMatching(/^If/), "Actions for If / else"]);
  });
  it("moves a step to any place with the arrow keys, and Escape puts it back", () => {
    render(<FlowBuilder defaultSteps={flow} />);
    choose("Actions for B", "Move to …");
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Move B after C");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Move B at the start of No");
    fireEvent.click(document.activeElement!);
    expect(order()).toBe("t a f yes c no b d");
    expect(document.activeElement).toBe(node("B"));
    choose("Actions for B", "Move to …");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(order()).toBe("t a f yes c no b d");
    expect(document.activeElement).toBe(node("B"));
    expect(screen.queryByRole("button", { name: /^Move B/ })).toBeNull();
    // Without a keyboard: Cancel, or the step itself
    for (const button of ["Cancel", /^B,?/]) {
      choose("Actions for B", "Move to …");
      expect(screen.getByText("Pick a place for B")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: button }));
      expect(screen.queryByText("Pick a place for B")).toBeNull();
    }
    expect(order()).toBe("t a f yes c no b d");
  });
  it("adds and removes paths, and writes a condition as a sentence", () => {
    const onStepsChange = vi.fn();
    render(<FlowBuilder defaultSteps={flow} onStepsChange={onStepsChange} fields={[{ id: "size", label: "Company size", ops: ["is over", "is under"], values: ["50", "200"] }]} />);
    choose("Actions for F", "Add a path");
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Name of path Path 3" }), { key: "Escape" });
    fireEvent.click(node("Path Path 3"));
    const box = within(screen.getByRole("dialog", { name: "Path 3" }));
    fireEvent.click(box.getByRole("button", { name: "Add a condition" }));
    fireEvent.click(box.getByRole("button", { name: "Value: 50" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "200" }));
    expect(onStepsChange.mock.lastCall![0][2].paths[2]).toMatchObject({ label: "Path 3", when: { field: "size", op: "is over", value: "200" } });
    expect(node("Path Path 3").getAttribute("aria-label")).toContain("if Company size is over 200");
    fireEvent.click(box.getByRole("button", { name: "Delete path" }));
    expect(order()).toBe(all);
  });
  it("shows the way a run took, and can't be edited while it runs", () => {
    const onStop = vi.fn();
    const { rerender } = render(<FlowBuilder defaultSteps={flow} status={{ t: "done", a: "done", f: "done", d: "running" }} onStop={onStop} />);
    expect(node("B").getAttribute("aria-label")).toContain("Skipped");
    expect(screen.queryByRole("button", { name: /^(Add a step|Actions)/ })).toBeNull();
    fireEvent.keyDown(node("D"), { key: "Backspace" });
    expect(order()).toBe(all);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onStop).toHaveBeenCalledTimes(1);
    rerender(<FlowBuilder defaultSteps={flow} status={{ t: "done", a: "failed" }} errors={{ a: "No access" }} />);
    expect(screen.getAllByText("Test failed at A").length).toBeGreaterThan(0);
    expect(node("A").getAttribute("aria-label")).toContain("Failed, No access");
  });
  it("says why a test didn't start", async () => {
    render(<FlowBuilder defaultSteps={flow} onRun={() => Promise.reject(new Error("No test data"))} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Run test" })); });
    expect(screen.getByRole("alert").textContent).toBe("No test data");
  });
  it("only shows a flow it may not change, and drops undo when somebody else changed it", () => {
    const { rerender } = render(<FlowBuilder steps={flow} />);
    fireEvent.keyDown(node("B"), { key: "Backspace" });
    expect(order()).toBe(all);
    expect(screen.queryByRole("button", { name: /^(Add|Actions|Undo)/ })).toBeNull();
    let outside: (s: FlowStep[]) => void = () => {};
    function App() { const [s, set] = useState(flow); outside = set; return <FlowBuilder steps={s} onStepsChange={(n) => set(structuredClone(n))} />; }
    rerender(<App />);
    fireEvent.keyDown(node("C"), { key: "Delete" });
    expect(screen.getByRole("button", { name: "Undo: delete C" })).toBeTruthy();
    act(() => outside(editItem(flow, "a", { title: "New" })));
    expect(screen.queryByRole("button", { name: /^Undo/ })).toBeNull();
  });
  it("selects, tells which, and Escape clears it", () => {
    const onSelectedChange = vi.fn();
    render(<FlowBuilder defaultSteps={flow} onSelectedChange={onSelectedChange} />);
    fireEvent.click(node("B"));
    expect(node("B").getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(node("B"), { key: "Escape" });
    expect(onSelectedChange.mock.calls).toEqual([["b"], [null]]);
  });
});
