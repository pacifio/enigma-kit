// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentLedger, redoPlan, undoPlan, type LedgerEntry } from "./agent-ledger";

const entry = (id: string, at: number, dependsOn: string[] = [], more: Partial<LedgerEntry> = {}): LedgerEntry => ({ id, title: `Change ${id}`, agent: { id: "a", name: "Lead" }, at, dependsOn, ...more });
const chain = [entry("price", 1), entry("deals", 2, ["price"]), entry("page", 3, ["deals"]), entry("other", 4)];
const mail = entry("mail", 5, ["price"], { reversible: false });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const row = (id: string) => screen.getByRole("button", { name: new RegExp(`^Change ${id}`) });
const titles = () => [...document.querySelectorAll(".ds-ledger__title")].map((e) => e.textContent!.replace("Change ", ""));

describe("the plan", () => {
  it("takes along everything that builds on it, the last first", () => {
    expect(undoPlan(chain, "price")).toEqual({ ids: ["page", "deals", "price"], stays: [] });
    // The clock can lie: the order follows what builds on what, not the time
    expect(undoPlan([entry("a", 9), entry("b", 1, ["a"])], "a").ids).toEqual(["b", "a"]);
  });
  it("names what can't be taken back and leaves what builds on that", () => {
    const plan = undoPlan([...chain, mail, entry("reply", 6, ["mail"])], "price");
    expect(plan.ids).toEqual(["page", "deals", "price"]);
    expect(plan.stays.map((e) => e.id)).toEqual(["mail"]);
    expect(undoPlan([mail], "mail").ids).toEqual([]);
  });
  it("skips what is undone already, and survives a loop", () => {
    expect(undoPlan(chain, "price", ["page"]).ids).toEqual(["deals", "price"]);
    expect(undoPlan([entry("a", 1, ["b"]), entry("b", 2, ["a"])], "a").ids.sort()).toEqual(["a", "b"]);
  });
  it("brings back what a change builds on first", () => {
    expect(redoPlan(chain, "page", ["price", "deals", "page"]).ids).toEqual(["price", "deals", "page"]);
    expect(redoPlan(chain, "page", ["page"]).ids).toEqual(["page"]);
  });
});

describe("AgentLedger", () => {
  it("lights up what goes along while Undo is focused, and undoes all of it", async () => {
    const onUndo = vi.fn();
    const onUndoneChange = vi.fn();
    render(<AgentLedger entries={chain} now={9} onUndo={onUndo} onRedo={() => {}} onUndoneChange={onUndoneChange} />);
    expect(titles()).toEqual(["other", "page", "deals", "price"]);
    act(() => button("Undo 3: Change price").focus());
    expect(screen.getAllByText("Also undone")).toHaveLength(2);
    await act(async () => fireEvent.click(button("Undo 3: Change price")));
    expect(onUndo).toHaveBeenCalledExactlyOnceWith(["page", "deals", "price"]);
    expect(onUndoneChange).toHaveBeenCalledWith(["page", "deals", "price"]);
    // Still there, with a way back
    expect(titles()).toEqual(["other", "page", "deals", "price"]);
    expect(document.querySelectorAll("[data-undone]")).toHaveLength(3);
    expect(document.activeElement).toBe(button("Redo: Change price"));
    expect(button("Redo 3: Change page")).toBeTruthy();
  });

  it("names what stays before it acts", async () => {
    const onUndo = vi.fn();
    render(<AgentLedger entries={[...chain, mail]} now={9} onUndo={onUndo} />);
    act(() => button("Undo 3: Change price").focus());
    expect(within(row("mail")).getByText("Stays")).toBeTruthy();
    fireEvent.click(button("Undo 3: Change price"));
    expect(onUndo).not.toHaveBeenCalled();
    const list = screen.getByText(/can't be taken back:/).nextElementSibling!;
    expect(list.textContent).toBe("Change mail");
    await act(async () => fireEvent.click(button("Undo 3 changes")));
    expect(onUndo).toHaveBeenCalledWith(["page", "deals", "price"]);
  });

  it("names what is out of sight before it acts", () => {
    const onUndo = vi.fn();
    const many = [entry("base", 100), ...Array.from({ length: 20 }, (_, i) => entry(`n${i}`, 50 - i)), entry("hidden", 0, ["base"])];
    render(<AgentLedger entries={many} now={100} onUndo={onUndo} />);
    expect(titles()).toHaveLength(8);
    fireEvent.click(button("Undo 2: Change base"));
    expect(onUndo).not.toHaveBeenCalled();
    expect(screen.getByText("Undo takes along:").nextElementSibling!.textContent).toBe("Change hidden");
    fireEvent.click(button("Cancel"));
    expect(document.activeElement).toBe(row("base"));
    expect(row("base").getAttribute("aria-expanded")).toBe("false");
  });

  it("says that a change can't be undone instead of showing a button", () => {
    render(<AgentLedger entries={[mail]} now={9} onUndo={() => {}} />);
    expect(screen.getByText("Can't undo")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Undo/ })).toBeNull();
    fireEvent.click(row("mail"));
    expect(screen.getByText("This can't be taken back.")).toBeTruthy();
  });

  it("acts once, and changes nothing when it fails", async () => {
    let fail = (_: Error) => {};
    const onUndo = vi.fn(() => new Promise<void>((_, no) => (fail = no)));
    render(<AgentLedger entries={chain} now={9} onUndo={onUndo} />);
    fireEvent.click(button("Undo: Change other"));
    fireEvent.click(button("Undo: Change other"));
    fireEvent.click(button("Undo 3: Change price"));
    expect(onUndo).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("Billing is locked.")));
    expect(screen.getByRole("alert").textContent).toBe("Billing is locked.");
    expect(document.querySelectorAll("[data-undone]")).toHaveLength(0);
  });

  it("holds new changes back while someone is in the list", () => {
    const { rerender } = render(<AgentLedger entries={chain} now={9} onUndo={() => {}} />);
    act(() => row("page").focus());
    rerender(<AgentLedger entries={[...chain, entry("new", 7)]} now={9} onUndo={() => {}} />);
    expect(titles()).toEqual(["other", "page", "deals", "price"]);
    act(() => button("Show 1 new change").focus());
    expect(titles()).toHaveLength(4);
    fireEvent.click(button("Show 1 new change"));
    expect(titles()).toEqual(["new", "other", "page", "deals", "price"]);
    expect(document.activeElement).toBe(row("new"));
    rerender(<AgentLedger entries={[...chain, entry("new", 7), entry("last", 8)]} now={9} onUndo={() => {}} />);
    act(() => row("new").blur());
    expect(titles()[0]).toBe("last");
  });

  it("is one tab stop with arrows, and Escape closes", () => {
    render(<AgentLedger entries={chain} now={9} onUndo={() => {}} />);
    act(() => row("other").focus());
    fireEvent.keyDown(row("other"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(row("page"));
    expect([...document.querySelectorAll<HTMLElement>("ol button")].filter((b) => b.tabIndex === 0)).toEqual([row("page"), button("Undo: Change page")]);
    fireEvent.click(row("page"));
    fireEvent.keyDown(row("page"), { key: "Escape" });
    expect(row("page").getAttribute("aria-expanded")).toBe("false");
  });

  it("without handlers it only shows, and says what will be here", () => {
    const { rerender } = render(<AgentLedger entries={chain} now={9} />);
    expect(screen.queryByRole("button", { name: /^Undo/ })).toBeNull();
    rerender(<AgentLedger entries={[]} />);
    expect(screen.getByText(/Nothing changed yet/)).toBeTruthy();
  });
});
