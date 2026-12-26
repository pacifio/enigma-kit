// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { treeStep, wirePath, Wires } from "@/kernel";
import { chainState, FallbackChain, type FallbackAttempt } from "./fallback-chain";

const failed: FallbackAttempt[] = [
  { id: "a", model: "Large", status: "failed", start: 500, end: 2_500, cost: 0.002, error: "Rate limited" },
  { id: "b", model: "Medium", status: "failed", start: 3_000, end: 11_000, error: "Timed out after 8s" },
];
const answered: FallbackAttempt[] = [...failed, { id: "c", model: "Small", status: "done", start: 11_000, end: 13_500, cost: 0.004 }, { id: "d", model: "Tiny", status: "skipped" }];

describe("chainState", () => {
  it("counts the time and the cost of the failed tries, and the gaps between them", () => {
    const s = chainState(answered, 99_000);
    expect(s).toMatchObject({ status: "done", at: 2, tries: 3, time: 13_000 });
    expect(s.cost).toBeCloseTo(0.006, 10);
  });
  it("tells between tries, all failed, nothing tried and nothing there", () => {
    expect(chainState([...failed, { id: "c", model: "Small", status: "queued" }], 12_000)).toMatchObject({ status: "running", time: 11_500 });
    expect(chainState(failed, 99_000)).toMatchObject({ status: "failed", time: 10_500 });
    expect(chainState([{ id: "c", model: "Small", status: "queued" }], 5_000)).toMatchObject({ status: "queued", time: undefined, cost: undefined });
    expect(chainState([], 0)).toMatchObject({ status: "queued", at: 0, tries: 0 });
  });
});

