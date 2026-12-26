// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DecisionPipeline, perRow, totalOf, type PipelineEnd, type PipelineStep } from "./decision-pipeline";

const input = { id: "r1", title: "Charged twice", text: "Two charges", source: "Mail" };
const step = (id: string, extra: Partial<PipelineStep> = {}): PipelineStep => ({ id, name: id[0].toUpperCase() + id.slice(1), status: "done", ask: `${id}?`, time: 400, cost: 0.002, ...extra });
const steps = [step("extract", { values: [{ name: "amount", value: "$38" }, { name: "order number" }] }), step("route", { values: [{ name: "to", value: "refund", confidence: 0.94 }] })];
const tool: PipelineEnd = { kind: "tool", name: "Payments", label: "Refund $38", status: "done" };
const person: PipelineEnd = { kind: "person", name: "Ada Lind", label: "Decides", status: "done" };
const card = (id: string) => document.querySelector<HTMLElement>(`[data-node="${id}"]`)!;

it("breaks into rows where the width ends", () => {
  expect([perRow(3, 760), perRow(9, 760), perRow(9, 1040), perRow(4, 100)]).toEqual([3, 3, 4, 1]);
});

it("adds up what ran, and knows what it doesn't know", () => {
  expect(totalOf([step("a"), step("b", { cost: undefined }), step("c", { status: "queued" })])).toEqual({ calls: 2, time: 800, cost: 0.002, unpriced: 1 });
});

it("writes every value out between the cards, and asks for the missing one", () => {
  const long = "a value ".repeat(40).trim();
  render(<DecisionPipeline input={input} steps={[...steps, step("last", { values: [{ name: "claim", value: long }] })]} end={tool} />);
  const values = [...document.querySelectorAll(".ds-pipeline__values > span")];
  expect(values.map((v) => v.textContent)).toEqual(["amount $38", "order number asks for it", "to refund 94% sure", `claim ${long}`]);
  expect(values.map((v) => v.hasAttribute("data-missing"))).toEqual([false, true, false, false]);
  // In the page itself, not in a title or a popup
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("shows a person at the end as a person", () => {
  const { rerender } = render(<DecisionPipeline input={input} steps={steps} end={tool} />);
  expect(card("end").querySelector(".ui-avtc")).toBeNull();
  expect(card("end").querySelector(".ds-node__name")!.textContent).toBe("Refund $38");
  rerender(<DecisionPipeline input={input} steps={steps} end={person} />);
  expect(card("end").querySelector(".ui-avtc")).toBeTruthy();
  expect(card("end").querySelector(".ds-node__name")!.textContent).toBe("Ada Lind");
  expect(card("end").textContent).toContain("A person");
});

it("has time and cost at each foot, and the totals once", () => {
  render(<DecisionPipeline input={input} steps={[...steps, step("free", { cost: undefined })]} />);
  expect(card("extract").textContent).toContain("400ms");
  expect(card("extract").textContent).toContain("$0.002");
  expect(card("free").textContent).toContain("–");
  expect(document.querySelector(".ds-diagram__end")!.textContent).toBe("All calls took 1.2sand cost $0.004");
  expect(screen.getByText("3 calls, cost unknown for 1")).toBeTruthy();
});

it("says where it stands", () => {
  const { rerender } = render(<DecisionPipeline input={input} steps={[steps[0], step("route", { status: "running" })]} />);
  expect(screen.getByText("At step 2 of 2")).toBeTruthy();
  rerender(<DecisionPipeline input={input} steps={[steps[0], step("route", { status: "failed", error: "No answer" })]} />);
  expect(screen.getByText("Failed at step 2 of 2")).toBeTruthy();
  expect(card("route").textContent).toContain("No answer");
  rerender(<DecisionPipeline input={input} steps={steps} end={{ ...person, status: "waiting" }} />);
  expect(document.querySelector(".ds-diagram__sum")!.textContent).toBe("Needs you");
});

it("is one tab stop, follows the chain with the arrows and opens what came in and went on", () => {
  render(<DecisionPipeline input={input} steps={steps} end={tool} />);
  expect(document.querySelectorAll(".ds-node[tabindex='0']")).toHaveLength(1);
  card("input").focus();
  for (let i = 0; i < 2; i++) fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  expect(document.activeElement).toBe(card("route"));
  fireEvent.click(card("route"));
  const box = screen.getByRole("dialog", { name: "Route" });
  expect(box.textContent).toContain("Came inamount: $38order number: missing");
  expect(box.textContent).toContain("Went onto: refund (94% sure)");
});

it("is empty, loads, and announces the end", () => {
  vi.useFakeTimers();
  const { container, rerender } = render(<DecisionPipeline steps={[]} />);
  expect(screen.getByText(/No steps yet/)).toBeTruthy();
  rerender(<DecisionPipeline steps={[]} loading />);
  expect(container.querySelectorAll(".ds-node")).toHaveLength(6);
  rerender(<DecisionPipeline input={input} steps={steps} end={person} />);
  act(() => void vi.advanceTimersByTime(1_000));
  expect(container.querySelector("[role=status]")!.textContent).toBe("Charged twice: Decides, Ada Lind decides");
  vi.useRealTimers();
});

describe("in a wide place", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

  it("joins all cards, runs one light per step, and none for what was there", () => {
    const four = ["a", "b", "c", "d"];
    const run = (at: number) => four.map((id, i) => step(id, { status: i < at ? "done" : i === at ? "running" : "queued" }));
    const { container, rerender } = render(<DecisionPipeline input={input} steps={run(1)} />);
    expect(container.querySelectorAll(".ds-wire")).toHaveLength(4);
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(0);
    rerender(<DecisionPipeline input={input} steps={run(2)} />);
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(1);
  });
});
