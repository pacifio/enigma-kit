// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentCursors, applySuggestion, cutText, fitsText, placeAfter, placeFlags, stackNotes, type AgentCursorsProps, type CursorBlock, type CursorSuggestion } from "./agent-cursors";

const team = [{ id: "scout", name: "Scout" }, { id: "coder", name: "Coder" }];
const blocks: CursorBlock[] = [{ id: "t", kind: "title", text: "Note" }, { id: "p", text: "The cart rounds once and all tests pass." }, { id: "i1", kind: "item", text: "One" }, { id: "i2", kind: "item", text: "Two" }];
const s1: CursorSuggestion = { id: "s1", agent: "scout", block: "p", at: 4, remove: "cart", insert: "whole cart", note: "It is every item." };
const s2: CursorSuggestion = { id: "s2", agent: "coder", block: "p", at: 29, insert: "48 " };

/*
 * jsdom has no layout, so the tests bring one: every letter is 10 px wide, a line holds `line` letters, and a line is 20 px high.
 * Letters count through the whole block, with the words of the suggestions, as on a real page.
 */
let line = 100;
let still = false;
const lines = (node: Node, from: number, to: number) => {
  const block = node.parentElement!.closest("[data-block]")!;
  const texts = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let before = 0;
  while (texts.nextNode() && texts.currentNode !== node) before += texts.currentNode.textContent!.length;
  const out: DOMRect[] = [];
  for (let i = before + from; i < before + to; i++) {
    const [x, y] = [(i % line) * 10, Math.floor(i / line) * 20];
    const last = out[out.length - 1];
    if (last && last.y === y) out[out.length - 1] = new DOMRect(last.x, y, last.width + 10, 20);
    else out.push(new DOMRect(x, y, 10, 20));
  }
  return out;
};
let resized: (() => void)[] = [];
beforeEach(() => {
  line = 100;
  still = false;
  resized = [];
  vi.stubGlobal("DOMRect", class { constructor(public x = 0, public y = 0, public width = 0, public height = 0) {} });
  window.Range.prototype.getClientRects = function (this: Range) { return lines(this.startContainer, this.startOffset, this.endOffset) as unknown as DOMRectList; };
  vi.stubGlobal("ResizeObserver", class { constructor(call: () => void) { resized.push(call); } observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: still && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  delete (window.Range.prototype as { getClientRects?: unknown }).getClientRects;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const pointer = (id: string) => document.querySelector<HTMLElement>(`[data-cursor="${id}"]`)!;
// jsdom leaves out a second number that is 0
const spot = (id: string) => { const [x, y = 0] = pointer(id).style.transform.match(/-?[\d.]+/g)!.map(Number); return [x, y]; };
const change = (id: string) => document.querySelector<HTMLElement>(`[data-suggestion="${id}"]`)!;

function App({ start = [s1, s2], ...props }: { start?: CursorSuggestion[] } & Partial<AgentCursorsProps>) {
  const [doc, setDoc] = useState({ blocks, suggestions: start });
  return <AgentCursors agents={team} {...doc} onAccept={(s) => setDoc((d) => applySuggestion(d.blocks, d.suggestions, s.id))} onDismiss={(s) => setDoc((d) => ({ ...d, suggestions: d.suggestions.filter((x) => x.id !== s.id) }))} onAcceptAll={(all) => setDoc((d) => all.reduce((n, s) => applySuggestion(n.blocks, n.suggestions, s.id), d))} {...props} />;
}

describe("the text and its changes", () => {
  it("moves the others along, in any order", () => {
    const one = applySuggestion(blocks, [s1, s2], "s1");
    const both = applySuggestion(one.blocks, one.suggestions, "s2");
    const other = applySuggestion(blocks, [s1, s2], "s2");
    const same = applySuggestion(other.blocks, other.suggestions, "s1");
    expect(both.blocks[1].text).toBe("The whole cart rounds once and all 48 tests pass.");
    expect(same.blocks).toEqual(both.blocks);
    expect(both.suggestions).toEqual([]);
  });
  it("refuses what no longer fits, and marks what lost its words", () => {
    const wide: CursorSuggestion = { ...s1, id: "w", at: 0, remove: "The cart rounds", insert: "It rounds" };
    const after = applySuggestion(blocks, [s1, wide], "w");
    expect(after.suggestions[0].stale).toBe(true);
    expect(applySuggestion(after.blocks, after.suggestions, "s1").blocks).toBe(after.blocks);
    expect(fitsText("The shop", s1)).toBe(false);
    expect(fitsText("ab", { at: 9 })).toBe(false);
  });
  it("keeps two that add at the same spot in their order", () => {
    const [a, b] = ["A", "B"].map((insert) => ({ id: insert, agent: "scout", block: "t", at: 4, insert }));
    for (const order of [["A", "B"], ["B", "A"]]) {
      let d = { blocks, suggestions: [a, b] };
      for (const id of order) d = applySuggestion(d.blocks, d.suggestions, id);
      expect(d.blocks[0].text).toBe("NoteAB");
    }
  });
  it("moves a place in the text with what was accepted", () => {
    expect([2, 4, 6, 8, 12].map((at) => placeAfter(at, s1))).toEqual([2, 4, 14, 14, 18]);
  });
  it("draws every character once, even when two want the same words", () => {
    const pieces = cutText(blocks[1].text, [s2, s1, { ...s1, id: "s3", at: 6, remove: "rt rounds" }]);
    expect(pieces.map((p) => p.text).join("")).toBe(blocks[1].text);
    expect(pieces.filter((p) => p.suggestion).map((p) => p.suggestion!.id)).toEqual(["s1", "s3", "s2"]);
  });
  it("keeps flags and notes apart and inside", () => {
    const flag = { y: 40, line: 20, width: 40, height: 20 };
    const at = (words?: Parameters<typeof placeFlags>[2], b = 60) => [...placeFlags([{ ...flag, id: "a", x: 20 }, { ...flag, id: "b", x: b }], 200, words).values()];
    expect(at(undefined, 120)).toEqual([{ x: 32, y: 66 }, { x: 132, y: 66 }]);
    for (const b of [21, 30, 60, 195]) {
      const [one, two] = at(undefined, b);
      expect(Math.abs(one.x - two.x) >= 40 || Math.abs(one.y - two.y) >= 20).toBe(true);
      expect(two.x).toBeLessThanOrEqual(154);
    }
    // Words to decide about stand below: the name goes above
    expect(at([{ x: 0, y: 60, width: 200, height: 20 }])[0].y).toBeLessThan(40);
    // Nothing to decide, but a line of text below, and none behind the pointer
    const [free] = placeFlags([{ ...flag, id: "a", x: 20 }], 200, [], [{ x: 0, y: 20, width: 200, height: 20 }, { x: 0, y: 40, width: 20, height: 20 }, { x: 0, y: 60, width: 200, height: 20 }]).values();
    expect(free.x).toBeGreaterThan(34);
    expect(Math.abs(free.y - 40)).toBeLessThan(4);
    expect(stackNotes([{ top: 0, height: 50 }, { top: 20, height: 50 }, { top: 200, height: 10 }])).toEqual([0, 58, 200]);
  });
});

describe("AgentCursors", () => {
  it("keeps every pointer on its word when the text wraps differently", () => {
    render(<App start={[]} cursors={{ scout: { block: "p", at: 26 }, coder: { block: "p", at: 9 } }} />);
    expect(spot("scout")).toEqual([260, 0]);
    line = 20;
    act(() => resized.forEach((call) => call()));
    expect(spot("scout")).toEqual([60, 20]);
    expect(spot("coder")).toEqual([90, 0]);
    // It is already there: a new layout is no reason to travel
    expect(document.querySelector(".ds-cursors__layer")!.hasAttribute("data-still")).toBe(true);
  });
  it("counts a place in the block's own text, past words that are only suggested", () => {
    render(<App start={[s1]} cursors={{ scout: { block: "p", in: "s1" }, coder: { block: "p", at: 9 } }} />);
    // "The " + "cart" + "whole cart", and then the space at 8 before the word at 9
    expect(spot("scout")).toEqual([180, 0]);
    expect(spot("coder")).toEqual([190, 0]);
  });
  it("draws a selection once per line, and no pointer for who has left", () => {
    line = 20;
    render(<App start={[]} cursors={{ scout: { block: "p", at: 16, select: 8 }, coder: null }} />);
    expect(document.querySelectorAll(".ds-cursors__marks > i")).toHaveLength(2);
    expect(pointer("coder")).toBeNull();
    expect(screen.getByRole("button", { name: "Follow Coder, Not in the text" })).toBeTruthy();
  });
  it("writes a suggestion word by word, and with reduced motion only once it is complete", () => {
    vi.useFakeTimers();
    const typing = { ...s2, insert: "forty eight or so", writing: true };
    const { unmount, rerender } = render(<AgentCursors agents={team} blocks={blocks} suggestions={[{ ...typing, insert: "" }]} />);
    rerender(<AgentCursors agents={team} blocks={blocks} suggestions={[typing]} />);
    expect(change("s2").querySelector("ins")!.textContent).not.toContain("eight");
    act(() => void vi.advanceTimersByTime(3000));
    expect(change("s2").querySelector("ins")!.textContent).toContain("eight");
    unmount();
    still = true;
    const again = render(<AgentCursors agents={team} blocks={blocks} suggestions={[typing]} />);
    act(() => void vi.advanceTimersByTime(3000));
    expect(change("s2").querySelector("ins")!.textContent).toBe("");
    again.rerender(<AgentCursors agents={team} blocks={blocks} suggestions={[{ ...typing, writing: undefined }]} />);
    expect(change("s2").querySelector("ins")!.textContent).toBe("forty eight or so");
  });
  it("lets pointers jump with reduced motion", () => {
    render(<App />);
    const css = [...document.querySelectorAll("style")].map((s) => s.textContent).join("");
    const reduced = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce) { .ds-cursors"));
    expect(reduced).toMatch(/__cursor, \.ds-cursors__cursor > span \{ transition: opacity/);
    expect(css).not.toMatch(/ds-cursors[^}]*transition:[^;}]*\b(left|top)\b/);
  });
  it("accepts one by one from the keyboard, and the focus goes on to the next", async () => {
    render(<App />);
    const chip = screen.getByRole("button", { name: "Scout suggests to replace “cart” with “whole cart”" });
    chip.focus();
    fireEvent.keyDown(chip, { key: "Enter" });
    const ask = screen.getByRole("dialog", { name: "Suggestion from Scout" });
    expect(ask.textContent).toContain("It is every item.");
    expect(ask.contains(document.activeElement)).toBe(true);
    await act(async () => fireEvent.click(within(ask).getByRole("button", { name: "Accept" })));
    expect(document.querySelector('[data-block="p"]')!.textContent).toContain("The whole cart rounds");
    expect(change("s1")).toBeNull();
    expect(document.activeElement).toBe(change("s2"));
    fireEvent.keyDown(change("s2"), { key: " " });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Dismiss" })));
    expect(change("s2")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Untitled" }));
  });
  it("closes the window with Escape and gives the focus back", () => {
    render(<App />);
    change("s1").focus();
    fireEvent.keyDown(change("s1"), { key: "Enter" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(change("s1"));
  });
  it("accepts all that still fit, and none that are being written", async () => {
    const all = vi.fn();
    render(<App start={[s1, s2, { ...s2, id: "s3", writing: true }, { ...s1, id: "s4", stale: true }]} onAcceptAll={all} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Accept all 2" })));
    expect(all.mock.calls[0][0].map((s: CursorSuggestion) => s.id)).toEqual(["s1", "s2"]);
  });
  it("says why a suggestion can't go in, and doesn't offer it", () => {
    render(<App start={[{ ...s1, remove: "shop" }]} defaultOpen="s1" />);
    expect(screen.getByRole("dialog").textContent).toContain("The text has changed since");
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy();
  });
  it("shows an error where it happened and keeps the suggestion", async () => {
    render(<App onAccept={() => Promise.reject(new Error())} defaultOpen="s1" />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Accept" })));
    expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBeTruthy();
    expect(change("s1")).toBeTruthy();
  });
  it("follows an agent until the person scrolls", () => {
    line = 5;
    const to = vi.fn();
    Element.prototype.scrollTo = to as never;
    const changed = vi.fn();
    const view = (at: number) => <AgentCursors agents={team} blocks={blocks} cursors={{ scout: { block: "p", at }, coder: { block: "t" } }} onFollowingChange={changed} />;
    const { rerender } = render(view(0));
    const face = screen.getByRole("button", { name: "Follow Scout, In the text" });
    fireEvent.click(face);
    expect(face.getAttribute("aria-pressed")).toBe("true");
    expect(pointer("coder").dataset.dim).toBe("true");
    expect(pointer("scout").dataset.dim).toBeUndefined();
    to.mockClear();
    rerender(view(38));
    expect(to.mock.calls[0][0].top).toBeGreaterThan(100);
    fireEvent.wheel(screen.getByRole("region", { name: "Text of Untitled" }));
    expect(changed.mock.calls).toEqual([["scout"], [null]]);
    to.mockClear();
    rerender(view(3));
    expect(to).not.toHaveBeenCalled();
    delete (Element.prototype as { scrollTo?: unknown }).scrollTo;
  });
  it("announces only new suggestions, once they are complete", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<AgentCursors agents={team} blocks={blocks} suggestions={[s1]} />);
    const said = () => (act(() => void vi.advanceTimersByTime(1000)), container.querySelector("[aria-live]")!.textContent);
    expect(said()).toBe("");
    rerender(<AgentCursors agents={team} blocks={blocks} suggestions={[s1, { ...s2, writing: true }]} />);
    expect(said()).toBe("");
    rerender(<AgentCursors agents={team} blocks={blocks} suggestions={[s1, s2]} />);
    expect(said()).toBe("Coder suggests to add “48”.");
    rerender(<AgentCursors agents={team} blocks={blocks} suggestions={[s1]} />);
    expect(said()).toBe("Coder suggests to add “48”.");
  });
  it("is real text: headings, one list, and pointers that nobody hears", () => {
    render(<App start={[]} cursors={{ scout: { block: "p" } }} />);
    expect(screen.getByRole("heading", { name: "Note", level: 4 })).toBeTruthy();
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["One", "Two"]);
    expect(pointer("scout").closest("[aria-hidden]")).toBeTruthy();
  });
  it("resolves a comment", async () => {
    const resolve = vi.fn();
    render(<App start={[]} comments={[{ id: "c", agent: "coder", block: "p", at: 4, select: 4, text: "Which one?" }]} onResolve={resolve} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Resolve the comment from Coder" })));
    expect(resolve.mock.calls[0][0].id).toBe("c");
  });
  it("is empty, loading or broken in a sentence", () => {
    const retry = vi.fn();
    const { rerender } = render(<AgentCursors agents={team} blocks={[]} />);
    expect(screen.getByText("Nothing written yet")).toBeTruthy();
    rerender(<AgentCursors agents={team} blocks={[]} loading title="Plan" />);
    expect(screen.getByRole("status", { name: "Loading Plan" })).toBeTruthy();
    rerender(<AgentCursors agents={team} blocks={[]} error="It couldn't be loaded." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
