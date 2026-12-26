// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentOrgChart, orgTree, ownerOf, type OrgEscalation, type OrgMember } from "./agent-org-chart";

const person = (id: string, parentId?: string): OrgMember => ({ id, kind: "person", name: id.toUpperCase(), parentId });
const agent = (id: string, parentId?: string): OrgMember => ({ id, kind: "agent", name: id, parentId });
const team = [person("lena"), person("noah", "lena"), person("mira", "lena"), agent("refunds", "noah"), agent("lead", "mira"), agent("tester", "lead"), agent("stray", "gone")];
const card = (id: string) => document.querySelector<HTMLElement>(`[data-node="${id}"]`)!;
const refund: OrgEscalation = { id: "e1", from: "refunds", title: "Refund $240?" };
const reset: OrgEscalation = { id: "e2", from: "tester", title: "Reset the database?" };
const approve = () => screen.getByRole("button", { name: /^Approve/ });

describe("who is above whom", () => {
  it("finds the nearest person, also through other agents", () => {
    expect(ownerOf(team, "tester")?.id).toBe("mira");
    expect(ownerOf(team, "noah")?.id).toBe("lena");
    expect(ownerOf(team, "stray")).toBeUndefined();
    expect(ownerOf([agent("a", "b"), agent("b", "a")], "a")).toBeUndefined();
  });

  it("puts every agent under a person or in the open, and loses nobody in a circle", () => {
    const { roots, loose } = orgTree([...team, agent("x", "y"), agent("y", "x"), person("p", "q"), person("q", "p")]);
    expect(roots.map((r) => r.member.id)).toEqual(["lena", "p"]);
    expect(roots[1].kids.map((k) => k.member.id)).toEqual(["q"]);
    expect(loose.map((m) => m.id)).toEqual(["stray", "x", "y"]);
  });
});

it("flags an agent without a person, and says how many there are", () => {
  render(<AgentOrgChart members={team} />);
  const list = screen.getByRole("list", { name: "Agents without an owner" });
  expect(within(list).getAllByRole("listitem").map((l) => l.dataset.node)).toEqual(["stray"]);
  expect(card("stray").textContent).toContain("No owner");
  expect(card("refunds").textContent).not.toContain("No owner");
  expect(screen.getByText("3 people, 4 agents, 1 without an owner")).toBeTruthy();
});

describe("a request", () => {
  it("lands on the nearest person and is answered there, once", async () => {
    let done = () => {};
    const onAnswer = vi.fn(() => new Promise<void>((r) => (done = r)));
    render(<AgentOrgChart members={team} escalations={[reset]} onAnswer={onAnswer} />);
    expect(within(card("mira")).getByText("Reset the database?")).toBeTruthy();
    expect(card("tester").textContent).toContain("Needs you");
    approve().focus();
    fireEvent.click(approve());
    fireEvent.click(approve());
    expect(onAnswer.mock.calls).toEqual([[reset, "approved"]]);
    await act(async () => done());
    expect(screen.queryByText("Reset the database?")).toBeNull();
    expect(card("tester").textContent).not.toContain("Needs you");
    expect(document.activeElement).toBe(card("mira"));
  });

  it("stays and says why when the answer fails", async () => {
    render(<AgentOrgChart members={team} escalations={[refund]} onAnswer={() => Promise.reject(new Error("The payment service is down."))} />);
    fireEvent.click(screen.getByRole("button", { name: /^Deny/ }));
    await waitFor(() => expect(within(card("noah")).getByRole("alert").textContent).toBe("The payment service is down."));
    expect(approve()).toBeTruthy();
  });

  it("goes to a named person, or stays with an agent nobody owns", () => {
    render(<AgentOrgChart members={team} escalations={[{ ...refund, to: "lena" }, { id: "s", from: "stray", title: "Go on?" }]} />);
    expect(card("lena").textContent).toContain("Refund $240?");
    expect(card("stray").textContent).toContain("Go on?");
    // Without a handler there is nothing to press
    expect(screen.queryByRole("button", { name: /^Approve/ })).toBeNull();
  });

  it("isn't answered by the second half of a double click", async () => {
    const onAnswer = vi.fn();
    render(<AgentOrgChart members={team} escalations={[refund, { ...refund, id: "e9", title: "Refund $88?" }]} onAnswer={onAnswer} />);
    expect(card("noah").textContent).toContain("1 more after this");
    await act(async () => void fireEvent.click(approve(), { detail: 1 }));
    await act(async () => void fireEvent.click(approve(), { detail: 2 }));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(card("noah").textContent).toContain("Refund $88?");
  });

  it("is announced", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<AgentOrgChart members={team} />);
    rerender(<AgentOrgChart members={team} escalations={[reset]} />);
    act(() => void vi.advanceTimersByTime(1_000));
    expect(container.querySelector("[role=status]")!.textContent).toBe("tester asks MIRA: Reset the database?");
    vi.useRealTimers();
  });
});

