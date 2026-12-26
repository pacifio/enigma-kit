// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pagesOf, WorkflowMonitor, type Moment, type WorkflowMonitorProps } from "./workflow-monitor";

const m = (id: string, at: number, url: string, more: Partial<Moment> = {}): Moment => ({ id, at, kind: "click", label: `Did ${id}`, url, screen: <p>Picture {id}</p>, ...more });
const moments = [m("a", 1_000, "one.example"), m("b", 5_000, "one.example"), m("c", 9_000, "two.example", { detail: "Bergen" }), m("d", 20_000, "one.example")];
const props: WorkflowMonitorProps = { run: { id: "r", title: "Set up", status: "running", startedAt: new Date(2026, 11, 11, 9, 0, 0).getTime() }, agent: { id: "s", name: "Scout" }, moments, now: 30_000, children: <p>What is now</p> };
const root = () => document.querySelector<HTMLElement>(".ds-monitor")!;
const browser = () => document.querySelector<HTMLElement>(".ds-screen__page")!;
const entry = (id: string) => within(root()).getByRole("button", { name: new RegExp(`Did ${id}\\b`) });
const line = () => document.querySelector(".ds-monitor__when")!.textContent;

it("makes a page of what comes in a row on one url, until the next page", () => {
  const pages = pagesOf(moments, props.run, 30_000);
  expect(pages.map((p) => [p.id, p.title, p.startedAt - props.run.startedAt, p.endedAt && p.endedAt - props.run.startedAt, p.status])).toEqual([
    ["a", "one.example", 1_000, 9_000, "done"], ["c", "two.example", 9_000, 20_000, "done"], ["d", "one.example", 20_000, undefined, "running"],
  ]);
  expect(pages[0].spans!.map((s) => [s.start, s.end])).toEqual([[0, 4_000], [4_000, 8_000]]);
  expect(pagesOf(moments, { ...props.run, status: "done", endedAt: props.run.startedAt + 25_000 }, 99_000).at(-1)).toMatchObject({ status: "done", endedAt: props.run.startedAt + 25_000 });
});

