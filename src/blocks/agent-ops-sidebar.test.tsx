// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AgentOpsSidebar, readHours, type AgentOpsSidebarProps, type OpsAgent } from "./agent-ops-sidebar";

const agents: OpsAgent[] = [{ id: "scout", name: "Scout", on: true, status: "running", runsToday: 64 }, { id: "ledger", name: "Ledger", on: true, runsToday: 12 }];
const hours = Array.from({ length: 24 }, (_, i) => ({ at: new Date(2026, 11, 26, i).getTime(), runs: i, failed: i === 23 ? 3 : 0 }));
const base = { workspace: { name: "Nordwind" }, places: [{ id: "runs", label: "Runs" }], agents };
const flip = (name: string) => screen.getByRole("switch", { name }) as HTMLInputElement;

/** An app that shows the same agents in a second place */
function App({ save, ...props }: Partial<AgentOpsSidebarProps> & { save?: (id: string, on: boolean) => unknown }) {
  const [list, setList] = useState(agents);
  const toggle = (id: string, on: boolean) => { setList((all) => all.map((a) => (a.id === id ? { ...a, on } : a))); return save?.(id, on); };
  return <><AgentOpsSidebar {...base} {...props} agents={list} onToggleAgent={toggle} /><AgentOpsSidebar {...base} workspace={{ name: "Second" }} agents={list} onToggleAgent={toggle} /><button onClick={() => toggle("scout", false)}>From elsewhere</button></>;
}

it("reads hours without making anything up", () => {
  const { all, runs, failed } = readHours([...hours, { at: 1, runs: 2, failed: 9 }, { at: 2, runs: NaN, failed: -1 }]);
  expect(all).toHaveLength(24);
  expect(all.slice(-2).map((h) => [h.runs, h.failed])).toEqual([[2, 2], [0, 0]]);
  expect([runs, failed]).toEqual([hours.slice(2).reduce((n, h) => n + h.runs, 0) + 2, 5]);
});

describe("AgentOpsSidebar", () => {
  beforeAll(() => { Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 240 }); });

  it("changes every place at once, whichever one was used", async () => {
    const user = userEvent.setup();
    render(<App />);
    const both = () => screen.getAllByRole("switch", { name: "Ledger" }).map((s) => (s as HTMLInputElement).checked);
    act(() => screen.getAllByRole("switch", { name: "Ledger" })[0].focus());
    await user.keyboard(" ");
    expect(both()).toEqual([false, false]);
    await user.click(screen.getAllByRole("switch", { name: "Ledger" })[1]);
    expect(both()).toEqual([true, true]);
    await user.click(screen.getByText("From elsewhere"));
    expect(screen.getAllByRole("switch", { name: "Scout" }).map((s) => (s as HTMLInputElement).checked)).toEqual([false, false]);
    expect(screen.getAllByText("Paused")).toHaveLength(2);
  });

  it("never shows a state of its own", async () => {
    const onToggleAgent = vi.fn();
    render(<AgentOpsSidebar {...base} onToggleAgent={onToggleAgent} />);
    await userEvent.setup().click(flip("Scout"));
    expect(onToggleAgent.mock.calls).toEqual([["scout", false]]);
    expect(flip("Scout").checked).toBe(true);
  });

  it("says it is pausing, asks once, and says why it failed", async () => {
    const user = userEvent.setup();
    let fail!: (e: Error) => void;
    const onToggleAgent = vi.fn(() => new Promise((_, no) => { fail = no; }));
    render(<AgentOpsSidebar {...base} onToggleAgent={onToggleAgent} />);
    await user.click(flip("Scout"));
    expect(screen.getByText("Pausing…")).toBeTruthy();
    await user.click(flip("Scout"));
    expect(onToggleAgent).toHaveBeenCalledTimes(1);
    fail(new Error("It is writing"));
    await waitFor(() => expect(screen.getByTitle("It is writing")).toBeTruthy());
    expect(screen.queryByText("Pausing…")).toBeNull();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Scout: It is writing"), { timeout: 3000 });
  });

  it("reaches row and switch with Tab, and the next switch with the arrow keys", async () => {
    const user = userEvent.setup();
    render(<AgentOpsSidebar {...base} onToggleAgent={() => {}} defaultCurrent="scout" />);
    act(() => screen.getByRole("button", { name: /^Scout/ }).focus());
    await user.tab();
    expect(document.activeElement).toBe(flip("Scout"));
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Ledger/ }));
  });

  it("walks through the hours with the keys, and Esc hides the card", () => {
    render(<AgentOpsSidebar {...base} hours={hours} />);
    const chart = screen.getByRole("slider", { name: "Runs per hour" });
    fireEvent.keyDown(chart, { key: "End" });
    expect(chart.getAttribute("aria-valuetext")).toBe("11 PM: runs 23, failed 3");
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(chart.getAttribute("aria-valuetext")).toBe("10 PM: runs 22");
    fireEvent.keyDown(chart, { key: "Home" });
    expect(chart.getAttribute("aria-valuetext")).toContain("12 AM");
    const card = document.querySelector(".ds-tip");
    expect(card).toBeTruthy();
    fireEvent.keyDown(chart, { key: "Escape" });
    expect(document.querySelector(".ds-tip")).toBeNull();
  });

  it("keeps the very same icons when it collapses, and takes switches and chart out of the way", async () => {
    render(<AgentOpsSidebar {...base} hours={hours} onToggleAgent={() => {}} />);
    const nav = screen.getByRole("navigation", { name: "Nordwind" });
    const before = [...nav.querySelectorAll(".ds-side__list .ds-side__lead")];
    await userEvent.setup().click(screen.getByRole("button", { name: "Collapse menu" }));
    expect([...nav.querySelectorAll(".ds-side__list .ds-side__lead")]).toEqual(before);
    expect(screen.getByRole("switch", { name: "Scout", hidden: true }).closest("[inert]")).toBeTruthy();
    expect(screen.getByRole("slider", { hidden: true }).closest("[inert]")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Last 24 hours" }).filter((b) => !b.closest("[inert]"))).toHaveLength(1);
  });

  it("names the tools, and folds a long list of agents without hiding a failed one", () => {
    const tools = ["Mail", "Web", "Code", "Files", "Orders"].map((name) => ({ id: name, name, icon: null }));
    const many: OpsAgent[] = Array.from({ length: 30 }, (_, i) => ({ id: `a${i}`, name: `Agent ${i}`, on: true, status: i === 20 ? "failed" : undefined, tools: i ? undefined : tools }));
    render(<AgentOpsSidebar {...base} agents={many} />);
    expect(screen.getByRole("img", { name: "Works with Mail, Web, Code, Files, Orders" }).textContent).toBe("+2");
    expect(within(screen.getByRole("list", { name: "Pinned agents" })).getAllByRole("button")).toHaveLength(7);
    expect(screen.getByRole("button", { name: /Agent 20.*Failed/ })).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("explains an empty menu", () => {
    render(<AgentOpsSidebar {...base} agents={[]} hours={[]} />);
    expect(screen.getByText(/No agents here yet/)).toBeTruthy();
    expect(screen.getByText("No runs in this time. Each hour gets a bar here.")).toBeTruthy();
  });
});
