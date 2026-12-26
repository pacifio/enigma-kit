// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommentsPanel, cutMentions, readCommand, type CommentsPanelProps, type PanelComment } from "./comments-panel";

const people = [{ id: "m", name: "Mara" }, { id: "ml", name: "Mara Lind" }, { id: "j", name: "Jonas" }];
const commands = [{ id: "edit" }];
const start: PanelComment[] = [
  { id: "1", by: "m", at: 1000, text: "First" },
  { id: "2", by: "j", at: 2000, text: "/edit Shorten it" },
  { id: "3", by: "m", at: 3000, text: "Old one", resolved: true, resolvedBy: "Jonas" },
];
const base: CommentsPanelProps = { comments: start, people, commands, now: 60_000 };
const row = (text: string | RegExp) => screen.getByText(text).closest("li")!;
function Server(props: Partial<CommentsPanelProps>) {
  const [comments, setComments] = useState(props.comments ?? start);
  return <CommentsPanel {...base} onResolve={(c, resolved) => setComments((all) => all.map((x) => (x.id === c.id ? { ...x, resolved } : x)))} {...props} comments={comments} />;
}
afterEach(() => vi.useRealTimers());

it("readCommand knows only commands that exist, at the start", () => {
  expect(readCommand("/edit  Shorten\nit", commands)).toEqual({ command: "edit", rest: "Shorten\nit" });
  expect(readCommand("/Edit", commands)).toEqual({ command: "edit", rest: "" });
  for (const no of ["/delete all", "see /edit", "/edits x", "/etc/hosts"]) expect(readCommand(no, commands)).toBeNull();
});

it("cutMentions finds whole names, the longest first", () => {
  expect(cutMentions("@Mara Lind and @Mara, not a@Mara or @Marabel", people).filter((p) => p.person)).toEqual([{ text: "@Mara Lind", person: "ml" }, { text: "@Mara", person: "m" }]);
  const text = "Ask @Jonas!";
  expect(cutMentions(text, people).map((p) => p.text).join("")).toBe(text);
  expect(cutMentions("plain", [])).toEqual([{ text: "plain" }]);
});

