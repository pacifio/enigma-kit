// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { causeOrder, rootCauses, RootCauseTree, type Cause, type Failure } from "./root-cause-tree";

const failure: Failure = {
  id: "cent", title: "A cent off", detail: "1 of 48 tests",
  children: [
    { id: "prices", title: "Old prices", status: "ruled-out", reason: "They match the list." },
    { id: "round", title: "Rounded twice", gate: "all", status: "confirmed", children: [
      { id: "item", title: "Item rounded", status: "confirmed", reason: "Line 41.", at: 31_000, files: ["total.ts"], evidence: { kind: "Diff", source: "total.ts", content: "+ round once" } },
      { id: "coupon", title: "Half a cent", status: "confirmed" },
    ] },
    { id: "tax", title: "Wrong tax" },
  ],
};
/** The same search with the second half of "Rounded twice" still open */
const half: Failure = { ...failure, children: failure.children!.map((c) => (c.id === "round" ? { ...c, status: "checking", children: [c.children![0], { ...c.children![1], status: "open" } as Cause] } as Cause : c)) };
const item = (name: string) => screen.getByRole("treeitem", { name: new RegExp(`^(Failed )?${name}`) });
const settle = () => act(async () => {});

it("puts causes in reading order, and finds the way up from every root cause", () => {
  expect(causeOrder(failure).map((i) => [i.id, i.depth])).toEqual([["cent", 0], ["prices", 1], ["round", 1], ["item", 2], ["coupon", 2], ["tax", 1]]);
  expect(rootCauses(failure)).toEqual({ roots: ["item", "coupon"], path: new Set(["round", "item", "coupon", "cent"]) });
  // Confirmed, but what it is part of isn't: that explains nothing yet
  expect(rootCauses(half)).toEqual({ roots: [], path: new Set() });
});

it("shows the reason of everything that was ruled out, and says when there is none", () => {
  const { rerender } = render(<RootCauseTree failure={failure} />);
  expect(item("Old prices").textContent).toContain("Ruled out. They match the list.");
  const broken = { id: "x", title: "Old prices", status: "ruled-out" } as unknown as Cause;
  rerender(<RootCauseTree failure={{ id: "f", title: "F", children: [broken] }} />);
  expect(item("Old prices").textContent).toContain("Ruled out. No reason was given.");
  expect(screen.getByText("Everything ruled out, no cause found")).toBeTruthy();
});

it("writes whether any or all must hold, on the card and between the cards", () => {
  render(<RootCauseTree failure={failure} />);
  expect(screen.getByText("Any is enough")).toBeTruthy();
  expect(screen.getByText("All must hold")).toBeTruthy();
  expect(item("A cent off").textContent).toContain("Of the 3 below: Any is enough");
  expect(item("Rounded twice").textContent).toContain("Of the 2 below: All must hold");
});

it("names root causes only once the whole way up is confirmed", () => {
  const { rerender } = render(<RootCauseTree failure={half} />);
  expect(item("Item rounded").textContent).toContain("Confirmed. Line 41.");
  expect(screen.getByText("2 of 5 checked")).toBeTruthy();
  rerender(<RootCauseTree failure={failure} />);
  expect(item("Item rounded").textContent).toContain("Root cause. Line 41.");
  expect(item("Rounded twice").textContent).toContain("Confirmed");
  expect(screen.getByText("2 causes found")).toBeTruthy();
});

it("is one tab stop with arrow keys, and Enter shows the evidence", async () => {
  render(<RootCauseTree failure={failure} />);
  expect(screen.getAllByRole("treeitem").filter((t) => t.tabIndex === 0)).toEqual([item("A cent off")]);
  item("A cent off").focus();
  fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
  fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  expect(document.activeElement).toBe(item("Item rounded"));
  fireEvent.click(document.activeElement!);
  const card = screen.getByRole("dialog", { name: "Item rounded" });
  expect(card.textContent).toContain("+ round once");
  expect(within(card).getByText("0:31")).toBeTruthy();
  expect(within(card).getByText("Diff, total.ts")).toBeTruthy();
  // Nothing to press without a handler
  expect(within(card).queryByRole("button", { name: /Fix|Retry/ })).toBeNull();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await settle();
  expect(document.activeElement).toBe(item("Item rounded"));
});

