// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentBoard, boardLinks, boardTrace, type AgentBoardProps, type BoardAgent, type BoardUpdate } from "./agent-board";

const agents: BoardAgent[] = [{ id: "b", name: "Builder", status: "running" }, { id: "t", name: "Tester" }];
const projects = [{ id: "api", name: "billing-api", source: "Code host" }, { id: "ui", name: "Design system" }];
const outputs = [{ id: "prs", name: "Pull requests" }];
const updates: BoardUpdate[] = [
  { id: "1", agent: "b", project: "api", text: "Opened the retry", output: "prs", ref: "#1" },
  { id: "2", agent: "b", project: "api", text: "Capped the retry", output: "prs", ref: "#2" },
  { id: "3", agent: "t", project: "ui", text: "Checked the select" },
];
const show = (props: Partial<AgentBoardProps> = {}) => <AgentBoard agents={agents} projects={projects} outputs={outputs} updates={updates} {...props} />;
const card = (node: string) => document.querySelector<HTMLElement>(`[data-node="${node}"]`)!;
const near = () => [...document.querySelectorAll<HTMLElement>(".ds-node[data-near]")].map((n) => n.dataset.node);
const settle = () => act(async () => {});

it("joins each pair once, however many updates it had", () => {
  expect(boardLinks({ agents, projects, outputs, updates }).map((l) => l.id)).toEqual(["agent b > project api", "project api > output prs", "agent t > project ui"]);
  // Nothing to somebody who isn't on the board
  expect(boardLinks({ agents: agents.slice(1), projects, outputs, updates }).map((l) => l.id)).toEqual(["project api > output prs", "agent t > project ui"]);
  expect(boardLinks({ agents, projects: [{ ...projects[0], needs: { agent: "t", text: "" } }], updates: [], leads: [{ id: "m", name: "Mira", agents: ["b"] }] }).map((l) => l.id)).toEqual(["lead m > agent b", "agent t > project api"]);
});

it("puts the counts on the cards", () => {
  render(show());
  expect(card("project api").querySelector(".ds-board__last")!.textContent).toBe("BuilderCapped the retry");
  expect(card("agent b").textContent).toContain("2 updates");
  expect(card("project ui").textContent).toContain("1 update");
  expect(card("output prs").textContent).toContain("#2");
  expect(document.querySelector(".ds-diagram__sum")!.textContent).toBe("2 agents, 1 working, 2 projects");
});

it("follows the work of a card through the whole board, and not that of others", () => {
  const leads = [{ id: "m", name: "Mira", agents: ["b"] }, { id: "o", name: "Otto", agents: ["t"] }];
  const destinations = [{ id: "live", name: "Production", from: ["prs"] }];
  const all = [...updates, { id: "4", agent: "t", project: "api", text: "Read the logs" }];
  const links = boardLinks({ agents, projects, outputs, updates: all, leads, destinations });
  const trace = (at: string) => [...boardTrace(at, links, { updates: all, leads, destinations }).cards].sort();
  expect(trace("agent b")).toEqual(["agent b", "destination live", "lead m", "output prs", "project api"]);
  // Tester was at billing-api too, but nothing came out of that
  expect(trace("agent t")).toEqual(["agent t", "lead o", "project api", "project ui"]);
  expect(trace("destination live")).toEqual(["agent b", "destination live", "lead m", "output prs", "project api"]);
  expect(trace("project ui")).toEqual(["agent t", "lead o", "project ui"]);
});

it("can be traced from outside, and tells what the pointer is on", () => {
  const onHighlight = vi.fn();
  const { rerender } = render(show({ highlight: "ui", onHighlight }));
  expect(near()).toEqual(["agent t", "project ui"]);
  expect(card("agent b").dataset.dim).toBe("true");
  fireEvent.pointerEnter(card("agent b"));
  expect(onHighlight).toHaveBeenLastCalledWith("b");
  expect(near()).toEqual(["agent t", "project ui"]);
  rerender(show({ highlight: null, onHighlight }));
  expect(document.querySelector("[data-dim]")).toBeNull();
});

