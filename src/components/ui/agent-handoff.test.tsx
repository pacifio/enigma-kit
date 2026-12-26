// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { AgentHandoff, gapOf, type AgentHandoffProps, type HandoffStep } from "./agent-handoff";

const agents = ["Scout", "Coder", "Tester"].map((name) => ({ id: name.toLowerCase(), name }));
const item = (label: string, why?: string) => ({ id: label, label, why });
const fix: HandoffStep = { id: "fix", from: "scout", to: "coder", at: 31_000, task: "Fix it", carried: [item("total.ts")], lost: [item("The order", "Over the limit"), item("The log")] };
const prove: HandoffStep = { id: "prove", from: "coder", to: "tester", at: 47_000, task: "Prove it", carried: [item("The change"), item("The command")], lost: [] };
function Relay({ first = [fix, prove], ...rest }: Partial<AgentHandoffProps> & { first?: HandoffStep[] }) {
  const [list, setList] = useState(first);
  const edit = (id: string, to: (h: HandoffStep) => HandoffStep) => setList((l) => l.map((h) => (h.id === id ? to(h) : h)));
  return (
    <AgentHandoff
      agents={agents} handoffs={list} onReassign={(id, to) => edit(id, (h) => ({ ...h, to }))}
      onRestore={async (id, it) => edit(id, (h) => ({ ...h, carried: [...h.carried!, ...h.lost!.filter((x) => x.id === it)], lost: h.lost!.filter((x) => x.id !== it) }))} {...rest}
    />
  );
}
const card = (id: string) => document.querySelector<HTMLElement>(`[data-card="${id}"]`)!;
const gap = (a: string, b: string) => screen.getByRole("group", { name: `Between ${a} and ${b}` });

describe("gapOf", () => {
  it("hangs a handoff next to whoever gets it, on the side it comes from", () => {
    expect(gapOf(agents, "scout", "coder")).toBe(0);
    expect(gapOf(agents, "scout", "tester")).toBe(1);
    expect(gapOf(agents, "tester", "scout")).toBe(0);
    expect(gapOf(agents, "tester", "coder")).toBe(1);
    expect(gapOf(agents, "coder", "coder")).toBeNull();
    expect(gapOf(agents, "coder", "nobody")).toBeNull();
  });
});

describe("AgentHandoff", () => {
  it("says that everything arrived instead of leaving a gap", () => {
    render(<Relay />);
    expect(within(card("prove")).getByRole("button", { name: /^Everything arrived ?, 2 things$/ })).toBeTruthy();
    expect(within(card("fix")).queryByText(/Everything arrived/)).toBeNull();
    expect(within(card("fix")).getByText("2 of 3 got lost")).toBeTruthy();
  });

  it("tells nothing to pass on from nothing written down", () => {
    render(<Relay first={[{ ...prove, carried: [], lost: [] }, { ...fix, carried: undefined, lost: undefined }]} />);
    expect(within(card("prove")).getByText("There was nothing to pass on")).toBeTruthy();
    expect(within(card("fix")).getByText("Nobody wrote down what went along")).toBeTruthy();
    expect(screen.getByText("2 handoffs, nothing known to be lost")).toBeTruthy();
    expect(screen.queryByText(/Everything arrived/)).toBeNull();
  });

  it("adds back what got lost, one after the other, until everything arrived", async () => {
    render(<Relay />);
    const add = (label: string) => act(async () => { const b = screen.getByRole("button", { name: `Add back ${label}` }); b.focus(); fireEvent.click(b); });
    await add("The order");
    expect(within(card("fix")).getByText("1 of 3 got lost")).toBeTruthy();
    expect(card("fix").contains(document.activeElement)).toBe(true);
    await add("The log");
    expect(within(card("fix")).getByRole("button", { name: /^Everything arrived ?, 3 things$/ })).toBeTruthy();
    expect(screen.getByText("2 handoffs, nothing got lost")).toBeTruthy();
  });

  it("says why something can't be added back, and keeps it", async () => {
    render(<Relay onRestore={() => Promise.reject(new Error("The file is gone."))} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add back The log" })));
    expect(screen.getByRole("alert").textContent).toBe("The file is gone.");
    expect(within(card("fix")).getByText("The log")).toBeTruthy();
  });

  it("gives a task to another agent by keyboard, and previews who gets it", () => {
    const onReassign = vi.fn();
    render(<Relay onReassign={onReassign} />);
    act(() => screen.getByRole("button", { name: "Reassign Fix it" }).focus());
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    press(" ");
    press("ArrowLeft"); // Scout handed it over, so there is nowhere to go on that side
    expect(screen.queryByText(/Would take over/)).toBeNull();
    press("ArrowRight");
    expect(within(screen.getByRole("group", { name: "Tester" })).getByText("Would take over Fix it")).toBeTruthy();
    press("Enter");
    expect(onReassign).toHaveBeenCalledExactlyOnceWith("fix", "tester");
  });

  it("gives a task to another agent from the list, and keeps the focus on it", () => {
    render(<Relay />);
    fireEvent.click(screen.getByRole("button", { name: "Reassign Fix it" }));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Tester"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Tester" }));
    expect(gap("Coder", "Tester").contains(card("fix"))).toBe(true);
    expect(within(card("fix")).getByText("From Scout")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Reassign Fix it" }));
    expect(within(gap("Scout", "Coder")).getByText("Nothing passed on yet")).toBeTruthy();
  });

  it("folds many, and says what the hidden ones lost", () => {
    render(<Relay first={Array.from({ length: 10 }, (_, i) => ({ ...fix, id: `${i}`, at: i }))} />);
    expect(document.querySelectorAll("[data-card]")).toHaveLength(3);
    expect(document.querySelector<HTMLElement>("[data-card]")!.dataset.card).toBe("9"); // the latest
    fireEvent.click(screen.getByRole("button", { name: "7 more, 14 things lost" }));
    expect(document.querySelectorAll("[data-card]")).toHaveLength(10);
  });

  it("can only be read without handlers", () => {
    render(<AgentHandoff agents={agents} handoffs={[fix]} />);
    expect(screen.queryByRole("button", { name: /Reassign|Add back/ })).toBeNull();
  });
});