it("offers Fix and Retry on a root cause only, sends once and says why it failed", async () => {
  let fail = (_: Error) => {};
  const onFix = vi.fn(() => new Promise((_, no) => (fail = no)));
  const onRetry = vi.fn();
  render(<RootCauseTree failure={failure} onFix={onFix} onRetry={onRetry} defaultOpen="round" />);
  expect(screen.queryByRole("button", { name: "Fix it" })).toBeNull();
  fireEvent.click(item("Item rounded"));
  fireEvent.click(screen.getByRole("button", { name: "Fix it" }));
  fireEvent.click(screen.getByRole("button", { name: /Fix it/ }));
  expect(onFix.mock.calls).toEqual([["item"]]);
  await act(async () => fail(new Error("The branch is protected")));
  expect(screen.getByRole("alert").textContent).toBe("The branch is protected");
  const retry = screen.getByRole("button", { name: "Retry from here" });
  retry.focus();
  fireEvent.click(retry);
  await settle();
  expect(onRetry.mock.calls).toEqual([["item"]]);
  expect(screen.getByText("Retry started")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Retry from here" })).toBeNull();
  expect(document.activeElement).not.toBe(document.body);
});

it("leaves a controlled card to its owner", () => {
  const onOpenChange = vi.fn();
  render(<RootCauseTree failure={failure} open={null} onOpenChange={onOpenChange} />);
  fireEvent.click(item("Wrong tax"));
  expect(onOpenChange.mock.calls).toEqual([["tax"]]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("cuts too many, but never what is being checked or what it stands under", () => {
  const many: Failure = { id: "f", title: "Failure", children: Array.from({ length: 12 }, (_, i): Cause => ({ id: `c${i}`, title: `Idea ${i}`, children: i === 9 ? [{ id: "deep", title: "Deep", status: "checking" }] : [] })) };
  render(<RootCauseTree failure={many} limit={4} />);
  expect(screen.getAllByRole("treeitem").map((t) => t.querySelector(".ds-node__name")!.textContent)).toEqual(["Failure", "Idea 0", "Idea 1", "Idea 2", "Idea 9", "Deep"]);
  fireEvent.click(screen.getByRole("button", { name: "8 more" }));
  expect(screen.getAllByRole("treeitem")).toHaveLength(14);
});

it("shows none, none yet and a failure without ideas", () => {
  const { container, rerender } = render(<RootCauseTree />);
  expect(screen.getByText(/Nothing to explain/)).toBeTruthy();
  expect(screen.queryByText(/checked/)).toBeNull();
  rerender(<RootCauseTree loading />);
  expect(container.querySelectorAll(".ds-node")).toHaveLength(4);
  expect(screen.queryByRole("treeitem")).toBeNull();
  rerender(<RootCauseTree failure={{ id: "f", title: "Alone" }} />);
  expect(screen.getByText(/No ideas yet/)).toBeTruthy();
});

describe("in a wide place", () => {
  let width = 760;
  beforeEach(() => {
    width = 760;
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  });
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);
  const lit = (c: HTMLElement) => [...c.querySelectorAll<SVGElement>(".ds-wire")].filter((w) => w.style.color === "var(--ds-wire-active)").length;

  it("lights the way up when a cause is confirmed, with one light per cause, and another one while pointing", () => {
    const { container, rerender } = render(<RootCauseTree failure={half} />);
    expect(container.querySelectorAll(".ds-wire")).toHaveLength(5);
    // Only what is being checked
    expect(lit(container)).toBe(1);
    rerender(<RootCauseTree failure={failure} />);
    expect(lit(container)).toBe(3);
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(2);
    fireEvent.pointerEnter(item("Wrong tax"));
    expect(lit(container)).toBe(1);
  });

  it("makes cards narrower before it becomes a list", () => {
    width = 700;
    const four: Failure = { ...failure, children: Array.from({ length: 4 }, (_, i): Cause => ({ id: `${i}`, title: `Idea ${i}` })) };
    const { container, rerender } = render(<RootCauseTree failure={{ ...four, children: four.children!.slice(1) }} />);
    expect((item("Idea 1") as HTMLElement).style.width).toBe("212px");
    width = 740;
    rerender(<RootCauseTree key="again" failure={four} />);
    expect((item("Idea 1") as HTMLElement).style.width).toBe("168px");
    width = 600;
    rerender(<RootCauseTree key="list" failure={four} />);
    expect(container.querySelector("[data-wide]")).toBeNull();
  });
});