it("gives a project one bar per update, and lets only a new one grow", () => {
  const bars = () => [...card("project api").querySelectorAll<HTMLElement>(".ds-board__strip > i")];
  const { rerender } = render(show());
  expect(bars()).toHaveLength(14);
  expect(bars().filter((b) => b.style.background)).toHaveLength(2);
  expect(document.querySelector("[data-new]")).toBeNull();
  rerender(show({ updates: [...updates, { id: "4", agent: "t", project: "api", text: "Tested it" }] }));
  expect(bars()).toHaveLength(14);
  expect(bars().map((b) => b.dataset.new).filter(Boolean)).toHaveLength(1);
  expect(bars()[13].dataset.new).toBe("true");
  expect(card("project api").querySelector("[data-new] .ds-board__text")!.textContent).toBe("Tested it");
  rerender(show({ updates: Array.from({ length: 40 }, (_, i) => ({ id: `n${i}`, agent: "b", project: "api", text: `Step ${i}` })) }));
  expect(bars()).toHaveLength(14);
});

it("shows up to three marks at the foot of a project, and a number for the others", () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(760);
  const crew = Array.from({ length: 6 }, (_, i) => ({ id: `a${i}`, name: `Agent ${i}` }));
  const by = (n: number) => crew.slice(0, n).map((a, i) => ({ id: `${i}`, agent: a.id, project: "api", text: "Did it" }));
  const feet = () => card("project api").querySelector(".ds-board__faces")!;
  const { rerender } = render(show({ agents: crew, updates: by(3) }));
  expect([feet().children.length, feet().textContent]).toEqual([3, ""]);
  rerender(show({ agents: crew, updates: by(6) }));
  expect([feet().children.length, feet().textContent]).toEqual([2, "+4"]);
  vi.restoreAllMocks();
});

it("takes an id that comes twice for the same update, and leaves no bars behind", () => {
  const { rerender } = render(show());
  const bars = () => card("project api").querySelectorAll(".ds-board__strip > i").length;
  for (let i = 0; i < 20; i++) rerender(show({ updates: [...updates, ...Array.from({ length: 12 }, (_, k) => ({ id: k % 2 ? "same" : `${i} ${k}`, agent: "b", project: "api", text: `Step ${i}` }))] }));
  expect(bars()).toBe(14);
  rerender(show({ updates: [...updates, { ...updates[0], text: "Closed the retry" }] }));
  expect(card("project api").textContent).toContain("2 updates");
});

it("traces from the keyboard as it does from the pointer", () => {
  render(show());
  fireEvent.pointerEnter(card("project api"));
  const pointed = near();
  expect(pointed).toEqual(["agent b", "project api", "output prs"]);
  fireEvent.pointerLeave(card("project api"));
  expect(near()).toEqual([]);
  act(() => card("project api").focus());
  expect(near()).toEqual(pointed);
  act(() => card("project api").blur());
  expect(near()).toEqual([]);
});

it("is one tab stop, and every card is within reach of the arrows", () => {
  render(show());
  const stops = () => [...document.querySelectorAll<HTMLElement>("[data-node]")].filter((c) => c.tabIndex === 0).map((c) => c.dataset.node);
  expect(stops()).toEqual(["agent b"]);
  act(() => card("agent b").focus());
  fireEvent.keyDown(card("agent b"), { key: "End" });
  expect(document.activeElement).toBe(card("output prs"));
  fireEvent.keyDown(card("output prs"), { key: "ArrowUp" });
  expect(document.activeElement).toBe(card("project ui"));
  expect(stops()).toEqual(["project ui"]);
});

it("colors only the project that needs somebody, leads there, and lets them review it", async () => {
  const onReview = vi.fn().mockRejectedValueOnce(new Error("Not your team"));
  render(show({ onReview, projects: [projects[0], { ...projects[1], needs: { agent: "t", text: "Sign off the move" } }] }));
  expect([...document.querySelectorAll<HTMLElement>(".ds-board__needs")].map((c) => c.dataset.node)).toEqual(["project ui"]);
  expect(within(card("project ui")).getByText("Needs you")).toBeTruthy();
  expect(card("project ui").querySelector(".ds-board__last")!.textContent).toBe("Tester asksSign off the move");
  fireEvent.click(screen.getByRole("button", { name: "1 sign-off for you" }));
  expect(document.activeElement).toBe(card("project ui"));
  const review = screen.getByRole("button", { name: "Review Design system" });
  expect(review.closest(".ds-node")).toBeNull();
  fireEvent.click(review);
  await settle();
  expect(onReview).toHaveBeenCalledWith("ui");
  expect(within(card("project ui")).getByRole("alert").textContent).toBe("Not your team");
});

