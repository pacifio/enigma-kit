// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { citations, CitedAnswer, markPassage, type CitedSegment, type CitedSource } from "./cited-answer";

const sources: CitedSource[] = [
  { id: "code", name: "Repository", title: "total.ts", quote: "The coupon is rounded once per item, then again.", href: "https://example.com/a" },
  { id: "book", name: "Handbook", title: "Money", quote: "Round once, at the end.", highlight: ["Round once"], href: "javascript:alert(1)" },
];
const segments: CitedSegment[] = [
  { text: "It is rounded per item.", cite: ["code"] },
  { text: " We round once.", cite: ["book", "gone"] },
  { text: " Nobody noticed." },
  { text: "The coupon is to blame.", cite: ["code", "book"], paragraph: true },
];
const lit = () => [...document.querySelectorAll("[data-segment][data-lit]")].map((e) => e.textContent);
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("the pure part", () => {
  it("drops citations of sources that don't exist and counts what has none", () => {
    const c = citations([...segments, { text: " " }, { text: " Only a wrong id.", cite: ["gone"] }], sources);
    expect(c.cites).toEqual([["code"], ["book"], [], ["code", "book"], [], []]);
    expect(c.uses.get("code")).toEqual([0, 3]);
    expect([c.sentences, c.bare]).toEqual([5, 2]);
  });
  it("marks given phrases, whatever the space in them", () => {
    expect(markPassage("Please round\nonce. Round twice?", [], ["round once"])).toEqual(["Please ", "round\nonce", ". Round twice?"]);
  });
  it("marks shared long words and whole numbers, neighbors in one", () => {
    expect(markPassage("It expected 41.60, received 41.61 there.", ["It turned 41.60 into 41.61, received."])).toEqual(["It expected ", "41.60, received 41.61", " there."]);
    expect(markPassage("Items 141.60 and rounding", ["41.60 round"])).toEqual(["Items 141.60 and rounding"]);
    expect(markPassage("a (b", ["(((("])).toEqual(["a (b"]);
  });
});

describe("CitedAnswer", () => {
  it("goes from a source to every sentence that uses it", async () => {
    const seen = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element) { seen(this.textContent); };
    render(<CitedAnswer segments={segments} sources={sources} />);
    await userEvent.click(button(/^Source 1: Repository, total.ts, used in 2 sentences/));
    expect(lit()).toEqual(["It is rounded per item.", "The coupon is to blame."]);
    await userEvent.click(button("Next sentence that uses it"));
    fireEvent.pointerLeave(button(/^Source 1.*used in 2 sentences/));
    expect(seen).toHaveBeenLastCalledWith("It is rounded per item.");
    expect(lit()).toEqual(["It is rounded per item."]);
    await userEvent.click(button("Next sentence that uses it"));
    expect(seen).toHaveBeenLastCalledWith("The coupon is to blame.");
    expect(lit()).toEqual(["The coupon is to blame."]);
    // Round again, and the focus stays where it can be pressed again
    await userEvent.click(button("Next sentence that uses it"));
    expect(lit()).toEqual(["It is rounded per item."]);
    expect(document.activeElement).toBe(button("Next sentence that uses it"));
  });

  it("gives the keyboard the same light and the same passage as the pointer", async () => {
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, s: string) { return s === ":focus-visible" ? this === document.activeElement : matches.call(this, s); });
    render(<CitedAnswer segments={segments} sources={sources} />);
    const mark = screen.getAllByRole("button", { name: "Source 2: Handbook, Money" })[0];
    fireEvent.pointerEnter(mark);
    expect(lit()).toEqual(["We round once."]);
    fireEvent.pointerLeave(mark);
    expect(lit()).toEqual([]);
    act(() => mark.focus());
    expect(lit()).toEqual(["We round once."]);
    await userEvent.keyboard("{Enter}");
    expect(mark.getAttribute("aria-expanded")).toBe("true");
    const passage = screen.getByRole("region", { name: "Source 2: Handbook, Money" });
    expect(passage.closest("[inert]")).toBeNull();
    expect(passage.querySelector("mark")!.textContent).toBe("Round once");
    act(() => within(passage).getByRole("button", { name: "Copy quote" }).focus());
    await userEvent.keyboard("{Escape}");
    expect(mark.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(mark);
    vi.restoreAllMocks();
  });

  it("says how much of it has no source", () => {
    const { rerender } = render(<CitedAnswer segments={segments} sources={sources} />);
    expect(screen.getByText("1 of 4 sentences has no source")).toBeTruthy();
    rerender(<CitedAnswer segments={segments.filter((s) => s.cite)} sources={sources} />);
    expect(screen.getByText("Every sentence has a source")).toBeTruthy();
    rerender(<CitedAnswer segments={segments} sources={[]} />);
    expect(screen.getByText(/No sources were given/)).toBeTruthy();
  });

  it("only links to the web", async () => {
    render(<CitedAnswer segments={segments} sources={sources} defaultOpen="book" />);
    expect(screen.queryByRole("link")).toBeNull();
    await userEvent.click(button(/^Source 1.*used in/));
    expect(screen.getByRole("link").getAttribute("href")).toBe("https://example.com/a");
  });

  it("walks the sources with the arrow keys, and shows the rest behind one button", async () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, name: `N${i}`, title: `T${i}` }));
    const onOpenChange = vi.fn();
    render(<CitedAnswer segments={[{ text: "Yes.", cite: ["s7"] }]} sources={many} onOpenChange={onOpenChange} />);
    const row = within(screen.getByRole("group", { name: "Sources" }));
    expect(row.getAllByRole("button")).toHaveLength(6);
    act(() => row.getAllByRole("button")[0].focus());
    await userEvent.keyboard("{End}{Enter}");
    expect(row.getAllByRole("button")).toHaveLength(9);
    // A sentence can open a source that isn't in sight yet
    fireEvent.click(button("Source 8: N7, T7"));
    expect(onOpenChange).toHaveBeenLastCalledWith("s7");
    expect(screen.getByText("The passage wasn't kept. Open the source to check it yourself.")).toBeTruthy();
  });
});
