// @vitest-environment jsdom
import { placeFlow, traceFlow, type FlowPart } from "@/kernel";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { funnelSteps, GuardrailFunnel, type GuardrailStage } from "./guardrail-funnel";

const stages: GuardrailStage[] = [
  { id: "in", label: "Requests", passed: 1000 },
  { id: "input", label: "Input check", hint: "Prompt injection", passed: 900, blocked: 100, examples: [{ id: "e1", text: "My card is [card number]", rule: "Injection", at: 0 }, { id: "e2", text: "Second", resolved: "allowed" }] },
  { id: "pii", label: "PII", passed: 900, changed: 200, changedVerb: "redacted" },
  { id: "out", label: "Output check", passed: 898, blocked: 2, verb: "rejected", examples: [{ id: "o1", text: "A promise" }] },
];
const link = (from: string, to: string, value: number): FlowPart => ({ id: `${from}>${to}`, from, to, value });
const option = (name: string | RegExp) => screen.getByRole("option", { name });
const panel = (name: string) => screen.getByRole("region", { name });

describe("placeFlow", () => {
  const all = [link("a", "x", 5000), link("a", "y", 1), link("a", "z", 0), link("b", "y", 3), link("b", "x", 700)];
  const plan = (o?: Parameters<typeof placeFlow>[3], length = 200) => placeFlow([["a", "b"], ["x", "y", "z"]], all, length, o);
  const band = (p: ReturnType<typeof placeFlow>, id: string) => p.bands.find((b) => b.id === id)!;

  it("draws nothing thinner than two pixels, and no band for a zero", () => {
    expect(plan().bands.map((b) => b.id)).toEqual(["a>x", "a>y", "b>y", "b>x"]);
    expect(Math.min(...plan().bands.map((b) => b.size))).toBe(2);
    expect(plan().nodes.find((n) => n.id === "z")!.size).toBe(0);
  });
  it("keeps one scale for everything above that", () => {
    const p = plan();
    expect(band(p, "a>x").size / band(p, "b>x").size).toBeCloseTo(5000 / 700, 1);
    expect(band(p, "a>x").size).toBeCloseTo(5000 * p.scale);
  });
  it("takes a minimum from the widest band next to it, so nothing leaves a node wider than it came in", () => {
    const p = placeFlow([["in"], ["mid"], ["on", "lost"]], [link("in", "mid", 10_000), link("mid", "on", 9_999), link("mid", "lost", 1)], 300, { align: "start" });
    const mid = p.nodes.find((n) => n.id === "mid")!;
    expect(band(p, "mid>lost").size).toBe(2);
    expect(band(p, "mid>on").size).toBeCloseTo(mid.size - 2);
    expect(band(p, "mid>lost").at0).toBeCloseTo(band(p, "mid>on").at0 + band(p, "mid>on").size);
    expect(p.nodes.filter((n) => n.id !== "lost").every((n) => n.at === 0)).toBe(true);
  });
  it("always fits, also with a hundred tiny ones", () => {
    const many = Array.from({ length: 100 }, (_, i) => `n${i}`);
    const p = placeFlow([["s"], ["big", ...many]], [link("s", "big", 1e6), ...many.map((m) => link("s", m, 1))], 300);
    expect(Math.max(...p.nodes.map((n) => n.at + n.size))).toBeLessThanOrEqual(300.1);
    expect(Math.min(...p.nodes.map((n) => n.at))).toBeGreaterThanOrEqual(0);
    expect(band(p, "s>big").size).toBeGreaterThan(40);
  });
  it("survives no width, no links, broken numbers and links back", () => {
    expect(placeFlow([["a"], ["b"]], [], 100).bands).toEqual([]);
    expect(placeFlow([], [], 100).nodes).toEqual([]);
    expect(placeFlow([["a"], ["b"]], [link("a", "b", 5)], 0).bands[0].size).toBe(2);
    expect(placeFlow([["a"], ["b"]], [link("a", "b", NaN), link("a", "b", -4), link("b", "a", 3), link("a", "gone", 3)], 100).bands).toEqual([]);
  });
  it("traces what is connected, next to it or all the way", () => {
    const l = [link("a", "b", 1), link("b", "c", 1), link("b", "d", 0), link("x", "b", 1), link("x", "y", 1)];
    expect([...traceFlow(l, "a")]).toEqual(["a>b", "b>c"]);
    expect([...traceFlow(l, "c")].sort()).toEqual(["a>b", "b>c", "x>b"]);
    expect([...traceFlow(l, "a", 1)]).toEqual(["a>b"]);
  });
});

describe("funnelSteps", () => {
  it("explains every change from one stage to the next", () => {
    const messy: GuardrailStage[] = [{ id: "a", label: "A", passed: 100 }, { id: "b", label: "B", passed: 70, blocked: 10 }, { id: "c", label: "C", passed: 90, blocked: 5 }, { id: "d", label: "D", passed: NaN, blocked: 4 }, { id: "e", label: "E", passed: 0, blocked: 86 }];
    const steps = funnelSteps(messy);
    steps.forEach((s, i) => {
      expect(s.came - s.stopped - s.missing).toBe(s.left);
      if (i) expect(steps[i - 1].left + s.joined).toBe(s.came);
    });
    expect(steps.map((s) => [s.missing, s.joined])).toEqual([[0, 0], [20, 0], [0, 25], [0, 0], [0, 0]]);
    expect(steps[3].known).toBe(false);
  });
});

