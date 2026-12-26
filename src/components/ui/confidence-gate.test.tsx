// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ConfidenceGate, tallyGate, type GateDecision } from "./confidence-gate";

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 510 });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});

const decisions: GateDecision[] = [
  { id: "a", score: 0.95, correct: true, title: "Parcel", output: "track" },
  { id: "b", score: 0.85, correct: false },
  { id: "c", score: 0.849, correct: false },
  { id: "d", score: 0.6, correct: true },
  { id: "e", score: 0.9 },
];
const line = () => screen.getByRole("slider", { name: "Threshold" });
const through = () => document.querySelector('[data-kind="auto"]')!.textContent;
const caught = () => document.querySelector('[data-kind="review"]')!.textContent;

describe("tallyGate", () => {
  it("lets through what is at the line or above, and counts wrong ones out of the checked", () => {
    expect(tallyGate(decisions, 0.85)).toEqual({ auto: { count: 3, wrong: 1, checked: 2 }, review: { count: 2, wrong: 1, checked: 2 } });
  });
  it("isn't fooled by floating point, and skips what has no score", () => {
    for (let h = 0; h <= 100; h++) expect(tallyGate([{ id: "x", score: h / 100 }], h / 100).auto.count).toBe(1);
    expect(tallyGate([{ id: "x", score: NaN }], 0).auto.count).toBe(0);
  });
});

describe("ConfidenceGate", () => {
  it("updates the wrong ones let through while the line moves", () => {
    const change = vi.fn();
    render(<ConfidenceGate decisions={decisions} onThresholdChange={change} />);
    expect(through()).toContain("1 wrong one let through");
    expect(through()).toContain("50% of 2 checked");
    fireEvent.keyDown(line(), { key: "ArrowRight" });
    expect(change).toHaveBeenLastCalledWith(0.86);
    expect(through()).toContain("0 wrong ones let through");
    expect(caught()).toContain("2 wrong ones caught");
    fireEvent.keyDown(line(), { key: "PageDown" });
    expect(line().getAttribute("aria-valuenow")).toBe("0.76");
    expect(line().getAttribute("aria-valuetext")).toBe("0.76: 4 of 5 run on their own, 2 wrong let through");
    fireEvent.keyDown(line(), { key: "End" });
    expect(line().getAttribute("aria-valuenow")).toBe("1");
    fireEvent.keyDown(line(), { key: "Home" });
    expect(line().getAttribute("aria-valuenow")).toBe("0.5");
  });

  it("drags in hundredths, and Escape puts the line back", async () => {
    const change = vi.fn();
    render(<ConfidenceGate decisions={decisions} onThresholdChange={change} />);
    // 51 hundredths on 510px
    const down = () => fireEvent.pointerDown(line(), { button: 0, isPrimary: true, pointerId: 1, clientX: 350 });
    down();
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 203 });
    expect(line().getAttribute("aria-valuenow")).toBe("0.7");
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 203 });
    down();
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 550 });
    expect(line().getAttribute("aria-valuenow")).toBe("0.9");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(change).toHaveBeenLastCalledWith(0.7);
    // The hook swallows the click after a drag until the next tick
    await new Promise((done) => setTimeout(done));
  });

  it("keeps 80 decisions as separate squares, even with one score", () => {
    const { container } = render(<ConfidenceGate decisions={Array.from({ length: 80 }, (_, i) => ({ id: String(i), score: 0.97 }))} />);
    const squares = [...container.querySelectorAll<HTMLElement>(".ds-gate__field > i")];
    const size = parseFloat(container.querySelector<HTMLElement>(".ds-gate__field")!.style.getPropertyValue("--size"));
    const bottoms = squares.map((s) => parseFloat(s.style.bottom)).sort((a, b) => a - b);
    expect(squares).toHaveLength(80);
    expect(size).toBeGreaterThanOrEqual(3);
    bottoms.slice(1).forEach((b, i) => expect(b - bottoms[i]).toBeGreaterThan(size));
  });

  it("gives two shares that add up to a whole", () => {
    render(<ConfidenceGate decisions={Array.from({ length: 200 }, (_, i) => ({ id: String(i), score: i < 63 ? 0.6 : 0.95 }))} />);
    expect(caught()).toContain("31%");
    expect(through()).toContain("69%");
  });

  it("says how many more there are when a stack gets too tall", () => {
    render(<ConfidenceGate decisions={Array.from({ length: 300 }, (_, i) => ({ id: String(i), score: 0.97 }))} max={100} />);
    expect(screen.getByText("+20")).toBeTruthy();
    expect(screen.getByText(/Latest 100 of 300/)).toBeTruthy();
    expect(through()).toContain("100");
  });

  it("walks the decisions in the order of their score from one tab stop, and reads them out", () => {
    const { container } = render(<ConfidenceGate decisions={decisions} />);
    const squares = screen.getAllByRole("img");
    expect(container.querySelectorAll('.ds-gate__field [tabindex="0"]')).toHaveLength(1);
    expect(squares[0].getAttribute("aria-label")).toBe("Decision: 0.60, a person checks, right");
    squares[0].focus();
    fireEvent.keyDown(squares[0], { key: "End" });
    expect(document.activeElement).toBe(squares[4]);
    expect(container.querySelector(".ds-gate__read")!.textContent).toBe("Parcel → track0.95, runs on its own, right");
    expect(squares.filter((s) => s.getAttribute("data-out") === "wrong")).toHaveLength(2);
    expect(squares.filter((s) => s.getAttribute("data-out") === "open")).toHaveLength(1);
  });

  it("says that there is nothing yet, and offers another try", () => {
    const retry = vi.fn();
    const { rerender } = render(<ConfidenceGate decisions={[]} />);
    expect(screen.getByText(/No decisions yet/)).toBeTruthy();
    rerender(<ConfidenceGate decisions={[]} error="The decisions couldn't be loaded." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
