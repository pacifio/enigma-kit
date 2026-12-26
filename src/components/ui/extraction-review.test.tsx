// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { cutQuotes, ExtractionReview, fieldState, findQuote, readCorrection, type SourceDoc } from "./extraction-review";

const doc: SourceDoc = {
  id: "d", title: "Order letter",
  text: "Order #48213 came on December 20.\nI paid   $41.60\nand want “no voucher”.",
  fields: [
    { id: "order", label: "Order number", type: "string", value: "48213", quote: "#48213" },
    { id: "paid", label: "Paid", type: "number", value: 41.6, quote: "I paid $41.60 and" },
    { id: "gift", label: "Wants a gift", type: "boolean", value: true, quote: "send me a gift" },
    { id: "total", label: "Total", type: "number", value: 40, from: { source: "Orders", call: "orders.get(48213)", record: "40.00" } },
    { id: "phone", label: "Phone", type: "string" },
  ],
};
// jsdom has no layout, and the reason's list scrolls to its choice
Element.prototype.scrollIntoView ??= () => {};
const row = (name: RegExp) => screen.getByRole("option", { name });
const panel = () => within(screen.getByRole("group"));

describe("findQuote", () => {
  it("ignores how the text is wrapped and how its quotes look, and nothing else", () => {
    const hit = findQuote(doc.text, "I paid $41.60 and")!;
    expect(doc.text.slice(hit.from, hit.to)).toBe("I paid   $41.60\nand");
    expect(findQuote(doc.text, '"no voucher"')).not.toBeNull();
    expect(findQuote(doc.text, "i paid $41.60")).toBeNull();
  });
  it("doesn't take a piece of a longer word or number for evidence", () => {
    expect(findQuote("Order 48213", "482")).toBeNull();
    expect(findQuote("41.60", "41.6")).toBeNull();
    expect(findQuote("1,204,000", "1,204")).toBeNull();
    expect(findQuote("Paid 41.60.", "41.60")).not.toBeNull();
    expect(findQuote("注文番号は四八です", "番号")).not.toBeNull();
  });
  it("counts the same words, and takes the ones nearest to where they were said to be", () => {
    const text = "one cent, then one cent";
    expect(findQuote(text, "one cent")).toMatchObject({ from: 0, count: 2 });
    expect(findQuote(text, "one cent", 14)).toMatchObject({ from: 15, count: 2 });
  });
});

it("gives words that belong to two fields to both, and loses no character", () => {
  const pieces = cutQuotes("abcdef", [{ from: 1, to: 4 }, { from: 2, to: 6 }, null]);
  expect(pieces).toEqual([{ text: "a", fields: [] }, { text: "b", fields: [0] }, { text: "cd", fields: [0, 1] }, { text: "ef", fields: [1] }]);
});

it("tells apart what stands behind a value", () => {
  expect(doc.fields.map((f) => fieldState(f, findQuote(doc.text, f.quote)))).toEqual(["found", "found", "invented", "looked-up", "absent"]);
  expect(fieldState({ id: "x", label: "X", value: false }, null)).toBe("unsourced");
});

it("reads a correction by the type of its field", () => {
  const paid = doc.fields[1];
  const draft = { list: [], absent: false, reason: "Misread" };
  expect(readCorrection(paid, { ...draft, text: "1,204.5" }, "2026-12-26")).toEqual({ value: 1204.5 });
  expect(readCorrection({ ...paid, type: "money" }, { ...draft, text: "$41.61" }, "2026-12-26")).toEqual({ value: 41.61 });
  expect(readCorrection(paid, { ...draft, text: "a lot" }, "2026-12-26")).toHaveProperty("errors.value");
  expect(readCorrection(paid, { ...draft, text: "41.6" }, "2026-12-26")).toHaveProperty("errors.value");
  expect(readCorrection({ id: "d", label: "D", type: "date" }, { ...draft, text: "December 20" }, "2026-12-26")).toEqual({ value: "2026-12-20" });
});