describe("FallbackChain", () => {
  it("shows the whole time next to the time of each try", () => {
    render(<FallbackChain title="Summarize" attempts={answered} now={99_000} />);
    const head = screen.getByRole("heading", { name: "Summarize" }).parentElement!;
    expect(head.textContent).toContain("Answered on try 3");
    expect(head.textContent).toContain("13s");
    const models = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(models.map((m) => m.textContent)).toEqual([expect.stringContaining("Rate limited2.0s"), expect.stringContaining("Timed out after 8s8.0s"), expect.stringContaining("Answered2.5s"), expect.stringContaining("Not needed")]);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("says at the end that nobody answered and offers Retry, once, with the reason if that fails too", async () => {
    let reject = (_: Error) => {};
    const onRetry = vi.fn(() => new Promise<void>((_, no) => (reject = no)));
    render(<FallbackChain attempts={failed} now={99_000} onRetry={onRetry} response={{ name: "Channel", line: "The answer" }} />);
    expect(screen.getByText("No model answered")).toBeTruthy();
    expect(screen.queryByText("The answer")).toBeNull();
    const retry = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    await act(async () => reject(new Error("Still down")));
    expect(screen.getByRole("alert").textContent).toBe("Still down");
  });

  it("has no Retry without a handler, or while a model is left to try", () => {
    const { rerender } = render(<FallbackChain attempts={failed} now={0} />);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    rerender(<FallbackChain attempts={[...failed, { id: "c", model: "Small", status: "queued" }]} now={12_000} onRetry={() => {}} />);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("is one tab stop with arrows, and opens a card's details", () => {
    render(<FallbackChain attempts={[{ ...failed[0], facts: [{ label: "Request", value: "req-1" }] }, failed[1], ...answered.slice(2)]} now={0} request={{ name: "Help desk", text: "The whole prompt" }} response={{ name: "Channel", text: "The whole answer" }} />);
    const cards = screen.getAllByRole("button");
    expect(cards.map((c) => c.tabIndex)).toEqual([0, -1, -1]);
    cards[0].focus();
    fireEvent.keyDown(cards[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(cards[1]);
    fireEvent.click(cards[1]);
    expect(within(screen.getByRole("dialog", { name: "Large" })).getByText("req-1")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(cards[1], { key: "End" });
    fireEvent.click(cards[2]);
    expect(screen.getByText("The whole answer")).toBeTruthy();
  });

  it("shows the models around the one being tried, and the rest on request", () => {
    const many: FallbackAttempt[] = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, model: `Model ${i}`, status: i < 6 ? "failed" : i === 6 ? "running" : "queued", start: i < 7 ? i * 10 : undefined }));
    render(<FallbackChain attempts={many} now={100} limit={4} />);
    expect(screen.getByText("Model 6")).toBeTruthy();
    expect(screen.queryByText("Model 0")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "4 earlier models" }));
    expect(screen.getAllByText(/^Model /)).toHaveLength(12);
  });

  it("says what belongs there when it is empty", () => {
    render(<FallbackChain attempts={[]} />);
    expect(screen.getByText(/No model is set up/)).toBeTruthy();
  });
});

describe("in a wide place", () => {
  const props = ["clientWidth", "offsetWidth", "offsetHeight"] as const;
  beforeEach(() => props.forEach((p) => Object.defineProperty(HTMLElement.prototype, p, { configurable: true, get: () => 760 })));
  afterEach(() => props.forEach((p) => delete (HTMLElement.prototype as unknown as Record<string, unknown>)[p]));
  it("draws a wire per model, and only the one that answered goes on to the response", () => {
    const { container, rerender } = render(<FallbackChain attempts={answered} now={0} />);
    const colors = () => [...container.querySelectorAll<SVGGElement>(".ds-wire")].map((w) => w.style.color);
    expect(colors()).toHaveLength(5);
    expect(colors().filter((c) => c.includes("active"))).toHaveLength(2);
    expect(colors().filter((c) => c.includes("red"))).toHaveLength(2);
    expect(container.querySelector(".ds-wire-light")).toBeNull();
    rerender(<FallbackChain attempts={failed} now={0} />);
    expect(colors()).toHaveLength(2);
  });
});

describe("the parts every diagram shares", () => {
  const box = (x: number, y: number) => ({ x, y, width: 100, height: 50 });
  it("joins the facing sides, whichever way round the cards lie", () => {
    expect(wirePath(box(0, 0), box(200, 100), { axis: "right" })).toMatch(/^M100 25H.*H200$/);
    expect(wirePath(box(200, 0), box(0, 100), { axis: "right" })).toMatch(/^M200 25H.*H100$/);
    expect(wirePath(box(0, 0), box(200, 100))).toMatch(/^M50 50V.*V100$/);
    expect(wirePath(box(200, 100), box(0, 0))).toMatch(/^M250 100V.*V50$/);
  });
  it("draws no tiny steps, and keeps one trunk for all wires of a card, also for a light that runs back", () => {
    const boxes = new Map([["a", box(0, 0)], ["b", box(200, 6)], ["c", box(200, 100)]]);
    const links = [{ id: "ab", from: "a", to: "b" }, { id: "ac", from: "a", to: "c" }];
    const { container, rerender } = render(<Wires boxes={boxes} links={links} axis="right" />);
    const ds = () => [...container.querySelectorAll("path")].map((p) => p.getAttribute("d")!);
    expect(ds()[0]).toMatch(/^M100 31H.*V31.*H200$/);
    expect(ds()[1]).toMatch(/^M100 31H.*H200$/);
    rerender(<Wires boxes={boxes} links={links} axis="right" lights={[{ id: "1", through: ["c", "a"] }]} />);
    expect(ds().at(-1)).toMatch(/^M200 125H.*V.*31H100$/);
  });
  it("lets a broken wire keep the bend but stop before the card", () => {
    const whole = wirePath(box(0, 0), box(200, 100), { axis: "right" });
    const broken = wirePath(box(0, 0), box(200, 100), { axis: "right", broken: true });
    expect(broken.split("V")[0]).toBe(whole.split("V")[0]);
    expect(broken).toMatch(/H188M185 122l6 6m0 -6l-6 6$/);
  });
  it("walks a tree", () => {
    const order = [{ id: "a" }, { id: "b", parentId: "a" }, { id: "c", parentId: "b" }, { id: "d", parentId: "a" }];
    expect(["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End", "x"].map((k) => treeStep(k, "b", order))).toEqual(["c", "a", "c", "a", "a", "d", undefined]);
    expect(treeStep("ArrowLeft", "a", order)).toBeUndefined();
  });
});