it("is one tree with one tab stop, folds with the arrows and opens details with Enter", () => {
  const onFoldedChange = vi.fn();
  render(<AgentOrgChart members={team.slice(0, 6)} onFoldedChange={onFoldedChange} />);
  const items = () => within(screen.getByRole("tree")).getAllByRole("treeitem").map((t) => t.dataset.node);
  expect(items()).toEqual(["lena", "noah", "refunds", "mira", "lead", "tester"]);
  expect(document.querySelectorAll(".ds-node[tabindex='0']")).toHaveLength(1);
  card("mira").focus();
  fireEvent.keyDown(card("mira"), { key: "ArrowLeft" });
  expect(items()).toEqual(["lena", "noah", "refunds", "mira"]);
  expect(card("mira").textContent).toContain("2 agents");
  expect(onFoldedChange).toHaveBeenLastCalledWith(["mira"]);
  fireEvent.keyDown(card("mira"), { key: "ArrowRight" });
  fireEvent.keyDown(card("mira"), { key: "ArrowRight" });
  expect(document.activeElement).toBe(card("lead"));
  fireEvent.keyDown(card("lead"), { key: "Enter" });
  expect(screen.getByRole("dialog", { name: "lead" }).textContent).toContain("OwnerMIRA");
});

it("cuts a long column, but not whoever asks", () => {
  const many = [person("p"), ...Array.from({ length: 12 }, (_, i) => ({ ...agent(`a${i}`, "p"), status: i === 7 ? ("failed" as const) : undefined }))];
  render(<AgentOrgChart members={many} limit={3} escalations={[{ id: "z", from: "a9", title: "Go?" }]} />);
  expect(card("a9")).toBeTruthy();
  expect(card("a7")).toBeTruthy();
  expect(card("a5")).toBeNull();
  fireEvent.click(screen.getByRole("treeitem", { name: "7 more agents" }));
  expect(card("a5")).toBeTruthy();
});

it("says so when there is nobody, and shows bones while it loads", () => {
  const { container, rerender } = render(<AgentOrgChart members={[]} />);
  expect(screen.getByText(/Nobody here yet/)).toBeTruthy();
  rerender(<AgentOrgChart members={[]} loading />);
  expect(screen.queryByText(/Nobody here yet/)).toBeNull();
  expect(container.querySelectorAll(".ds-node").length).toBeGreaterThan(3);
});

describe("in a wide place", () => {
  beforeEach(() => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);
  const lights = (c: HTMLElement) => c.querySelectorAll(".ds-wire-light");

  it("sends one light up for a new request, and none for the ones there from the start", () => {
    const { container, rerender } = render(<AgentOrgChart members={team} escalations={[refund]} />);
    expect(lights(container)).toHaveLength(0);
    rerender(<AgentOrgChart members={team} escalations={[refund, reset]} />);
    expect(lights(container)).toHaveLength(1);
    // From the tester past the lead to Mira: both ways lie on its line
    expect(container.querySelectorAll('.ds-wire[style*="--ds-orange"]')).toHaveLength(3);
  });

  it("folds the quiet branch when there is no room, and another one when that is opened", () => {
    const big = [person("top"), ...["n", "s"].flatMap((a) => [person(a, "top"), ...[1, 2, 3].flatMap((i) => [person(`${a}${i}`, a), agent(`${a}${i}x`, `${a}${i}`)])])];
    render(<AgentOrgChart members={big} escalations={[{ id: "q", from: "n2x", title: "Go?" }]} />);
    expect(document.querySelector("[data-wide]")).toBeTruthy();
    expect([!!card("n2"), !!card("s2")]).toEqual([true, false]);
    expect(card("s").textContent).toContain("3 people, 3 agents");
    fireEvent.keyDown(card("s"), { key: "ArrowRight" });
    expect([!!card("n2"), !!card("s2")]).toEqual([false, true]);
    expect(card("n").textContent).toContain("1 request");
    expect(document.querySelector("[data-wide]")).toBeTruthy();
  });
});
