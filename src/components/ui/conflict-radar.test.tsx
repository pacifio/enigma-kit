// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConflictRadar, mergeState, type RadarAgent, type RadarFile } from "./conflict-radar";

const agents: RadarAgent[] = [{ id: "c", name: "Coder" }, { id: "t", name: "Tester" }, { id: "w", name: "Writer" }];
const file = (path: string, ...ids: string[]): RadarFile => ({ path, edits: ids.map((agentId, i) => ({ agentId, lines: [i * 10 + 1, i * 10 + 5], summary: `Way of ${agentId}` })) });
const files = [file("docs/calm.md", "w"), file("src/a.ts", "c", "t"), file("src/b.ts", "t", "w")];

describe("mergeState", () => {
  const reason = (f: RadarFile[], a: RadarAgent[] = agents, picks = {}) => mergeState(f, a, picks).reason;
  const with_ = (status: RadarAgent["status"], ...ids: string[]) => agents.map((a) => (ids.includes(a.id) ? { ...a, status } : a));
  it("says in a sentence what is missing", () => {
    expect(reason(files)).toBe("2 conflicts left");
    expect(reason(files, agents, { "src/a.ts": "c" })).toBe("1 conflict left");
    expect(reason(files, agents, { "src/a.ts": "c", "src/b.ts": "w" })).toBeUndefined();
    expect(reason([files[0]], with_("running", "c"))).toBe("Coder is still working");
    expect(reason([files[0]], with_("running", "c", "t"))).toBe("Coder and Tester are still working");
    expect(reason([files[0]], with_("running", "c", "t", "w"))).toBe("3 agents are still working");
    expect(reason(files, with_("waiting", "c"))).toBe("2 conflicts left and Coder waits for you");
    expect(reason([])).toBe("Nothing to merge yet");
  });
  it("doesn't trust an agent that is done but still writes, nor a pick for somebody who is gone", () => {
    expect(reason([{ path: "x", edits: [{ agentId: "t", active: true }] }])).toBe("Tester is still working");
    expect(reason(files, agents, { "src/a.ts": "w", "src/b.ts": "w" })).toBe("1 conflict left");
  });
  it("counts one agent in two places as one side", () => expect(reason([file("x", "c", "c")])).toBeUndefined());
  it("lets an agent that stopped or failed not block the rest", () => expect(reason([files[0]], with_("failed", "c"))).toBeUndefined());
  it("isn't fooled by a file named like a part of every object", () => expect(reason([file("constructor", "c", "t")])).toBe("1 conflict left"));
});

