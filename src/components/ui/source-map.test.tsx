// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countSources, SourceMap, type SourceDoc } from "./source-map";

const doc: SourceDoc = {
  id: "d", title: "Invoice",
  text: "The total due is $42.00, payable by December 15.\nRound once. Round once.",
  fields: [
    { id: "sum", label: "Amount", type: "money", value: 42, quote: "The total due is\n$42.00" },
    { id: "due", label: "Due on", type: "date", value: "2026-12-15", quote: "payable by December 15" },
    { id: "both", label: "Terms", value: "42 by Dec 15", quote: "$42.00, payable by December 15" },
    { id: "gift", label: "Discount", value: "2%", quote: "2% off" },
    { id: "nr", label: "Customer", value: "N-1", from: { source: "Customers", call: "find()", record: "N-1" } },
    { id: "po", label: "Reference" },
  ],
};
const row = (name: RegExp) => screen.getByRole("button", { name });
const lines = () => [...document.querySelectorAll("[data-line]")].map((l) => l.getAttribute("data-line"));

/** jsdom has no layout: the text is on the left, 24px a line, and the rows are on the right, 48px each */
function fakeLayout(side: "beside" | "stacked" = "beside") {
  const rect = (x: number, y: number, w: number, h: number) => ({ x, y, left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, toJSON: () => "" }) as DOMRect;
  const text = side === "beside" ? 400 : 700;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.matches(".ds-srctext")) return rect(0, 0, text, 300);
    if (this.matches("ul")) return rect(side === "beside" ? 460 : 0, side === "beside" ? 0 : 300, 240, 300);
    const i = this.getAttribute("data-field");
    return i === null ? rect(0, 0, 700, 600) : rect(side === "beside" ? 460 : 0, Number(i) * 48 + (side === "beside" ? 0 : 300), 240, 48);
  });
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    const all = [...document.querySelectorAll("mark")];
    return (this.matches("mark") ? [rect(20 + all.indexOf(this as HTMLElement) * 60, 20, 56, 16)] : []) as unknown as DOMRectList;
  });
}
afterEach(() => void vi.restoreAllMocks());

it("counts where the values come from", () => {
  expect(countSources(["found", "found", "looked-up", "absent", "invented"])).toEqual({ good: "2 from the document, 1 looked up, 1 not in the document", doubt: "1 quote not found" });
  expect(countSources(["unsourced"])).toEqual({ good: "", doubt: "1 without a source" });
});

describe("SourceMap", () => {
  it("exposes a made-up quote instead of drawing a line for it", async () => {
    fakeLayout();
    const user = userEvent.setup();
    render(<SourceMap docs={[doc]} />);
    expect(lines()).not.toContain("3");
    expect(within(row(/Discount/)).getByText("Quote not found")).toBeTruthy();
    expect(screen.getByText("1 quote not found")).toBeTruthy();
    await user.click(row(/Discount/));
    expect(screen.getByText(/The agent quoted “2% off”. These words aren't in the document/)).toBeTruthy();
  });

  it("keeps a line for each of the fields from one sentence, also when they share words, one under the other", () => {
    fakeLayout();
    render(<SourceMap docs={[doc]} />);
    expect(lines().sort()).toEqual(["0", "1", "2"]);
    const heights = [...document.querySelectorAll("[data-line]")].map((l) => l.querySelector("path")!.getAttribute("d")!.match(/^M\S+ ([\d.]+)/)![1]);
    expect(new Set(heights).size).toBe(3);
  });

  it("draws no line when the columns stand on top of each other", () => {
    fakeLayout("stacked");
    render(<SourceMap docs={[doc]} />);
    expect(lines()).toEqual([]);
    expect(document.querySelectorAll("mark").length).toBeGreaterThan(0);
  });

  it("says “Not in the document” for a field without an answer", () => {
    render(<SourceMap docs={[doc]} />);
    expect(within(row(/Reference/)).getByText("Not in the document")).toBeTruthy();
  });

  it("lights the words of the field under the pointer or the focus, and keeps the picked one", async () => {
    const user = userEvent.setup();
    const onSelectedChange = vi.fn();
    render(<SourceMap docs={[doc]} onSelectedChange={onSelectedChange} />);
    const lit = () => [...document.querySelectorAll("mark[data-lit]")].map((m) => m.textContent).join("");
    fireEvent.pointerEnter(row(/Amount/));
    expect(lit()).toBe("The total due is $42.00");
    fireEvent.pointerLeave(row(/Amount/));
    expect(lit()).toBe("");
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(row(/Amount/));
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onSelectedChange).toHaveBeenLastCalledWith("due");
    expect(row(/Due on/).getAttribute("aria-pressed")).toBe("true");
    expect(lit()).toBe("payable by December 15");
    act(() => (document.activeElement as HTMLElement).blur());
    expect(lit()).toBe("payable by December 15");
  });

  it("goes to the next document", async () => {
    const user = userEvent.setup();
    render(<SourceMap docs={[doc, { ...doc, id: "e", title: "Reminder" }]} />);
    await user.click(row(/Next document/));
    expect(screen.getByRole("heading", { name: "Reminder" })).toBeTruthy();
  });

  it("says what is missing", () => {
    const { rerender } = render(<SourceMap docs={[]} />);
    expect(screen.getByText(/No document yet/)).toBeTruthy();
    rerender(<SourceMap docs={[]} error="The scan is too dark." />);
    expect(screen.getByRole("alert").textContent).toBe("The scan is too dark.");
    rerender(<SourceMap docs={[{ ...doc, fields: [doc.fields[0], { ...doc.fields[1], pending: true }] }]} error="The connection dropped." />);
    expect(screen.getByText("Stopped after 1 of 2 fields")).toBeTruthy();
    expect(within(row(/Due on/)).getByText("Not read yet")).toBeTruthy();
  });

  describe("while it is read", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    const pending = { ...doc, fields: doc.fields.map((f) => ({ ...f, pending: true })) };
    const values = () => document.querySelectorAll(".ds-smap__value").length;

    it("fills one field after another, although they came together, and says once that it is done", () => {
      const { rerender } = render(<SourceMap docs={[pending]} />);
      expect(values()).toBe(0);
      expect(screen.getByText(/Read 0 of 6 fields/)).toBeTruthy();
      rerender(<SourceMap docs={[doc]} />);
      expect(values()).toBe(0);
      const seen = new Set<number>();
      for (let i = 0; i < 60; i++) {
        act(() => void vi.advanceTimersByTime(100));
        seen.add(values());
      }
      expect([...seen]).toEqual([0, 1, 2, 3, 4, 5, 6]);
      act(() => void vi.advanceTimersByTime(1000));
      expect(document.querySelector('[aria-live="polite"]')!.textContent).toBe("Invoice: 3 from the document, 1 looked up, 1 not in the document. 1 quote not found");
    });

    it("shows everything at once with reduced motion", () => {
      vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
      const { rerender } = render(<SourceMap docs={[pending]} />);
      rerender(<SourceMap docs={[doc]} />);
      expect(values()).toBe(6);
    });
  });
});