describe("now or the past", () => {
  it("says it in the picture and between the halves, and Live brings you back", () => {
    const onMomentChange = vi.fn();
    render(<WorkflowMonitor {...props} onMomentChange={onMomentChange} />);
    expect(line()).toBe("Live 9:00:30 AM");
    expect(browser().textContent).toBe("What is now");
    fireEvent.click(entry("b"));
    expect(onMomentChange).toHaveBeenLastCalledWith("b");
    expect(entry("b").getAttribute("aria-pressed")).toBe("true");
    expect(line()).toBe("Looking back 25s ago");
    expect(browser().textContent).toBe("Picture bLooking back9:00:05 AM");
    expect(screen.queryByText("What is now")).toBeNull();
    expect(document.querySelector(".ds-screen__url")!.textContent).toContain("one.example");
    fireEvent.click(screen.getByRole("button", { name: "Back to live" }));
    expect(onMomentChange).toHaveBeenLastCalledWith(null);
    expect(browser().textContent).toBe("What is now");
    expect(line()).toBe("Live 9:00:30 AM");
  });
  it("lets go with Escape and with a second click, and keeps the focus in the block", () => {
    render(<WorkflowMonitor {...props} defaultMoment="b" />);
    const back = screen.getByRole("button", { name: "Back to live" });
    back.focus();
    fireEvent.click(back);
    expect(document.activeElement).toBe(entry("d"));
    fireEvent.click(entry("a"));
    fireEvent.click(entry("a"));
    expect(line()).toContain("Live");
    fireEvent.click(entry("a"));
    fireEvent.keyDown(entry("a"), { key: "Escape" });
    expect(line()).toContain("Live");
  });
  it("still says that the run needs somebody, and that there is no picture", () => {
    render(<WorkflowMonitor {...props} run={{ ...props.run, status: "waiting" }} moments={[m("a", 1_000, "one.example", { screen: undefined }), moments[1]]} defaultMoment="a" />);
    expect(root().querySelector("header")!.textContent).toContain("Needs you");
    expect(screen.getByText("No picture of this moment")).toBeTruthy();
  });
  it("calls the end of a run the end, not live", () => {
    render(<WorkflowMonitor {...props} run={{ ...props.run, status: "done", endedAt: props.run.startedAt + 22_000 }} now={900_000} />);
    expect(line()).toBe("Ended 9:00:22 AM");
    fireEvent.click(entry("a"));
    expect(screen.getByRole("button", { name: "Back to the end" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Take over" })).toBeNull();
  });
  it("opens the browser until there is a picture, and says so when none is left", () => {
    const { rerender } = render(<WorkflowMonitor {...props} moments={[]} children={undefined} />);
    expect(browser().querySelector("[aria-label='Opening the page']")).toBeTruthy();
    expect(screen.getByText("Nothing in the log yet")).toBeTruthy();
    rerender(<WorkflowMonitor {...props} moments={[]} children={undefined} run={{ ...props.run, status: "failed", endedAt: props.run.startedAt + 5_000 }} />);
    expect(screen.getByText("No picture left")).toBeTruthy();
  });
  it("opens a page from the other view at its first moment", () => {
    render(<WorkflowMonitor {...props} defaultView="pages" />);
    fireEvent.click(screen.getByRole("button", { name: /^two\.example/ }));
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(browser().textContent).toContain("Picture c");
  });
});

describe("Take over", () => {
  it("hands over the present, also from the past", async () => {
    const onTakeOver = vi.fn(() => Promise.resolve());
    const onControlChange = vi.fn();
    render(<WorkflowMonitor {...props} defaultMoment="a" onTakeOver={onTakeOver} onHandBack={() => {}} onControlChange={onControlChange} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Take over" })));
    expect(onTakeOver).toHaveBeenCalledTimes(1);
    expect(browser().textContent).toBe("What is now");
    expect(line()).toContain("Live");
    expect(onControlChange).toHaveBeenCalledWith("you");
    expect(browser().querySelector("[inert]")).toBeNull();
    // A look back doesn't take the screen away, and the way back doesn't ask for it again
    fireEvent.click(entry("a"));
    expect(line()).toContain("You still have the screen");
    expect(browser().querySelector("[inert]")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Take over" })));
    expect(onTakeOver).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Hand back" })).toBeTruthy();
  });
  it("doesn't take what a person did for a step of the agent", () => {
    render(<WorkflowMonitor {...props} moments={[...moments, m("you", 25_000, "one.example", { kind: "you" })]} control="you" onHandBack={() => {}} />);
    expect(document.querySelector(".ds-screen__line")!.textContent).toBe("Scout waits at “Did d”");
  });
  it("gives the screen back and says why if it fails", async () => {
    render(<WorkflowMonitor {...props} defaultMoment="a" onTakeOver={() => Promise.reject(new Error("The browser is gone."))} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Take over" })));
    expect(screen.getByRole("alert").textContent).toBe("The browser is gone.");
    expect(browser().querySelector("[inert]")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take over" })).toBeTruthy();
  });
});

describe("the log keeps its place", () => {
  /** A list of 20px per entry in a window of 100px */
  function measure() {
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) { return this.querySelectorAll(".ds-monitor__entry").length * 20; });
  }
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  const list = () => document.querySelector<HTMLElement>(".ds-monitor__list")!;
  const many = (n: number) => Array.from({ length: n }, (_, i) => m(`e${i}`, i * 100, "one.example"));
  const first = () => list().querySelector(".ds-monitor__entry")!.textContent;

  it("for somebody who has scrolled up: no jump, no entry taken away above, and a button that counts", () => {
    measure();
    const { rerender } = render(<WorkflowMonitor {...props} moments={many(30)} limit={30} />);
    expect(list().scrollTop).toBe(600);
    list().scrollTop = 200;
    fireEvent.scroll(list());
    const top = first();
    rerender(<WorkflowMonitor {...props} moments={many(33)} limit={30} />);
    expect(list().scrollTop).toBe(200);
    expect(first()).toBe(top);
    fireEvent.click(screen.getByRole("button", { name: "3 new" }));
    expect(list().scrollTop).toBeGreaterThanOrEqual(600);
  });
  it("for somebody who looks back at an entry near the end", () => {
    measure();
    // jsdom sees no sizes: tell everyone who still watches that the list has grown
    const watching = new Set<() => void>();
    vi.stubGlobal("ResizeObserver", class { constructor(private tell: () => void) {} observe() { watching.add(this.tell); } unobserve() {} disconnect() { watching.delete(this.tell); } });
    const { rerender } = render(<WorkflowMonitor {...props} moments={many(30)} limit={30} />);
    const at = list().scrollTop;
    fireEvent.click(entry("e29"));
    const top = first();
    rerender(<WorkflowMonitor {...props} moments={many(35)} limit={30} />);
    act(() => watching.forEach((tell) => tell()));
    expect(list().scrollTop).toBe(at);
    expect(first()).toBe(top);
    fireEvent.click(screen.getByRole("button", { name: /Back to live\s*5 new/ }));
    expect(list().scrollTop).toBeGreaterThan(at - 1);
    expect(list().querySelectorAll(".ds-monitor__entry")).toHaveLength(30);
  });
  it("when older ones are asked for", () => {
    measure();
    render(<WorkflowMonitor {...props} moments={many(50)} limit={20} />);
    list().scrollTop = 0;
    fireEvent.scroll(list());
    fireEvent.click(screen.getByRole("button", { name: "20 earlier" }));
    expect(list().scrollTop).toBe(400);
    expect(screen.getByRole("button", { name: "10 earlier" })).toBeTruthy();
  });
  it("and Tab comes to the newest entry, not to the oldest", () => {
    render(<WorkflowMonitor {...props} />);
    expect([...list().querySelectorAll<HTMLElement>(".ds-monitor__entry")].map((e) => e.tabIndex)).toEqual([-1, -1, -1, 0]);
    entry("d").focus();
    fireEvent.keyDown(entry("d"), { key: "ArrowUp" });
    expect(document.activeElement).toBe(entry("c"));
    expect(entry("c").tabIndex).toBe(0);
  });
});
