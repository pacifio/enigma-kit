// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectCard, type ProjectCardProps } from "./project-card";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => (cleanup(), vi.useRealTimers()));

const members = [{ id: "mara", name: "Mara" }, { id: "jonas", name: "Jonas" }];
const tasks = Array.from({ length: 7 }, (_, i) => ({ id: `t${i}`, label: `Task ${i}`, done: i < 3, assignee: i % 2 ? "jonas" : "mara" }));
const card = (props: Partial<ProjectCardProps> = {}) => render(<><ProjectCard title="Onboarding" tasks={tasks} members={members} status="in-progress" due="Oct 24" onTaskChange={() => {}} onStatusChange={() => {}} {...props} /><button>Outside</button></>);
const head = () => screen.getByRole("button", { name: /^Onboarding/ });
const isOpen = () => head().getAttribute("aria-expanded") === "true";
const root = () => screen.getByRole("group", { name: "Onboarding" });
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const pointer = (el: Element, type: "pointerOver" | "pointerOut", pointerType = "mouse") => fireEvent(el, Object.assign(new MouseEvent(type.toLowerCase(), { bubbles: true, relatedTarget: document.body }), { pointerType }));

describe("ProjectCard", () => {
  it("says what the ring means in its label", () => {
    card();
    expect(head().getAttribute("aria-label")).toBe("Onboarding, 3 of 7 done, In progress, due Oct 24");
    expect(document.querySelectorAll(".ds-project__ring circle")).toHaveLength(7);
    expect(document.querySelectorAll(".ds-project__ring [data-done]")).toHaveLength(3);
  });

  it("opens under a resting mouse and closes when it leaves, unless a click holds it", async () => {
    card();
    pointer(root(), "pointerOver");
    expect(isOpen()).toBe(false); // only passing by
    await wait(300);
    expect(isOpen()).toBe(true);
    pointer(root(), "pointerOut");
    await wait(300);
    expect(isOpen()).toBe(false);
    pointer(root(), "pointerOver");
    await wait(300);
    fireEvent.click(head());
    pointer(root(), "pointerOut");
    await wait(300);
    expect(isOpen()).toBe(true);
    fireEvent.click(head());
    expect(isOpen()).toBe(false);
  });

  it("works the same on touch: a tap opens, everything is there, a tap outside closes", async () => {
    const onTaskChange = vi.fn();
    card({ onTaskChange });
    pointer(root(), "pointerOver", "touch");
    fireEvent.click(head());
    pointer(root(), "pointerOut", "touch");
    await wait(1000);
    expect(isOpen()).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Task 4" }));
    expect(onTaskChange).toHaveBeenCalledExactlyOnceWith("t4", true);
    fireEvent.click(screen.getByRole("button", { name: "Mara, 2 of 4 done" }));
    expect(screen.getByRole("button", { name: "Status: In progress" }).closest("[inert]")).toBeNull();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
    expect(isOpen()).toBe(false);
  });

  it("dims everyone else's subtasks in the ring and in the list", () => {
    card({ defaultOpen: true });
    fireEvent.click(screen.getByRole("button", { name: "Jonas, 1 of 3 done" }));
    const dimmed = (q: string) => [...document.querySelectorAll(q)].map((el) => el.hasAttribute("data-dim"));
    expect(dimmed(".ds-project__panel li")).toEqual([true, false, true, false, true, false, true]);
    expect(dimmed(".ds-project__ring circle")).toEqual([true, false, true, false, true, false, true]);
    expect(within(root()).getByText("Jonas: 1 of 3 done")).toBeTruthy();
    fireEvent.click(head());
    expect(document.querySelector(".ds-project__ring [data-dim]")).toBeNull(); // shut, it stands for everyone again
  });

  it("closes the status options first, then the card", () => {
    const onStatusChange = vi.fn();
    card({ defaultOpen: true, onStatusChange });
    const status = screen.getByRole("button", { name: "Status: In progress" });
    act(() => status.focus());
    fireEvent.click(status);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "In review" }));
    expect(onStatusChange).toHaveBeenCalledExactlyOnceWith("in-review");
    fireEvent.click(status);
    fireEvent.keyDown(screen.getByRole("menuitemradio", { name: "Done" }), { key: "Escape" });
    expect(screen.queryByRole("menuitemradio")).toBeNull();
    expect(isOpen()).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(head());
  });

  it("ticks at once, several at a time, and takes back the one that failed", async () => {
    const answers: Record<string, [() => void, (e: Error) => void]> = {};
    card({ defaultOpen: true, onTaskChange: (id) => new Promise<void>((ok, no) => (answers[id] = [ok, no])) });
    const box = (n: number) => screen.getByRole<HTMLInputElement>("checkbox", { name: `Task ${n}` });
    fireEvent.click(box(4));
    fireEvent.click(box(5));
    expect([box(4).checked, box(5).checked]).toEqual([true, true]);
    expect(head().getAttribute("aria-label")).toContain("5 of 7 done");
    await act(async () => answers.t4[1](new Error("Not yours.")));
    expect([box(4).checked, box(5).checked]).toEqual([false, true]);
    expect(screen.getByRole("alert").textContent).toBe("Not yours.");
  });

  it("closes when the focus goes on to something it might cover, and hides what is shut", () => {
    card({ defaultOpen: true });
    act(() => screen.getByRole("checkbox", { name: "Task 6" }).focus());
    act(() => screen.getByRole("button", { name: "Outside" }).focus());
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(document.querySelector(".ds-project__people")!.hasAttribute("inert")).toBe(true);
  });

  it("can only be read without handlers", () => {
    card({ defaultOpen: true, onTaskChange: undefined, onStatusChange: undefined });
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText("In progress").closest("[inert]")).toBeTruthy();
  });
});
