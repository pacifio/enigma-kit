// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentWorkbench, inSight, type WorkbenchStep, type WorkbenchThing } from "./agent-workbench";

const agent = { id: "a", name: "Assistant" };
const person = { id: "mira", name: "Mira", message: "Find a slot" };
const files: WorkbenchThing[] = [{ id: "budget", name: "budget.xlsx", about: "48 KB" }];
const tools: WorkbenchThing[] = [{ id: "calendar", name: "Calendar", about: "Reads and books" }, { id: "mail", name: "Mail" }];
const step = (id: string, at: string | undefined, status: WorkbenchStep["status"] = "done"): WorkbenchStep => ({ id, at, status, text: `Step ${id}` });
const many = (n: number, name: string): WorkbenchThing[] => Array.from({ length: n }, (_, i) => ({ id: `${name}${i}`, name: `${name} ${i}` }));
const card = (name: string) => screen.getAllByRole("button").find((b) => b.querySelector(".ds-node__name")?.textContent === name)!;

it("keeps four in sight, and what is in use among them", () => {
  const list = many(9, "t");
  expect(inSight(list).map((t) => t.id)).toEqual(["t0", "t1", "t2", "t3"]);
  expect(inSight(list, "t2").map((t) => t.id)).toEqual(["t0", "t1", "t2", "t3"]);
  expect(inSight(list, "t7").map((t) => t.id)).toEqual(["t0", "t1", "t2", "t7"]);
  // Not the one somebody is on
  expect(inSight(list, "t7", "t3").map((t) => t.id)).toEqual(["t0", "t1", "t3", "t7"]);
});

it("says in words what is in use, for every case", () => {
  const { rerender } = render(<AgentWorkbench agent={agent} person={person} files={files} tools={tools} steps={[step("1", "mira", "running")]} />);
  const says = (steps: WorkbenchStep[], text: string, status?: WorkbenchStep["status"]) => {
    rerender(<AgentWorkbench agent={{ ...agent, status }} person={person} files={files} tools={tools} steps={steps} />);
    expect(document.querySelector(".ds-diagram__sum")!.textContent).toBe(text);
  };
  expect(screen.getByText("Reads what Mira wrote")).toBeTruthy();
  says([step("1", "budget", "running")], "Reads budget.xlsx right now");
  says([step("1", "calendar", "running")], "Uses Calendar right now");
  expect(card("Calendar").querySelector('[aria-label="In use"]')).toBeTruthy();
  expect(card("Mail").querySelector(".ds-glyph")).toBeNull();
  says([step("1", undefined, "running")], "Thinking, uses nothing right now");
  says([step("1", "mail", "waiting")], "Needs you for Mail");
  says([step("1", "mail", "failed")], "Mail failed");
  says([step("1", "mail")], "Done");
  says([step("1", "mail")], "Working, uses nothing right now", "running");
  // A step that never ended isn't in use once the agent has stopped
  says([step("1", "mail", "running")], "Stopped", "stopped");
  says([], "Waits for a request");
});

it("shows the last three steps, newest on top", () => {
  render(<AgentWorkbench agent={agent} tools={tools} steps={["1", "2", "3", "4"].map((id) => step(id, "mail"))} />);
  expect([...card("Assistant").querySelectorAll(".ds-bench__log > *")].map((l) => l.textContent)).toEqual(["Step 4", "Step 3", "Step 2"]);
});

it("leaves no empty column", () => {
  const { container, rerender } = render(<AgentWorkbench agent={agent} tools={tools} />);
  expect(container.querySelectorAll(".ds-bench__side")).toHaveLength(1);
  expect(container.querySelector("[data-given]")).toBeNull();
  rerender(<AgentWorkbench agent={agent} files={files} />);
  expect(screen.getByRole("list", { name: "What it was given" })).toBeTruthy();
  expect(screen.queryByRole("list", { name: "Its tools" })).toBeNull();
  expect(container.querySelector("[data-tools]")).toBeNull();
  rerender(<AgentWorkbench agent={agent} />);
  expect(container.querySelectorAll(".ds-bench__side")).toHaveLength(0);
  expect(screen.getByText("What it does shows up here")).toBeTruthy();
});

it("folds the rest into a count that opens a list", () => {
  render(<AgentWorkbench agent={agent} files={many(5, "File")} tools={many(9, "Tool")} />);
  expect(screen.getByRole("button", { name: "1 more file" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "5 more tools" }));
  const list = screen.getByRole("dialog", { name: "5 more tools" });
  expect(within(list).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Tool 4", "Tool 5", "Tool 6", "Tool 7", "Tool 8"]);
});

it("opens what is behind a card, and what the agent did with it", async () => {
  const onOpenChange = vi.fn();
  render(<AgentWorkbench agent={agent} person={person} files={files} tools={tools} steps={[step("1", "calendar"), step("2", "mail"), step("3", "calendar", "running")]} onOpenChange={onOpenChange} />);
  fireEvent.click(card("Calendar"));
  expect(onOpenChange).toHaveBeenLastCalledWith("calendar");
  const dialog = screen.getByRole("dialog", { name: "Calendar" });
  expect(within(dialog).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Step 3", "Step 1"]);
  fireEvent.click(card("budget.xlsx"));
  expect(within(screen.getByRole("dialog")).getByText("Not used for this request.")).toBeTruthy();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await act(async () => {});
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("is one tab stop with arrow keys", () => {
  render(<AgentWorkbench agent={agent} person={person} files={files} tools={tools} />);
  const stops = () => screen.getAllByRole("button").filter((b) => b.tabIndex === 0);
  expect(stops()).toEqual([card("Assistant")]);
  card("Assistant").focus();
  fireEvent.keyDown(card("Assistant"), { key: "ArrowDown" });
  expect(document.activeElement).toBe(card("Calendar"));
  fireEvent.keyDown(card("Calendar"), { key: "Home" });
  expect(document.activeElement).toBe(card("Mira"));
  expect(stops()).toEqual([card("Mira")]);
});

it("shows its outline while it loads", () => {
  const { container } = render(<AgentWorkbench agent={agent} loading />);
  expect(container.querySelectorAll(".ds-node")).toHaveLength(7);
  expect(screen.queryByRole("button")).toBeNull();
});

describe("in a wide place", () => {
  beforeEach(() => void Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 760 }));
  afterEach(() => void delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth);

  it("lights one wire at most, with one light per step", () => {
    const { container, rerender } = render(<AgentWorkbench agent={agent} person={person} files={files} tools={tools} steps={[step("1", "mira", "running"), step("2", "calendar", "running")]} />);
    const lit = () => [...container.querySelectorAll<SVGElement>(".ds-wire")].filter((w) => w.style.color !== "var(--ds-wire)" && w.style.color !== "transparent").length;
    expect(container.querySelectorAll(".ds-wire")).toHaveLength(4);
    expect(lit()).toBe(1);
    expect(container.querySelector(".ds-wire-light")).toBeNull();
    rerender(<AgentWorkbench agent={agent} person={person} files={files} tools={tools} steps={[step("2", "calendar"), step("3", "mail", "running")]} />);
    expect(lit()).toBe(1);
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(1);
    rerender(<AgentWorkbench agent={agent} person={person} files={files} tools={tools} steps={[step("3", "mail")]} />);
    expect(lit()).toBe(0);
  });
});