it("opens what happened on a card, newest first", async () => {
  const onOpenChange = vi.fn();
  render(show({ onOpenChange }));
  fireEvent.click(card("agent b"));
  expect(onOpenChange).toHaveBeenLastCalledWith("b");
  const dialog = screen.getByRole("dialog", { name: "Builder" });
  expect(within(dialog).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Capped the retrybilling-api, #2", "Opened the retrybilling-api, #1"]);
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await settle();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("says who works where when there are no wires, and leaves out empty rows", () => {
  render(show({ outputs: undefined }));
  expect(card("project api").querySelector(".ds-board__along")!.textContent).toBe("With Builder");
  expect(screen.getAllByRole("list").map((l) => l.getAttribute("aria-label"))).toEqual(["Agents", "Projects"]);
});

it("has words for nothing and an outline for loading", () => {
  const { container, rerender } = render(<AgentBoard agents={[]} projects={[]} updates={[]} />);
  expect(screen.getByText(/No agents yet/)).toBeTruthy();
  rerender(<AgentBoard agents={[]} projects={[]} updates={[]} loading />);
  expect(screen.queryByText(/No agents yet/)).toBeNull();
  expect(container.querySelectorAll(".ds-node")).toHaveLength(9);
});

describe("in a wide place", () => {
  const place = (name: string, get: (this: HTMLElement) => number) => Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get });
  beforeEach(() => {
    place("clientWidth", () => 760);
    // Cards side by side, 180 apart, as the grid would put them
    place("offsetLeft", function () { return this.dataset.node ? [...this.closest("ul")!.children].indexOf(this.closest("li")!) * 180 : 0; });
    place("offsetWidth", () => 168);
  });
  afterEach(() => { for (const n of ["clientWidth", "offsetLeft", "offsetWidth"]) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[n]; });
  const wires = () => [...document.querySelectorAll(".ds-wire > path:first-child")].map((p) => p.getAttribute("d")!);
  const lit = () => [...document.querySelectorAll<SVGElement>(".ds-wire")].filter((w) => w.style.color === "var(--ds-wire-active)").length;

  it("scrolls a row of twelve agents sideways, and the wires follow", () => {
    const crew = Array.from({ length: 12 }, (_, i) => ({ id: `a${i}`, name: `Agent ${i}` }));
    render(<AgentBoard agents={crew} projects={projects.slice(0, 1)} updates={[{ id: "1", agent: "a11", project: "api", text: "Did it" }]} />);
    const start = () => Number(/^M\s*(-?[\d.]+)/.exec(wires()[0])![1]);
    expect(start()).toBe(11 * 180 + 84);
    const view = screen.getByRole("region", { name: /^Agents/ });
    view.scrollLeft = 1_400;
    fireEvent.scroll(view);
    expect(start()).toBe(11 * 180 + 84 - 1_400);
  });

  it("lights the wires of a card for the keyboard too, and nothing else", () => {
    render(show());
    expect(wires()).toHaveLength(3);
    expect(lit()).toBe(0);
    act(() => card("project api").focus());
    expect(lit()).toBe(2);
  });

  it("goes along a row by order and runs a light for a new update", () => {
    const { container, rerender } = render(show());
    act(() => card("agent b").focus());
    fireEvent.keyDown(card("agent b"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(card("agent t"));
    expect(container.querySelector(".ds-wire-light")).toBeNull();
    rerender(show({ updates: [...updates, { id: "4", agent: "t", project: "api", text: "Tested it" }] }));
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(1);
  });

  it("gives each agent's wires its color and a lane of their own", () => {
    place("offsetTop", function () { return this.dataset.node?.startsWith("project") ? 150 : 0; });
    place("offsetHeight", () => 60);
    render(<AgentBoard agents={agents} projects={projects} updates={[{ id: "1", agent: "b", project: "ui", text: "x" }, { id: "2", agent: "t", project: "api", text: "y" }]} />);
    for (const n of ["offsetTop", "offsetHeight"]) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[n];
    // Down from 60 to 150, turning at a fifth and at four fifths of the way
    expect(wires().map((d) => /H[\d.-]+Q[\d.-]+ ([\d.]+)/.exec(d)![1])).toEqual(["78", "132"]);
    const colors = [...document.querySelectorAll<SVGElement>(".ds-wire")].map((w) => w.style.color);
    expect(new Set(colors).size).toBe(2);
  });
});