describe("CommentsPanel", () => {
  it("shows undo before a resolved one disappears, and waits while somebody is there", () => {
    vi.useFakeTimers();
    // In steps, because the clock counts what was drawn
    const pass = (ms: number) => { for (let t = 0; t < ms; t += 100) act(() => void vi.advanceTimersByTime(100)); };
    render(<Server />);
    const region = screen.getByRole("region", { name: "Comments, open" });
    fireEvent.pointerEnter(region);
    fireEvent.click(within(row("First")).getByRole("button", { name: "Resolve" }));
    expect(within(row("First")).getByRole("button", { name: "Undo" })).toBeTruthy();
    pass(20_000);
    expect(screen.getByText("First")).toBeTruthy();
    act(() => (document.activeElement as HTMLElement).blur());
    fireEvent.pointerLeave(region);
    pass(3000);
    expect(screen.getByText("First")).toBeTruthy();
    pass(5000);
    expect(screen.queryByText("First")).toBeNull();
    // Gone from this view, not from the data
    fireEvent.click(screen.getByRole("radio", { name: /Resolved/ }));
    expect(screen.getByText("First")).toBeTruthy();
  });

  it("takes it back with Undo, and keeps the focus in the row", async () => {
    const user = userEvent.setup();
    render(<Server />);
    await user.click(within(row("First")).getByRole("button", { name: "Resolve" }));
    expect(document.activeElement).toBe(within(row("First")).getByRole("button", { name: "Undo" }));
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(within(row("First")).getByRole("button", { name: "Resolve" }));
  });

  it("can run a failed command again from its comment", async () => {
    const user = userEvent.setup();
    let answer!: { ok: (text: string) => void; no: (e: Error) => void };
    const onRun = vi.fn(() => new Promise<string>((ok, no) => void (answer = { ok, no })));
    render(<CommentsPanel {...base} onRun={onRun} />);
    const edit = row(/Shorten it/);
    await user.click(within(edit).getByRole("button", { name: "Run /edit" }));
    expect(within(edit).getByText("Running")).toBeTruthy();
    expect(within(edit).queryByRole("button", { name: /Run/ })).toBeNull();
    await act(async () => answer.no(new Error("The page is locked.")));
    expect(within(edit).getByRole("alert").textContent).toContain("The page is locked.");
    await user.click(within(edit).getByRole("button", { name: "Run again /edit" }));
    expect(within(edit).queryByRole("alert")).toBeNull();
    await act(async () => answer.ok("Changed one sentence"));
    expect(within(edit).getByText("Changed one sentence")).toBeTruthy();
    expect(onRun).toHaveBeenCalledTimes(2);
    expect(onRun).toHaveBeenLastCalledWith(start[1], "edit");
  });

  it("shows what others ran, and what is newer wins", () => {
    const failed = [{ ...start[1], run: { status: "failed" as const, text: "Locked" } }];
    const { rerender } = render(<CommentsPanel {...base} comments={failed} onRun={() => {}} />);
    expect(screen.getByRole("button", { name: "Run again /edit" })).toBeTruthy();
    rerender(<CommentsPanel {...base} comments={[{ ...start[1], run: { status: "done", text: "Changed" } }]} onRun={() => {}} />);
    expect(screen.getByText("Changed")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Run/ })).toBeNull();
  });

  it("keeps the result when the old one is cleared meanwhile, and gives way to a later one", async () => {
    const user = userEvent.setup();
    const failed = { ...start[1], run: { status: "failed" as const, text: "Locked" } };
    const onRun = async () => "Changed one sentence";
    const { rerender } = render(<CommentsPanel {...base} comments={[failed]} onRun={onRun} />);
    await user.click(screen.getByRole("button", { name: "Run again /edit" }));
    expect(screen.getByText("Changed one sentence")).toBeTruthy();
    rerender(<CommentsPanel {...base} comments={[start[1]]} onRun={onRun} />);
    expect(screen.getByText("Changed one sentence")).toBeTruthy();
    rerender(<CommentsPanel {...base} comments={[{ ...start[1], run: { status: "failed", text: "Undone by Jonas" } }]} onRun={onRun} />);
    expect(screen.getByText("Undone by Jonas")).toBeTruthy();
  });

  it("filters, and says what an empty list means", async () => {
    const user = userEvent.setup();
    render(<CommentsPanel {...base} comments={start.slice(0, 1)} />);
    await user.click(screen.getByRole("radio", { name: /Resolved/ }));
    expect(screen.getByText("Nothing resolved yet")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "All" }));
    expect(screen.getByText("First")).toBeTruthy();
  });

  it("sends a comment with who is named in it", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<CommentsPanel {...base} onAdd={onAdd} />);
    await user.type(screen.getByRole("combobox", { name: "Comment" }), "Ask @Jonas about it{Enter}");
    expect(onAdd).toHaveBeenCalledWith("Ask @Jonas about it", ["j"]);
  });

  it("keeps an error with its row", async () => {
    const user = userEvent.setup();
    render(<CommentsPanel {...base} onResolve={() => Promise.reject(new Error("You are offline."))} />);
    await user.click(within(row("First")).getByRole("button", { name: "Resolve" }));
    expect((await within(row("First")).findByRole("alert")).textContent).toBe("You are offline.");
    expect(within(row("First")).getByRole("button", { name: "Resolve" })).toBeTruthy();
  });

  it("shows the newest of many, and the rest on request", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 120 }, (_, i) => ({ id: `${i}`, by: "m", at: i, text: `No ${i}.` }));
    render(<CommentsPanel {...base} comments={many} />);
    expect(screen.queryByText("No 69.")).toBeNull();
    expect(screen.getByText("No 119.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Show 50 earlier" }));
    expect(screen.getByText("No 69.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show 20 earlier" })).toBeTruthy();
  });
});