describe("ExtractionReview", () => {
  it("goes from field to field with the arrow keys and marks the words of each", async () => {
    const user = userEvent.setup();
    const onFieldChange = vi.fn();
    render(<ExtractionReview docs={[doc]} onFieldChange={onFieldChange} />);
    const lit = () => [...document.querySelectorAll("mark[data-lit]")].map((m) => m.textContent).join("");
    expect(lit()).toBe("#48213");
    act(() => row(/Order number/).focus());
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(row(/Paid/));
    expect(onFieldChange).toHaveBeenLastCalledWith("paid");
    expect(lit()).toBe("I paid   $41.60\nand");
    await user.keyboard("{End}{ArrowUp}");
    expect(row(/Total/).getAttribute("aria-selected")).toBe("true");
    expect(panel().getByText("orders.get(48213)")).toBeTruthy();
  });

  it("goes there with the buttons too, and stays one tab stop", async () => {
    const user = userEvent.setup();
    render(<ExtractionReview docs={[doc]} />);
    await user.click(screen.getByRole("button", { name: "Next field" }));
    expect(screen.getAllByRole("option").filter((o) => o.tabIndex === 0)).toEqual([row(/Paid/)]);
    expect(screen.getByRole("button", { name: "Previous field" })).toHaveProperty("disabled", false);
  });

  it("exposes a quote that isn't in the text", () => {
    render(<ExtractionReview docs={[doc]} defaultField="gift" />);
    expect(within(row(/Wants a gift/)).getByText("Quote not found")).toBeTruthy();
    expect(panel().getByText(/These words aren't in the document/)).toBeTruthy();
    expect(document.querySelector("mark[data-lit]")).toBeNull();
  });

  it("takes “Not in the document” for an answer, together with a reason", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onReviewsChange = vi.fn();
    render(<ExtractionReview docs={[doc]} defaultField="gift" onSave={onSave} onReviewsChange={onReviewsChange} />);
    await user.click(panel().getByRole("button", { name: "Correct it" }));
    await user.click(panel().getByRole("checkbox", { name: "Not in the document" }));
    await user.click(panel().getByRole("button", { name: "Save correction" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(panel().getByText(/Choose what went wrong/)).toBeTruthy();
    await user.click(panel().getByRole("combobox", { name: /What went wrong/ }));
    await user.click(screen.getByRole("option", { name: "Made up", hidden: true }));
    await user.click(panel().getByRole("button", { name: "Save correction" }));
    const review = { verdict: "wrong", value: null, reason: "Made up" };
    expect(onSave).toHaveBeenCalledWith({ docId: "d", field: doc.fields[2], review });
    expect(onReviewsChange).toHaveBeenCalledWith({ d: { gift: review } });
    expect(row(/Wants a gift/).textContent).toContain("Not in the document");
  });

  it("goes on to the next unchecked row, never to its button, and ignores the second click", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<ExtractionReview docs={[doc]} defaultReviews={{ d: { paid: { verdict: "right" } } }} onSave={onSave} />);
    await user.dblClick(panel().getByRole("button", { name: "Looks right" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(row(/Wants a gift/));
    expect(within(row(/Order number/)).getByRole("img", { name: "Looks right" })).toBeTruthy();
  });

  it("keeps the correction when saving fails, and an unsaved one while looking elsewhere", async () => {
    const user = userEvent.setup();
    render(<ExtractionReview docs={[doc]} defaultField="paid" reasons={["Misread"]} onSave={() => Promise.reject(new Error("You are offline."))} />);
    await user.click(panel().getByRole("button", { name: "Correct it" }));
    const field = () => panel().getByRole("textbox", { name: "Right value" }) as HTMLInputElement;
    expect(document.activeElement).toBe(field());
    await user.keyboard("41.61");
    await user.click(screen.getByRole("button", { name: "Next field" }));
    expect(within(row(/Paid/)).getByText("Draft")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Previous field" }));
    expect(field().value).toBe("41.61");
    await user.click(panel().getByRole("combobox", { name: /What went wrong/ }));
    await user.click(screen.getByRole("option", { name: "Misread", hidden: true }));
    await user.click(panel().getByRole("button", { name: "Save correction" }));
    expect((await screen.findByRole("alert")).textContent).toBe("You are offline.");
    expect(field().value).toBe("41.61");
  });

  it("can take an answer back, and opens the next document at its first unchecked field", async () => {
    const user = userEvent.setup();
    const two = { ...doc, id: "e", title: "Second letter" };
    render(<ExtractionReview docs={[doc, two]} defaultReviews={{ d: { order: { verdict: "right" } }, e: { order: { verdict: "right" } } }} />);
    await user.click(panel().getByRole("button", { name: "Undo" }));
    expect(panel().getByRole("button", { name: "Looks right" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Next document" }));
    expect(screen.getByRole("heading", { name: "Second letter" })).toBeTruthy();
    expect(row(/Paid/).getAttribute("aria-selected")).toBe("true");
  });

  it("closes the correction on Escape and gives the focus back", async () => {
    const user = userEvent.setup();
    render(<ExtractionReview docs={[doc]} />);
    await user.click(panel().getByRole("button", { name: "Correct it" }));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(document.activeElement).toBe(panel().getByRole("button", { name: "Correct it" }));
  });

  it("says what is missing when there is nothing, or when it failed", () => {
    const { rerender } = render(<ExtractionReview docs={[]} />);
    expect(screen.getByText(/Nothing to check/)).toBeTruthy();
    rerender(<ExtractionReview docs={[]} error="Too dark to read." />);
    expect(screen.getByRole("alert").textContent).toBe("Too dark to read.");
    rerender(<ExtractionReview docs={[{ ...doc, fields: [] }]} />);
    expect(screen.getByText(/No fields were asked for/)).toBeTruthy();
  });
});