describe("ConflictRadar", () => {
  const show = (more: Partial<Parameters<typeof ConflictRadar>[0]> = {}) => <ConflictRadar agents={agents} files={files} onMerge={() => {}} {...more} />;
  const merge = () => screen.getByRole("button", { name: "Merge" });
  const why = () => document.getElementById(merge().getAttribute("aria-describedby")!)!.textContent;
  const row = (name: RegExp) => screen.getByRole("button", { name });
  const heads = () => screen.getAllByRole("rowheader").map((h) => h.textContent);

  it("explains the button that is off, and turns it on with the last pick", () => {
    const onMerge = vi.fn();
    render(show({ onMerge }));
    expect(merge().getAttribute("aria-disabled")).toBe("true");
    // It can be reached with Tab, or nobody would hear why
    expect((merge() as HTMLButtonElement).disabled).toBe(false);
    expect(why()).toBe("2 conflicts left");
    fireEvent.click(merge());
    expect(onMerge).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: /Coder/ }));
    expect(why()).toBe("1 conflict left");
    fireEvent.click(screen.getByRole("button", { name: "Next conflict" }));
    fireEvent.click(screen.getByRole("radio", { name: /Writer/ }));
    expect(why()).toBe("All conflicts are settled");
    expect(merge().getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(merge());
    expect(onMerge).toHaveBeenCalledWith({ "src/a.ts": "c", "src/b.ts": "w" });
  });

  it("is a real table, conflicts first and the calm ones counted", () => {
    render(show());
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["File", "Coder", "Tester", "Writer"]);
    expect(heads()).toEqual(["a.tssrc, conflict of 2 agents", "b.tssrc, conflict of 2 agents", "1 without a conflictShow"]);
    fireEvent.click(row(/1 without a conflict/));
    expect(heads()[3]).toBe("calm.mddocs");
    const cells = within(screen.getAllByRole("row")[1]).getAllByRole("cell").map((c) => c.textContent);
    expect(cells).toEqual(["Lines 1–5", "Lines 11–15", "No change"]);
  });

  it("marks who is kept and who isn't, and opens it again with Undo", () => {
    const onResolve = vi.fn();
    render(show({ onResolve }));
    fireEvent.click(screen.getByRole("radio", { name: /Tester/ }));
    expect(onResolve).toHaveBeenLastCalledWith("src/a.ts", "t");
    expect(within(screen.getAllByRole("row")[1]).getAllByRole("cell").map((c) => c.textContent)).toEqual(["Lines 1–5, not kept", "Lines 11–15, kept", "No change"]);
    expect(heads()[0]).toBe("a.tssrc, settled, Tester is kept");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onResolve).toHaveBeenLastCalledWith("src/a.ts", null);
    expect(why()).toBe("2 conflicts left");
  });

  it("keeps the file column in place, and gives six agents room to scroll", () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, name: `Agent ${i}` }));
    render(show({ agents: six, files: [file("x", "0", "5")] }));
    expect(getComputedStyle(screen.getAllByRole("rowheader")[0]).position).toBe("sticky");
    expect(getComputedStyle(screen.getAllByRole("columnheader")[0]).position).toBe("sticky");
    expect(document.querySelector<HTMLElement>(".ds-table__in")!.style.minWidth).toBe("864px");
  });

  it("picks only when asked to: arrows look, Space decides", () => {
    const onResolve = vi.fn();
    render(show({ onResolve }));
    const [coder, tester] = screen.getAllByRole("radio");
    expect([coder.tabIndex, tester.tabIndex]).toEqual([0, -1]);
    act(() => coder.focus());
    fireEvent.keyDown(coder, { key: "ArrowDown" });
    expect(document.activeElement).toBe(tester);
    expect(onResolve).not.toHaveBeenCalled();
    fireEvent.keyDown(tester, { key: " " });
    expect(onResolve).toHaveBeenCalledWith("src/a.ts", "t");
    expect(tester.getAttribute("aria-checked")).toBe("true");
  });

  it("has one stop for the files, and Escape shuts the open one", () => {
    render(show());
    expect(document.querySelectorAll('tbody [tabindex="0"]').length).toBe(1);
    act(() => row(/a\.ts/).focus());
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(row(/b\.ts/));
    expect(row(/b\.ts/).getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(row(/b\.ts/).getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(row(/b\.ts/));
  });

  it("follows controlled picks and says when a merge fails", async () => {
    const all = { "src/a.ts": "c", "src/b.ts": "w" };
    const { rerender } = render(show({ resolved: {} }));
    fireEvent.click(screen.getByRole("radio", { name: /Coder/ }));
    expect(why()).toBe("2 conflicts left");
    rerender(show({ resolved: all, onMerge: () => Promise.reject(new Error("Main has moved on. Update the branches first.")) }));
    await act(async () => { fireEvent.click(merge()); });
    expect(screen.getByRole("alert").textContent).toBe("Main has moved on. Update the branches first.");
    rerender(show({ resolved: all, merged: true }));
    expect(screen.queryByRole("button", { name: "Merge" })).toBeNull();
    expect(screen.getAllByText("Merged").length).toBeGreaterThan(0);
  });

  it("draws only a part of a thousand files", () => {
    render(show({ files: Array.from({ length: 1000 }, (_, i) => file(`f${i}.ts`, "c", "t")) }));
    expect(screen.getAllByRole("rowheader").length).toBeLessThan(100);
    expect(why()).toBe("1,000 conflicts left");
  });
});
