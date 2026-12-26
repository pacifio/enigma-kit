// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { estimateSize, fitOf, ModelFit, QUANTS, type FitModel } from "./model-fit";

beforeAll(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 700 }));

const machine = { name: "Laptop", total: 36, free: 24 };
const models: FitModel[] = [{ id: "a", name: "Coder", params: 7 }, { id: "b", name: "Reader", params: 40 }, { id: "c", name: "Allround", params: 48 }];
const row = (name: string) => screen.getByText(name).closest("tr")!;
const names = () => screen.getAllByRole("rowheader").map((r) => r.querySelector("span")!.textContent);

describe("fitOf", () => {
  it("is parameters times bits by eight, plus the context", () => {
    expect(estimateSize(8, 4)).toBeCloseTo(4.6);
    expect(estimateSize(70, 16)).toBeCloseTo(140.6);
  });
  it("has three answers, and a fourth for what nobody knows", () => {
    const q4 = QUANTS[0];
    expect(models.map((m) => fitOf(m, q4, 24).answer)).toEqual(["fits", "tight", "short"]);
    expect(fitOf(models[2], q4, 24).missing).toBeCloseTo(0.6);
    expect(fitOf(models[2], q4, 24.6).answer).toBe("tight");
    expect(fitOf({ ...models[0], params: NaN }, q4, 24).answer).toBe("unknown");
    expect(fitOf(models[0], q4, NaN).answer).toBe("unknown");
  });
  it("takes the measured size over the estimate", () => {
    expect(fitOf({ ...models[0], sizes: { q4: 25 } }, QUANTS[0], 24)).toEqual({ needs: 25, estimated: false, answer: "short", missing: 1 });
    expect(fitOf({ ...models[0], sizes: { q4: 25 } }, QUANTS[1], 24).estimated).toBe(true);
  });
});

describe("ModelFit", () => {
  it("labels an estimate as one, in the head, at the number and in the line below", () => {
    const { rerender } = render(<ModelFit machine={machine} models={models} />);
    expect(screen.getByRole("columnheader", { name: "Needs about" })).toBeTruthy();
    expect(within(row("Coder")).getByText("≈")).toBeTruthy();
    expect(screen.getByText(/≈ is an estimate: parameters × 4 bits ÷ 8, plus 600 MB/)).toBeTruthy();
    rerender(<ModelFit machine={machine} models={[{ ...models[0], sizes: { q4: 5 } }]} />);
    expect(screen.getByRole("columnheader", { name: "Needs" })).toBeTruthy();
    expect(screen.queryByText("≈")).toBeNull();
    expect(screen.queryByText(/estimate/)).toBeNull();
  });

  it("says how much is missing, and never that nothing is", () => {
    const { rerender } = render(<ModelFit machine={machine} models={models} />);
    expect(within(row("Allround")).getByText("600 MB missing")).toBeTruthy();
    expect(within(row("Reader")).getByText("Fits, but tight")).toBeTruthy();
    rerender(<ModelFit machine={{ ...machine, free: 24.599 }} models={models} />);
    expect(within(row("Allround")).getByText("100 MB missing")).toBeTruthy();
  });

  it("keeps the order and the place of the free memory when the quantization changes", () => {
    const onQuantChange = vi.fn();
    render(<ModelFit machine={machine} models={models} onQuantChange={onQuantChange} />);
    const mark = () => document.querySelector<HTMLElement>(".ds-fit__bar > b")!.style.insetInlineStart;
    const bar = () => document.querySelector<HTMLElement>(".ds-fit__bar > i")!.style.transform;
    const before = [names(), mark(), bar()];
    fireEvent.click(screen.getByRole("radio", { name: "F16" }));
    expect(onQuantChange).toHaveBeenCalledWith("f16");
    expect([names(), mark()]).toEqual(before.slice(0, 2));
    expect(bar()).not.toBe(before[2]);
    expect(within(row("Reader")).getByText("56.6 GB missing")).toBeTruthy();
    expect(document.querySelector("header p")!.textContent).toBe("24 GB free of 36 GB. F16: 1 fits, 2 don't fit");
  });

  it("ends the free memory at the same place in every row, also in the narrow layout", () => {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 340 });
    render(<ModelFit machine={machine} models={models} />);
    // Every row is its own grid: a column that follows its content would move the mark
    expect(document.querySelector<HTMLElement>(".ds-table[data-narrow]")!.style.getPropertyValue("--cols")).toBe("minmax(0, 1fr) 116px");
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 700 });
  });

  it("changes the quantization with the arrow keys", () => {
    render(<ModelFit machine={machine} models={models} />);
    fireEvent.keyDown(screen.getByRole("radio", { name: "Q4" }), { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: "Q5" }).getAttribute("aria-checked")).toBe("true");
  });

  it("copes with unknown sizes, none at all, and hundreds", () => {
    const { rerender } = render(<ModelFit machine={machine} models={[{ id: "x", name: "Mystery", params: NaN }]} />);
    expect(within(row("Mystery")).getByText("Unknown")).toBeTruthy();
    expect(row("Mystery").textContent).not.toContain("NaN");
    expect(screen.getByText(/Q4: 1 unknown/, { selector: "header p" })).toBeTruthy();
    rerender(<ModelFit machine={machine} models={Array.from({ length: 500 }, (_, i) => ({ id: `${i}`, name: `M${i}`, params: 1 }))} />);
    expect(screen.getByRole("table").getAttribute("aria-rowcount")).toBe("501");
    expect(screen.getAllByRole("rowheader").length).toBeLessThan(80);
    rerender(<ModelFit machine={machine} models={[]} />);
    expect(screen.getByText(/No models yet/)).toBeTruthy();
  });
});
