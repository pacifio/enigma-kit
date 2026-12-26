// @vitest-environment jsdom
import { act, createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewCenter, reviewEdits, sortReviews, type Reviewed, type ReviewItem } from "./review-center";

const NOW = Date.UTC(2026, 2, 3, 14, 30);
const item = (id: string, more: Partial<ReviewItem> = {}): ReviewItem => ({ id, title: `do ${id}`, agent: { id: "a", name: "Coder" }, risk: "medium", at: NOW - 60_000, body: `Text of ${id}`, ...more });
const line = (n: number) => Array.from({ length: n }, (_, i) => item(`i${String(i).padStart(2, "0")}`, { at: NOW - (100 - i) * 60_000 }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const front = () => document.querySelector(".ds-review__item:not([hidden]) h3")?.textContent?.replace("Coder wants to: ", "");
const settle = () => act(async () => {});
let time = 0;
/** One key, long enough after the last one to be meant */
async function key(k: string, more: KeyboardEventInit = {}, after = 1000) {
  const at = document.activeElement ?? document.body;
  const e = createEvent.keyDown(at, { key: k, ...more });
  Object.defineProperty(e, "timeStamp", { value: (time += after) });
  fireEvent(at, e);
  await settle();
}
const enter = () => act(() => document.querySelector<HTMLElement>(".ds-review")!.focus());
beforeEach(() => void (time += 10_000));

describe("the pure part", () => {
  it("sorts by risk, then by who has waited longest", () => {
    const all = [item("low", { risk: "low", at: 1 }), item("new", { risk: "high", at: 9 }), item("mid", { at: 2 }), item("old", { risk: "high", at: 3 })];
    expect(sortReviews(all).map((i) => i.id)).toEqual(["old", "new", "mid", "low"]);
  });
  it("reports only what was changed", () => {
    const it = item("a", { fields: [{ label: "Amount", value: [{ text: "$184", note: "?" }] }, { label: "Order", value: "4821" }], files: [{ path: "a.ts", before: "1", after: "2" }] });
    expect(reviewEdits(it, {})).toBeUndefined();
    expect(reviewEdits(it, { "field:Amount": "$184", body: "Text of a", "file:a.ts": "2" })).toBeUndefined();
    expect(reviewEdits(it, { "field:Amount": "$164" })).toEqual({ fields: { Amount: "$164" } });
    expect(reviewEdits(it, { body: "", "file:a.ts": "3" })).toEqual({ body: "", files: [{ path: "a.ts", before: "1", after: "3" }] });
  });
});

describe("ReviewCenter", () => {
  it("takes ten decisions without the mouse", async () => {
    const onDecide = vi.fn((_: Reviewed) => Promise.resolve());
    render(<ReviewCenter items={line(12)} now={NOW} onDecide={onDecide} />);
    enter();
    for (const k of ["a", "a", "r", "2", "a", "s", "a", "e"]) await key(k);
    // i05 was skipped, so this is i07 in its editor
    expect(front()).toBe("do i06");
    fireEvent.change(document.activeElement!, { target: { value: "Shorter" } });
    await key("Enter", { metaKey: true });
    for (const k of ["a", "a", "r", "1", "a", "a"]) await key(k);
    const calls = onDecide.mock.calls.map(([r]) => [r.item.id, r.decision, r.reason ?? r.edits?.body]);
    expect(calls).toEqual([
      ["i00", "approved", undefined], ["i01", "approved", undefined], ["i02", "denied", "Wrong tone"], ["i03", "approved", undefined], ["i05", "approved", undefined],
      ["i06", "approved", "Shorter"], ["i07", "approved", undefined], ["i08", "approved", undefined], ["i09", "denied", "Wrong facts"], ["i10", "approved", undefined], ["i11", "approved", undefined],
    ]);
    expect(front()).toBe("do i04");
    expect(document.activeElement?.textContent).toContain("do i04");
  });

  it("undoes the right item after three more decisions, also when the data has dropped it", async () => {
    const onUndo = vi.fn((_: Reviewed) => {});
    const all = line(6);
    const { rerender } = render(<ReviewCenter items={all} now={NOW} onUndo={onUndo} />);
    enter();
    await key("r");
    await key("3");
    for (const k of ["a", "a", "a"]) await key(k);
    // The caller took out what was decided
    rerender(<ReviewCenter items={all.slice(4)} now={NOW} onUndo={onUndo} />);
    fireEvent.click(screen.getByRole("radio", { name: /Decided/ }));
    act(() => button(/do i00/).focus());
    await key("z");
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onUndo.mock.calls[0][0]).toMatchObject({ item: { id: "i00" }, decision: "denied", reason: "Not allowed" });
    expect(within(screen.getByRole("list")).getAllByRole("button").map((b) => b.textContent)).toEqual([3, 2, 1].map((n) => expect.stringContaining(`do i0${n}`)));
  });

  it("undoes backwards, one Z at a time, and shows what came back", async () => {
    render(<ReviewCenter items={line(5)} now={NOW} onUndo={() => {}} />);
    enter();
    for (const k of ["a", "a", "a", "z"]) await key(k);
    expect(front()).toBe("do i02");
    await key("z");
    expect(front()).toBe("do i01");
    await key("z", { metaKey: true });
    expect(front()).toBe("do i00");
  });

  it("keeps its keys to itself while someone types, and to itself outside", async () => {
    const onDecide = vi.fn();
    render(<ReviewCenter items={line(3)} now={NOW} onDecide={onDecide} />);
    await key("a");
    expect(onDecide).not.toHaveBeenCalled();
    enter();
    await key("e");
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
    for (const k of ["a", "r", "s", "j", "z"]) await key(k);
    expect(onDecide).not.toHaveBeenCalled();
    expect(front()).toBe("do i00");
    await key("Escape");
    expect(document.activeElement).toBe(button("Edit"));
  });

  it("takes a key held down as one decision", async () => {
    const onDecide = vi.fn();
    render(<ReviewCenter items={line(5)} now={NOW} onDecide={onDecide} />);
    enter();
    await key("a");
    await key("a", { repeat: true });
    await key("a", {}, 100);
    expect(onDecide).toHaveBeenCalledTimes(1);
  });

  it("only takes a number while it asks for the reason", async () => {
    const onDecide = vi.fn();
    render(<ReviewCenter items={line(3)} now={NOW} onDecide={onDecide} />);
    enter();
    await key("r");
    expect(document.activeElement).toBe(button("Wrong facts"));
    await key("a");
    await key("7");
    expect(onDecide).not.toHaveBeenCalled();
    await key("Escape");
    await key("2");
    expect(onDecide).not.toHaveBeenCalled();
    expect(button("Reject")).toBeTruthy();
  });

  it("brings an item back when the decision didn't go through, without taking away the one being read", async () => {
    let no = (_: Error) => {};
    render(<ReviewCenter items={line(4)} now={NOW} onDecide={(r) => (r.item.id === "i00" ? new Promise((_, reject) => (no = reject)) : undefined)} />);
    enter();
    await key("a");
    await key("a");
    expect(front()).toBe("do i02");
    await act(async () => no(new Error("The branch is protected.")));
    expect(screen.getByRole("alert").textContent).toContain("do i00: The branch is protected. It is back in the queue.");
    expect(front()).toBe("do i02");
    fireEvent.click(button("Show"));
    expect(front()).toBe("do i00");
  });

  it("keeps the item in front when a riskier one arrives, and the list still under the pointer", () => {
    const all = line(3);
    const { rerender } = render(<ReviewCenter items={all} now={NOW} />);
    const names = () => [...document.querySelectorAll(".ds-review__text > :first-child")].map((r) => r.textContent);
    fireEvent.pointerEnter(document.querySelector(".ds-review__list")!, { pointerType: "mouse" });
    rerender(<ReviewCenter items={[...all, item("risky", { risk: "high" })]} now={NOW} />);
    expect(front()).toBe("do i00");
    expect(names()).toEqual(["do i00", "do i01", "do i02"]);
    fireEvent.click(button("Show 1 new"));
    expect(names()[0]).toBe("do risky");
    expect(front()).toBe("do i00");
  });

  it("goes from one unsure spot to the next with F and says what is wrong with it", async () => {
    render(<ReviewCenter items={[item("a", { confidence: 0.4, fields: [{ label: "Amount", value: [{ text: "$184", note: "With shipping." }] }], body: ["Keep ", { text: "the blender", note: "No rule for this.", source: "Policy" }] })]} now={NOW} />);
    enter();
    await key("f");
    expect(document.activeElement?.textContent).toBe("$184");
    expect(document.getElementById(document.activeElement!.getAttribute("aria-describedby")!)!.textContent).toBe("With shipping.");
    await key("f");
    expect(document.activeElement?.textContent).toBe("the blender");
    expect(screen.getByText("No rule for this.")).toBeTruthy();
    await key("Escape");
    expect(screen.queryByText("No rule for this.")).toBeNull();
    await key("f");
    await key("e");
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("filters by risk and by how sure the agent is", () => {
    render(<ReviewCenter items={[item("a", { risk: "high" }), item("b", { confidence: 0.3 }), item("c", { confidence: 0.9 })]} now={NOW} />);
    fireEvent.click(screen.getByRole("radio", { name: /Unsure/ }));
    expect(front()).toBe("do b");
    fireEvent.click(screen.getByRole("radio", { name: /High risk/ }));
    expect(front()).toBe("do a");
    fireEvent.click(screen.getByRole("radio", { name: /Decided/ }));
    expect(screen.getByText(/Nothing decided yet/)).toBeTruthy();
  });
});