describe("GuardrailFunnel", () => {
  beforeEach(() => void vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400));
  afterEach(() => vi.restoreAllMocks());

  it("prints a number for every width that changes, digit for digit", () => {
    render(<GuardrailFunnel stages={[{ id: "a", label: "A", passed: 16_636 }, { id: "b", label: "B", passed: 16_623, blocked: 3 }]} />);
    expect(option(/^B/).textContent).toContain("16,623");
    expect(option(/^B/).textContent).toContain("3 stopped");
    expect(option(/^B/).textContent).toContain("10 missing");
    expect(document.querySelectorAll(".ds-flow path")).toHaveLength(4);
  });
  it("shows examples word for word, and never as markup", () => {
    render(<GuardrailFunnel stages={[{ ...stages[1], examples: [{ id: "x", text: "<b>[name]</b> wrote" }] }]} />);
    expect(screen.getByText("<b>[name]</b> wrote")).toBeTruthy();
  });
  it("moves with the arrows, picks with Enter and goes back with Escape", () => {
    const picked = vi.fn();
    render(<GuardrailFunnel stages={stages} onStageChange={picked} />);
    panel("Input check");
    act(() => option(/^Requests/).focus());
    fireEvent.keyDown(option(/^Requests/), { key: "End" });
    expect(document.activeElement).toBe(option(/^Output check/));
    panel("Output check");
    expect(option(/^Input check/).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(option(/^Output check/), { key: "Escape" });
    panel("Input check");
    fireEvent.keyDown(option(/^Output check/), { key: "ArrowUp" });
    fireEvent.keyDown(option(/^PII/), { key: "Enter" });
    expect(picked).toHaveBeenCalledExactlyOnceWith("pii");
    expect(option(/^PII/).getAttribute("aria-selected")).toBe("true");
    expect(screen.getAllByRole("option").filter((o) => o.tabIndex === 0)).toHaveLength(1);
  });
  it("fades what doesn't belong to the stage under the pointer", () => {
    render(<GuardrailFunnel stages={stages} />);
    fireEvent.pointerEnter(option(/^Output check/));
    const dim = () => [...document.querySelectorAll(".ds-flow g")].filter((g) => g.hasAttribute("data-dim")).length;
    expect(dim()).toBeGreaterThan(0);
    fireEvent.pointerLeave(option(/^Output check/));
    expect(dim()).toBe(0);
  });
  it("sends a decision once, says why it failed, and keeps the examples of that stage open", async () => {
    let fail = (_: Error) => {};
    const allow = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    render(<GuardrailFunnel stages={stages} onAllowOnce={allow} now={60_000 * 5} />);
    act(() => option(/^Output check/).focus());
    const button = within(panel("Output check")).getByRole("button", { name: "Allow once: A promise" });
    act(() => button.focus());
    fireEvent.click(button);
    fireEvent.click(button);
    expect(allow).toHaveBeenCalledExactlyOnceWith("out", "o1");
    await act(async () => fail(new Error("Only an admin can do that.")));
    expect(within(panel("Output check")).getByRole("alert").textContent).toBe("Only an admin can do that.");
    expect(screen.queryByRole("button", { name: /Override/ })).toBeNull();
  });
  it("replaces the buttons with what was decided", () => {
    render(<GuardrailFunnel stages={stages} onAllowOnce={() => {}} onOverride={() => {}} now={60_000 * 5} />);
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Allow once: My card is [card number]", "Override: My card is [card number]"]);
    expect(screen.getByText("Allowed once")).toBeTruthy();
    expect(screen.getByText("Injection · 5m ago")).toBeTruthy();
  });
  it("switches the range, and says so in the other states", () => {
    const change = vi.fn();
    const { rerender } = render(<GuardrailFunnel stages={stages} ranges={["1h", "24h"]} defaultRange="24h" onRangeChange={change} />);
    fireEvent.click(screen.getByRole("radio", { name: "1h" }));
    expect(change).toHaveBeenCalledWith("1h");
    rerender(<GuardrailFunnel stages={[]} />);
    expect(screen.getByText(/No traffic yet/)).toBeTruthy();
    rerender(<GuardrailFunnel stages={[]} loading />);
    expect(screen.getByRole("region").getAttribute("aria-busy")).toBe("true");
    rerender(<GuardrailFunnel stages={[]} error="No log." onRetry={() => {}} />);
    expect(screen.getByRole("alert").textContent).toContain("No log.");
    rerender(<GuardrailFunnel stages={[{ id: "z", label: "Zero", passed: 0 }]} />);
    expect(option(/^Zero, 0 got through/)).toBeTruthy();
  });
});
