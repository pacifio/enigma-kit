// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { creditOf, InvoiceCredit, leftOf, taxOn, totalsOf, type Invoice, type InvoiceItem, type IssuedCredit } from "./invoice-credit";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
});
const LINES: InvoiceItem[] = [
  { id: "a", name: "Plan", amount: 10_000, tax: 20 },
  { id: "b", name: "Seats", amount: 999, tax: 20 },
  { id: "c", name: "Handbook", amount: 1005, tax: 7 },
  { id: "d", name: "Discount", amount: -500, tax: 20 },
  { id: "e", name: "Postage", amount: 300, tax: 0 },
];
const INVOICE: Invoice = { number: "INV-1", day: "2026-12-01", from: { name: "Seller", lines: [] }, to: { name: "Buyer", lines: [] }, lines: LINES };
const as = (n: ReturnType<typeof creditOf>, number = "CN-1"): IssuedCredit => ({ ...n, number, day: "2026-12-02" });

describe("counting", () => {
  it("rounds tax once per rate, half a cent up, without floats", () => {
    expect(taxOn(1005, 10)).toBe(101);
    expect(taxOn(-1005, 10)).toBe(-101);
    expect(taxOn(1000, 8.875)).toBe(89);
    expect(taxOn(900_000_000_000_003, 20)).toBe(180_000_000_000_001);
    expect(Object.is(taxOn(0, 20), 0) && Object.is(taxOn(-1, 1), 0)).toBe(true);
    // Per line it would be 1 + 1 + 1
    expect(totalsOf([3, 3, 3].map((amount) => ({ amount, tax: 20 }))).taxes).toEqual([{ rate: 20, base: 9, tax: 2 }]);
    expect(totalsOf(LINES)).toEqual({ net: 11_804, taxes: [{ rate: 20, base: 10_499, tax: 2100 }, { rate: 7, base: 1005, tax: 70 }, { rate: 0, base: 300, tax: 0 }], total: 13_974 });
  });

  it("rounds a partial credit to the cent of each rate", () => {
    expect(creditOf(LINES, { a: 333, b: 333, c: 107 })).toEqual({ lines: [{ id: "a", amount: 333 }, { id: "b", amount: 333 }, { id: "c", amount: 107 }], net: 773, taxes: [{ rate: 20, base: 666, tax: 133 }, { rate: 7, base: 107, tax: 7 }], total: 913 });
  });

  it("never gives back more than the line, and never the other way round", () => {
    expect(creditOf(LINES, { a: 99_999, b: -5, d: -9999, x: 5 }).lines).toEqual([{ id: "a", amount: 10_000 }, { id: "d", amount: -500 }]);
    expect(creditOf(LINES, { a: NaN, d: 40 }).lines).toEqual([]);
    const first = creditOf(LINES, { a: 9000 });
    expect(leftOf(LINES[0], [first])).toBe(1000);
    expect(creditOf(LINES, { a: 9000 }, [first]).lines).toEqual([{ id: "a", amount: 1000 }]);
  });

  it("comes out at the invoice, in however many notes", () => {
    const all = Object.fromEntries(LINES.map((l) => [l.id, l.amount]));
    expect(creditOf(LINES, all).total).toBe(totalsOf(LINES).total);
    for (const step of [1, 3, 7, 33, 101]) {
      const lines = [{ id: "a", name: "A", amount: 1003, tax: 20 }, { id: "b", name: "B", amount: 502, tax: 20 }, { id: "c", name: "C", amount: 77, tax: 8.875 }];
      const notes: ReturnType<typeof creditOf>[] = [];
      while (lines.some((l) => leftOf(l, notes))) {
        const n = creditOf(lines, { a: step, b: step * 2, c: step }, notes);
        expect(n.taxes.every((t) => t.tax >= 0)).toBe(true);
        notes.push(n);
      }
      expect(notes.reduce((s, n) => s + n.total, 0)).toBe(totalsOf(lines).total);
    }
  });
});

