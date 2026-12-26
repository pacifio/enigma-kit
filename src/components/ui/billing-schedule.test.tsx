// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import { moneyIn } from "@/kernel";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BillingSchedule, invoicesOf, periodsOf, phaseInWords, readPercent, sameInvoices, type BillingItem, type BillingPhase } from "./billing-schedule";

const item = (more: Partial<BillingItem> = {}): BillingItem => ({ id: "a", name: "Seat", price: 3333, quantity: 3, repeat: "month", billed: "start", ...more });
const phase = (more: Partial<BillingPhase> = {}): BillingPhase => ({ name: "Build-out", start: "2027-01-01", months: 3, firstOfMonth: false, items: [item()], discount: 0, minimum: 0, ...more });
const usd = moneyIn("USD");
const totals = (p: BillingPhase) => invoicesOf(p).map((i) => i.total);

describe("invoicesOf", () => {
  it("gets the cent right for 3 × $33.33 less 10%", () => {
    const [first] = invoicesOf(phase({ discount: 10 }));
    expect(first).toMatchObject({ total: 8999, discount: 1000 });
    expect(first.lines[0].cents).toBe(9999);
  });
  it("rounds once at the end and not per line", () => {
    // Three lines of $33.33 less 10% each would be 3 × $30.00
    const three = ["a", "b", "c"].map((id) => item({ id, quantity: 1 }));
    expect(totals(phase({ items: three, discount: 10 }))[0]).toBe(8999);
  });
  it("rounds half a cent up, where a float would fall short of it", () => {
    // 1.005 dollars is 1.00499999… as a float
    expect(totals(phase({ items: [item({ price: 201, quantity: 1 })], discount: 50 }))[0]).toBe(101);
    expect(totals(phase({ items: [item({ price: 1005, quantity: 1 })], discount: 90 }))[0]).toBe(101);
  });
  it("charges what is cut off by the day", () => {
    const p = phase({ start: "2027-01-15", months: 2, firstOfMonth: true, items: [item({ quantity: 1, price: 3100 })] });
    // Jan 15 to 31 are 17 of 31 days, March 1 to 14 are 14 of 31
    expect(invoicesOf(p).map((i) => [i.day, i.total, i.lines[0].part])).toEqual([["2027-01-15", 1700, { days: 17, of: 31 }], ["2027-02-01", 3100, undefined], ["2027-03-01", 1400, { days: 14, of: 31 }]]);
    expect(totals(phase({ months: 8, items: [item({ quantity: 1, price: 36500, repeat: "year" })] }))).toEqual([24300]);
  });
  it("adds lines up to what is printed below them, also with parts of cents", () => {
    const p = phase({ start: "2027-01-15", firstOfMonth: true, discount: 7.25, minimum: 90_000, items: [item(), item({ id: "b", price: 777, quantity: 1 }), item({ id: "c", price: 1999, quantity: 7, repeat: "quarter" })] });
    for (const i of invoicesOf(p)) expect(i.lines.reduce((s, l) => s + l.cents, 0) - i.discount + i.topUp).toBe(i.total);
  });
  it("bills at the end of a period on the day after it, together with the next one", () => {
    const p = phase({ months: 2, items: [item({ quantity: 1, price: 100 }), item({ id: "b", quantity: 1, price: 10, billed: "end" })] });
    expect(invoicesOf(p).map((i) => [i.day, i.total])).toEqual([["2027-01-01", 100], ["2027-02-01", 110], ["2027-03-01", 10]]);
  });
  it("puts what is missing to the minimum on an invoice at the end", () => {
    const p = phase({ minimum: 50_000 });
    const all = invoicesOf(p);
    expect(all.reduce((s, i) => s + i.total, 0)).toBe(50_000);
    expect(all.at(-1)).toMatchObject({ day: "2027-04-01", topUp: 50_000 - 3 * 9999, lines: [] });
    expect(invoicesOf(phase({ minimum: 100 }))).toHaveLength(3);
  });
  it("keeps the 31st", () => {
    expect(periodsOf(item(), { start: "2027-01-31", months: 3, firstOfMonth: false }).map((p) => p.from)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("puts the same ones together, and only them", () => {
    const p = phase({ months: 7, items: [item(), item({ id: "q", repeat: "quarter", billed: "end" })] });
    expect(sameInvoices(invoicesOf(p)).map((s) => s.length)).toEqual([3, 1, 2, 1, 1]);
  });
});

describe("money", () => {
  it("reads what people type, without a float", () => {
    expect(["33.33", "$1,200", "1,200.5", "33,33", "0", ".5", "19.99 "].map(usd.read)).toEqual([3333, 120_000, 120_050, 3333, 0, 50, 1999]);
    expect(["", ".", "abc", "-5", "1.234", "1,2,3", "12.34.5"].map(usd.read)).toEqual([null, null, null, null, null, null, null]);
    expect(moneyIn("JPY").read("1200")).toBe(1200);
    expect(moneyIn("JPY").format(1200)).toBe("¥1,200");
    expect(usd.format(120_450)).toBe("$1,204.50");
    expect(["12.5", "10%", "", "101", "1.234", "x"].map(readPercent)).toEqual([12.5, 10, 0, null, null, null]);
  });
  it("tells the whole phase", () => {
    const p = phase({ discount: 10 });
    expect(phaseInWords(p, invoicesOf(p), usd)).toBe("Build-out, Jan 1 – Mar 31, 2027, costs $269.97 in 3 invoices. The first is $89.99 on Jan 1, 2027. The 2 after it are $89.99 each, up to Mar 1, 2027.");
  });
});

describe("BillingSchedule", () => {
  const price = () => screen.getByRole("textbox", { name: "Price of Seat" }) as HTMLInputElement;
  const sums = () => within(screen.getByRole("group", { name: "Invoices" }));

  it("shows the first and the following invoices", () => {
    render(<BillingSchedule defaultValue={phase({ start: "2027-01-15", firstOfMonth: true })} />);
    const rows = sums().getAllByRole("button");
    // Mid January to mid April: a part, two whole months, a part
    expect(rows.map((r) => r.textContent)).toEqual(["Jan 15, 2027$54.83", "Feb 1 – Mar 1, 20272 invoices$99.99each", "Apr 1, 2027$46.66"]);
    expect(rows[0].getAttribute("aria-expanded")).toBe("true");
    expect(sums().getByText("17 of 31 days")).toBeTruthy();
  });

  it("follows while somebody types, and complains only once they leave", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<BillingSchedule defaultValue={phase({ months: 1 })} onChange={onChange} />);
    await user.clear(price());
    expect(price().getAttribute("aria-invalid")).toBeNull();
    await user.type(price(), "10.0x");
    expect(price().getAttribute("aria-invalid")).toBeNull();
    // The last amount that made sense
    expect(sums().getByText(/costs \$30\.00/)).toBeTruthy();
    await user.tab();
    expect(price().getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Write it like 33.33")).toBeTruthy();
    expect(price().value).toBe("10.0x");
    await user.type(price(), "{Backspace}");
    expect(price().getAttribute("aria-invalid")).toBeNull();
    await user.keyboard("{Enter}");
    expect(price().value).toBe("10.00");
    expect(onChange.mock.lastCall?.[0].items[0].price).toBe(1000);
  });

  it("leads to what is missing instead of saving it", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<BillingSchedule catalog={[{ id: "seat", name: "Seat", price: 3333, repeat: "month" }]} onSave={onSave} />);
    const save = screen.getByRole("button", { name: "Save schedule" });
    await user.click(save);
    const name = screen.getByRole("textbox", { name: "Phase" });
    expect(document.activeElement).toBe(name);
    expect(name.getAttribute("aria-invalid")).toBe("true");
    await user.type(name, "Pilot");
    await user.click(save);
    expect(screen.getByRole("alert").textContent).toMatch(/Add a product first/);
    const add = screen.getByRole("button", { name: "Add product" });
    expect(document.activeElement).toBe(add);
    await user.click(add);
    await user.click(screen.getByRole("menuitem", { name: /Seat/ }));
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(save);
    expect(onSave.mock.calls[0][0]).toMatchObject({ name: "Pilot", items: [{ id: "seat-1", price: 3333, quantity: 1 }] });
  });

  it("can't be sent twice, and keeps everything when it fails", async () => {
    const user = userEvent.setup();
    let no = (_: Error) => {};
    const onSave = vi.fn(() => new Promise((_, r) => { no = r; }));
    render(<BillingSchedule defaultValue={phase()} onSave={onSave} />);
    const save = screen.getByRole("button", { name: "Save schedule" });
    await user.click(save);
    await user.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
    await act(async () => no(new Error("There is no tax number.")));
    expect(screen.getByRole("alert").textContent).toBe("There is no tax number.");
    expect(price().value).toBe("33.33");
  });

  it("moves the focus on when a product goes", async () => {
    const user = userEvent.setup();
    render(<BillingSchedule defaultValue={phase({ items: [item(), item({ id: "b", name: "Support" })] })} />);
    await user.click(screen.getByRole("button", { name: "Remove Support" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove Seat" }));
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("heading"));
    expect(screen.getByText(/No products yet/)).toBeTruthy();
  });
});
