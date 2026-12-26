// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { SetupGuide, setupProgress, type SetupGroup, type SetupGuideProps, type SetupStep } from "./setup-guide";

const step = (id: string, more: Partial<SetupStep> = {}): SetupStep => ({ id, title: `Step ${id}`, text: `Why ${id}`, action: `Do ${id}`, ...more });
const start: SetupGroup[] = [{ id: "g1", title: "First", steps: [step("a", { done: true }), step("b")] }, { id: "g2", title: "Second", steps: [step("c"), step("d", { manual: true })] }];
const change = (groups: SetupGroup[], id: string, next: Partial<SetupStep>) => groups.map((g) => ({ ...g, steps: g.steps.map((s) => (s.id === id ? { ...s, ...next } : s)) }));
const row = (id: string) => screen.getByRole("button", { name: new RegExp(`^Step ${id}`) });
const isOpen = (id: string) => row(id).getAttribute("aria-expanded") === "true";
const group = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) }).getAttribute("aria-expanded") === "true";
function Server({ from = start, ...props }: Partial<SetupGuideProps> & { from?: SetupGroup[] }) {
  const [groups, setGroups] = useState(from);
  return <SetupGuide groups={groups} onStart={() => {}} onSkip={(s, skipped) => setGroups((g) => change(g, s.id, { skipped }))} onTick={(s, done) => setGroups((g) => change(g, s.id, { done }))} {...props} />;
}

it("setupProgress counts a step once, also when it was skipped and done after all", () => {
  expect(setupProgress([{ id: "g", title: "", steps: [step("a", { done: true, skipped: true }), step("b", { skipped: true }), step("c")] }])).toMatchObject({ total: 3, done: 1, skipped: 1, complete: false, next: { id: "c" } });
  expect(setupProgress([]).complete).toBe(false);
});

describe("SetupGuide", () => {
  it("shows the same on every device, because all progress comes from outside", async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    const { unmount, rerender } = render(<SetupGuide groups={start} onStart={onStart} />);
    await user.click(screen.getByRole("button", { name: "Do b" }));
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }));
    // Pressing the button isn't having done it
    expect(screen.getByText("1 of 4")).toBeTruthy();
    // It was done elsewhere
    const later = change(start, "b", { done: true });
    rerender(<SetupGuide groups={later} onStart={onStart} />);
    expect(screen.getByText("2 of 4")).toBeTruthy();
    expect(isOpen("c")).toBe(true);
    const before = document.body.textContent;
    unmount();
    render(<SetupGuide groups={later} onStart={onStart} />);
    expect(document.body.textContent).toBe(before);
  });

  it("opens the next step and only that, and moves on group by group", () => {
    const { rerender } = render(<SetupGuide groups={start} />);
    expect([isOpen("b"), isOpen("c")]).toEqual([true, false]);
    expect([group("First"), group("Second")]).toEqual([true, false]);
    rerender(<SetupGuide groups={change(start, "b", { done: true })} />);
    expect([isOpen("b"), isOpen("c")]).toEqual([false, true]);
    expect([group("First"), group("Second")]).toEqual([false, true]);
  });

  it("leaves what a person opened open while something else gets done", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SetupGuide groups={start} />);
    await user.click(screen.getByRole("button", { name: /^Second/ }));
    await user.click(row("d"));
    rerender(<SetupGuide groups={change(start, "b", { done: true })} />);
    expect([isOpen("c"), isOpen("d")]).toEqual([false, true]);
    rerender(<SetupGuide groups={change(change(start, "b", { done: true }), "d", { done: true })} />);
    expect([isOpen("c"), isOpen("d")]).toEqual([true, false]);
  });

  it("can skip a step, shows it, moves on with the focus, and takes it back", async () => {
    const user = userEvent.setup();
    render(<Server />);
    await user.click(within(row("b").closest("li")!).getByRole("button", { name: "Skip" }));
    expect(within(row("b")).getByText("Skipped")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuetext")).toBe("1 of 4 done, 1 skipped");
    expect(document.activeElement).toBe(row("c"));
    await user.click(screen.getByRole("button", { name: /^First/ }));
    await user.click(row("b"));
    await user.click(screen.getByRole("button", { name: "Don't skip" }));
    expect(within(row("b")).queryByText("Skipped")).toBeNull();
  });

  it("only offers a box to tick where nothing can tell", async () => {
    const user = userEvent.setup();
    render(<Server />);
    expect(screen.getAllByRole("checkbox", { hidden: true })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: /^Second/ }));
    await user.click(screen.getByRole("checkbox", { name: "Step d: done" }));
    expect(screen.getByText("2 of 4")).toBeTruthy();
  });

  it("can't skip what is required", () => {
    render(<Server from={[{ id: "g", title: "One", steps: [step("a", { required: true })] }]} />);
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
  });

  it("can be put away and found again", async () => {
    const user = userEvent.setup();
    const onAwayChange = vi.fn();
    render(<Server onAwayChange={onAwayChange} />);
    await user.click(screen.getByRole("button", { name: "Put away" }));
    expect(onAwayChange).toHaveBeenLastCalledWith(true);
    const pill = screen.getByRole("button", { name: "Get set up, 1 of 4 done. Show" });
    expect(document.activeElement).toBe(pill);
    await user.click(pill);
    expect(isOpen("b")).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Get set up" }));
  });

  it("congratulates once and leaves", async () => {
    const user = userEvent.setup();
    const onFinishedChange = vi.fn();
    const all = [{ id: "g", title: "One", steps: [step("a", { done: true }), step("b", { done: true })] }];
    const { container, unmount } = render(<SetupGuide groups={all} onFinishedChange={onFinishedChange} />);
    expect(screen.getByRole("heading", { name: "You're all set" })).toBeTruthy();
    expect(onFinishedChange.mock.calls).toEqual([[true]]);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(container.textContent).toBe("");
    unmount();
    expect(render(<SetupGuide groups={all} finished />).container.textContent).toBe("");
  });

  it("doesn't lose a skipped step behind the congratulation", async () => {
    const user = userEvent.setup();
    render(<Server from={[{ id: "g", title: "One", steps: [step("a", { done: true }), step("b")] }]} />);
    await user.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByText("1 step was skipped.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Show what was skipped" }));
    await user.click(row("b"));
    await user.click(screen.getByRole("button", { name: "Don't skip" }));
    expect(isOpen("b")).toBe(true);
  });

  it("says when skipping didn't work, and stays where it is", async () => {
    const user = userEvent.setup();
    render(<SetupGuide groups={start} onSkip={() => Promise.reject(new Error("You are offline."))} />);
    await user.click(within(row("b").closest("li")!).getByRole("button", { name: "Skip" }));
    expect((await screen.findByRole("alert")).textContent).toBe("You are offline.");
    expect(isOpen("b")).toBe(true);
  });
});