describe("InvoiceCredit", () => {
  const amount = (name: string) => screen.getByRole("textbox", { name: `Credit for ${name}` }) as HTMLInputElement;
  const total = () => within(screen.getByRole("tabpanel", { name: "Credit note" })).getByText("Total credit").nextElementSibling!.textContent;

  it("moves to the credit note, and the focus with it", () => {
    render(<InvoiceCredit invoice={INVOICE} onIssue={() => ({ number: "CN-1", day: "2026-12-02" })} />);
    fireEvent.click(screen.getByRole("button", { name: "Credit this invoice" }));
    const tab = screen.getByRole("tab", { name: "Credit note" });
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tab);
    expect(document.querySelector('[aria-label="Invoice"][role="tabpanel"]')!.hasAttribute("inert")).toBe(true);
  });

  it("holds an amount to its line, and tells only once the field is left", () => {
    const onCreditsChange = vi.fn();
    render(<InvoiceCredit invoice={INVOICE} defaultView="credit" onCreditsChange={onCreditsChange} onIssue={() => ({ number: "CN-1", day: "2026-12-02" })} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Seats/ }));
    expect(amount("Seats").value).toBe("9.99");
    expect(total()).toBe("$11.99");
    fireEvent.focus(amount("Seats"));
    fireEvent.change(amount("Seats"), { target: { value: "10" } });
    expect(onCreditsChange).toHaveBeenLastCalledWith({ b: 999 });
    expect(amount("Seats").getAttribute("aria-invalid")).toBeNull();
    fireEvent.keyDown(amount("Seats"), { key: "Enter" });
    expect(screen.getByText("At most $9.99")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Issue credit note" }));
    expect(document.activeElement).toBe(amount("Seats"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.change(amount("Seats"), { target: { value: "3.33" } });
    expect(total()).toBe("$4.00");
    fireEvent.keyDown(amount("Seats"), { key: "Escape" });
    expect(amount("Seats").value).toBe("9.99");
  });

  it("asks once with the amount, books once, and can't be changed after that", async () => {
    let done!: (v: { number: string; day: string }) => void;
    const onIssue = vi.fn(() => new Promise<{ number: string; day: string }>((r) => { done = r; }));
    const onIssuedChange = vi.fn();
    render(<InvoiceCredit invoice={INVOICE} defaultView="credit" defaultCredits={{ b: 333 }} onIssue={onIssue} onIssuedChange={onIssuedChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Issue credit note" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("Issue a credit of $4.00?");
    const yes = within(dialog).getByRole("button", { name: "Issue credit note" });
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(onIssue).toHaveBeenCalledExactlyOnceWith(creditOf(LINES, { b: 333 }));
    await act(async () => done({ number: "CN-7", day: "2026-12-02" }));
    expect(onIssuedChange).toHaveBeenCalledExactlyOnceWith(as(creditOf(LINES, { b: 333 }), "CN-7"));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(within(screen.getByRole("tabpanel", { name: "Credit note" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["Print"]);
    fireEvent.click(screen.getByRole("tab", { name: "Invoice" }));
    expect(screen.getByText("After credit").nextElementSibling!.textContent).toBe("$135.74");
  });

  it("keeps the question open when it fails, and says why", async () => {
    render(<InvoiceCredit invoice={INVOICE} defaultView="credit" defaultCredits={{ b: 333 }} onIssue={() => Promise.reject(new Error("December is closed."))} />);
    fireEvent.click(screen.getByRole("button", { name: "Issue credit note" }));
    await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Issue credit note" })); });
    expect(within(screen.getByRole("alertdialog")).getByRole("alert").textContent).toBe("December is closed.");
  });

  it("doesn't issue nothing, or more than was paid", () => {
    render(<InvoiceCredit invoice={{ ...INVOICE, lines: [LINES[0], LINES[3]] }} defaultView="credit" onIssue={() => ({ number: "CN-1", day: "2026-12-02" })} />);
    fireEvent.click(screen.getByRole("button", { name: "Issue credit note" }));
    expect(screen.getByRole("alert").textContent).toBe("Pick at least one line first.");
    fireEvent.click(screen.getByRole("checkbox", { name: /Plan/ }));
    expect(screen.getByRole("alert").textContent).toContain("That is more than the invoice.");
    fireEvent.click(screen.getByRole("button", { name: "Issue credit note" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /Discount/ }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(amount("Discount").value).toBe("5.00");
    expect(total()).toBe("$114.00");
  });

  it("prints the sheet in front and marks nothing afterwards", () => {
    window.print = vi.fn(() => { window.dispatchEvent(new Event("beforeprint")); expect(document.querySelectorAll("[data-printing] .light[data-front]").length).toBe(1); window.dispatchEvent(new Event("afterprint")); });
    render(<><InvoiceCredit invoice={INVOICE} /><InvoiceCredit invoice={INVOICE} /></>);
    fireEvent.click(screen.getAllByRole("button", { name: "Print" })[1]);
    expect(window.print).toHaveBeenCalledOnce();
    expect(document.querySelector("[data-printing], .light")).toBeNull();
  });
});
