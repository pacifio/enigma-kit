// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ExperimentCard, judge, type ExperimentVariant } from "./experiment-card";

beforeAll(() => {
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
afterEach(() => vi.useRealTimers());

const solved = { id: "solved", label: "Solved", format: (n: number) => `${n}%` };
const cost = { id: "cost", label: "Cost", lowerIsBetter: true };
const variants: ExperimentVariant[] = [
  { id: "a", key: "A", name: "Right away", control: true, people: 5000, results: { solved: { value: 50 }, cost: { value: 2 } } },
  { id: "b", key: "B", name: "Asks first", people: 5000, results: { solved: { value: 56, range: [0.05, 0.2] }, cost: { value: 1.5, range: [-0.3, -0.2] } } },
  { id: "c", key: "C", name: "Shows steps", people: 5000, results: { solved: { value: 51, range: [-0.03, 0.07] }, cost: { value: 3, range: [0.4, 0.6] } } },
];
const few = variants.map((v) => ({ ...v, people: 800 }));
const head = () => screen.getByRole("button", { name: /Signup/ });
const row = (name: RegExp) => screen.getByRole("button", { name });

describe("judge", () => {
  it("believes a change only when its range leaves out zero, and knows which way is good", () => {
    const by = (m: typeof cost | typeof solved) => [...judge(variants, m).values()].map((v) => v.kind);
    expect(by(solved)).toEqual(["control", "better", "unsure"]);
    expect(by(cost)).toEqual(["control", "better", "worse"]);
  });
  it("says nothing about a change before there is enough data, on either side", () => {
    expect(judge(few, solved, 4000).get("b")).toEqual({ kind: "early", lift: null });
    expect(judge([few[0], variants[1]], solved, 4000).get("b")!.kind).toBe("early");
  });
  it("doesn't take a missing range for proof", () => expect(judge([variants[0], { ...variants[1], results: { solved: { value: 90 } } }], solved).get("b")!.kind).toBe("unsure"));
});

describe("ExperimentCard", () => {
  it("shows the range next to every change, and labels the control", () => {
    render(<ExperimentCard title="Signup" variants={variants} metrics={[solved, cost]} defaultOpen onWinnerChange={() => {}} />);
    expect(row(/Asks first/).textContent).toContain("+12%, better+5% to +20%");
    expect(row(/Shows steps/).textContent).toContain("+2%, unclear−3% to +7%");
    expect(within(row(/Right away/)).getByText("Control")).toBeTruthy();
    expect(screen.getAllByText("Control")).toHaveLength(1);
    expect(head().textContent).toContain("Solved 12% higher with B");
    fireEvent.click(screen.getByRole("radio", { name: "Cost" }));
    expect(head().textContent).toContain("Cost 25% lower with B");
    expect(row(/Shows steps/).textContent).toContain("+50%, worse");
  });

  it("has a state of its own for not enough data, without a number to misread", () => {
    const { container } = render(<ExperimentCard title="Signup" variants={few} metrics={[solved]} needed={4000} defaultOpen onWinnerChange={() => {}} />);
    expect(head().textContent).toContain("Not enough data yet");
    expect(row(/Asks first/).textContent).toContain("Not enough data yet4,000 needed");
    expect(container.textContent).not.toContain("+12%");
  });

  it("asks once before a winner is picked too early", () => {
    const change = vi.fn();
    render(<ExperimentCard title="Signup" variants={few} metrics={[solved]} needed={4000} defaultOpen onWinnerChange={change} />);
    fireEvent.click(row(/Asks first/));
    expect(change).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Only 800 people have seen B, 4,000 are needed.");
    fireEvent.click(screen.getByRole("button", { name: "Wait for more" }));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(row(/Asks first/));
    fireEvent.click(screen.getByRole("button", { name: "Pick B anyway" }));
    expect(change).toHaveBeenLastCalledWith("b");
    expect(document.activeElement).toBe(row(/Asks first/));
    // Asked and answered
    fireEvent.click(row(/Shows steps/));
    expect(change).toHaveBeenLastCalledWith("c");
    fireEvent.click(row(/Shows steps/));
    expect(change).toHaveBeenLastCalledWith(null);
  });

  it("ships the winner once, and says why it failed", async () => {
    let fail!: (e: Error) => void;
    const ship = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    render(<ExperimentCard title="Signup" variants={variants} metrics={[solved]} defaultOpen action={{ label: (v) => `Ship ${v.key}`, onClick: ship }} />);
    expect(screen.queryByRole("button", { name: /Ship/ })).toBeNull();
    fireEvent.click(row(/Asks first/));
    fireEvent.click(screen.getByRole("button", { name: "Ship B" }));
    fireEvent.click(screen.getByRole("button", { name: "Ship B" }));
    expect(ship).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("Only an admin can do that.")));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Only an admin can do that."));
  });

  it("opens by pointing and closes again, unless a click said to stay", () => {
    vi.useFakeTimers();
    const { container } = render(<ExperimentCard title="Signup" variants={variants} metrics={[solved]} />);
    const card = container.querySelector("section")!;
    const isOpen = () => head().getAttribute("aria-expanded") === "true";
    // The clock ticks every 50ms, and each tick has to be drawn
    const wait = (ms: number) => { for (let t = 0; t < ms; t += 50) act(() => void vi.advanceTimersByTime(50)); };
    const enter = (pointerType: string) => fireEvent(card, Object.assign(new MouseEvent("pointerover", { bubbles: true }), { pointerType }));
    const out = () => fireEvent(card, new MouseEvent("pointerout", { bubbles: true }));
    enter("mouse");
    wait(50);
    expect(isOpen()).toBe(false);
    wait(300);
    expect(isOpen()).toBe(true);
    out();
    expect(isOpen()).toBe(false);
    enter("mouse");
    wait(300);
    fireEvent.click(head());
    out();
    expect(isOpen()).toBe(true);
    fireEvent.click(head());
    expect(isOpen()).toBe(false);
    // A finger opens it with a tap, not by touching it on the way
    enter("touch");
    wait(300);
    expect(isOpen()).toBe(false);
  });

  it("closes with Escape and gives the focus back to the head", () => {
    render(<ExperimentCard title="Signup" variants={variants} metrics={[solved]} defaultOpen onWinnerChange={() => {}} />);
    row(/Asks first/).focus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(head().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(head());
  });

  it("folds many variants, but never the control or the strongest", () => {
    const many = Array.from({ length: 9 }, (_, i): ExperimentVariant => ({ id: `v${i}`, key: `${i}`, name: `Variant ${i}`, control: i === 8, people: 1, results: { solved: { value: i === 7 ? 90 : 50 + i } } }));
    render(<ExperimentCard title="Signup" variants={many} metrics={[solved]} defaultOpen />);
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("Variant 8")).toBeTruthy();
    expect(screen.getByText("Variant 7")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "4 more variants" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(9);
  });
});
