// @vitest-environment jsdom
import { act, fireEvent, render, screen, renderHook } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { afterPaint, useGlide } from "./motion";
import { payloadText } from "./payload";
import { useUndo } from "./state";
import { Change, changeWords, errorText, formatIn, inWords, keepColors, keysTaken, useAction, waitInWords } from "./index";

function Box({ call, gone }: { call: () => unknown; gone?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction<"go">(root, heading);
  return (
    <div>
      <div ref={root}>
        <h3 ref={heading} tabIndex={-1}>Title</h3>
        {!(gone && done) && <button type="button" disabled={!!busy} onClick={() => run("go", call, { done: () => setDone(true), fallback: "No reason given" })}>Go</button>}
        {error && <p role="alert">{error.text}</p>}
        {done && <p>Finished</p>}
      </div>
      <input aria-label="Elsewhere" />
    </div>
  );
}
const later = () => {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
const go = () => screen.getByRole("button", { name: "Go" });

describe("useAction", () => {
  it("lets only one of two clicks in the same frame through", async () => {
    const p = later();
    const call = vi.fn(() => p.promise);
    render(<Box call={call} />);
    act(() => { go().click(); go().click(); });
    expect(call).toHaveBeenCalledTimes(1);
    await act(async () => p.resolve());
    expect(screen.getByText("Finished")).toBeTruthy();
  });
  it("says why it failed and can be tried again", async () => {
    const call = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockRejectedValueOnce(undefined).mockResolvedValue(1);
    render(<Box call={call} />);
    await act(async () => go().click());
    expect(screen.getByRole("alert").textContent).toBe("Offline");
    await act(async () => go().click());
    expect(screen.getByRole("alert").textContent).toBe("No reason given");
    await act(async () => go().click());
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("gives the focus back to its button, or to the heading when the button is gone", async () => {
    for (const gone of [false, true]) {
      const p = later();
      const view = render(<Box call={() => p.promise} gone={gone} />);
      go().focus();
      fireEvent.click(go());
      // Browsers drop the focus of a button that is switched off; jsdom keeps it
      (document.activeElement as HTMLElement).blur();
      await act(async () => p.resolve());
      expect(document.activeElement).toBe(gone ? screen.getByRole("heading") : go());
      view.unmount();
    }
  });
  it("leaves a focus alone that has moved on, and survives being removed", async () => {
    const p = later();
    const view = render(<Box call={() => p.promise} />);
    go().focus();
    fireEvent.click(go());
    screen.getByLabelText("Elsewhere").focus();
    await act(async () => p.resolve());
    expect(document.activeElement).toBe(screen.getByLabelText("Elsewhere"));
    const q = later();
    view.rerender(<Box key="b" call={() => q.promise} />);
    fireEvent.click(go());
    view.unmount();
    await act(async () => q.reject(new Error("late")));
  });
});

describe("change and colors", () => {
  it("says which way it went, and nothing when there is nothing to compare with", () => {
    expect([0.124, -0.05, 0, Infinity, null].map(changeWords)).toEqual(["up 12.4%", "down 5%", "no change", "", ""]);
    const { container } = render(<><Change value={0.1} /><Change value={0.1} lowerIsBetter /><Change value={NaN} /></>);
    expect([...container.children].map((e) => e.getAttribute("data-tone"))).toEqual(["success", "danger"]);
  });
  it("never takes a color back, and gives everyone in sight their own", () => {
    const known = new Map<string, string>();
    keepColors(known, ["a", "b", "c"]);
    const before = new Map(known);
    keepColors(known, ["c", "x", "a", "y", "b"]);
    for (const [id, c] of before) expect(known.get(id)).toBe(c);
    expect(new Set(known.values()).size).toBe(5);
    expect(formatIn(9 * 86_400_000, 0)).toBe("in 9 days");
    expect(formatIn(-1, 0)).toBe("in less than an hour");
  });
});

describe("words and keys", () => {
  it("puts a wait into words", () => {
    expect([-5, NaN, 59_000, 60_000, 3 * 60_000, 2 * 3_600_000, 72 * 3_600_000].map(waitInWords)).toEqual(["less than a minute", "less than a minute", "less than a minute", "1 minute", "3 minutes", "2 hours", "3 days"]);
    expect([inWords({ suite: "cart", at: { line: 3 }, none: null }), inWords("ls"), inWords(""), inWords({}), inWords(null), inWords(4)]).toEqual(['suite: cart, at: {"line":3}, none: null', "ls", undefined, undefined, undefined, undefined]);
    expect(errorText("Plain", "x")).toBe("Plain");
    expect(errorText(null, "x")).toBe("x");
  });
  it("knows whose key it is", () => {
    render(<div><input aria-label="Field" /><div role="menu"><button type="button">Item</button></div><button type="button">Free</button><div role="dialog"><section data-testid="own"><button type="button">Mine</button></section></div></div>);
    const seen: boolean[] = [];
    const own = screen.getByTestId("own");
    const on = (e: Event) => void seen.push(keysTaken(e, own));
    window.addEventListener("keydown", on);
    for (const el of [screen.getByLabelText("Field"), screen.getByText("Item"), screen.getByText("Free"), screen.getByText("Mine")]) fireEvent.keyDown(el, { key: "2" });
    window.removeEventListener("keydown", on);
    expect(seen).toEqual([true, true, false, false]);
  });
});

describe("useUndo", () => {
  it("goes back and forth step by step, and forgets when somebody else changes the value", () => {
    const { result, rerender } = renderHook(({ from }: { from: string }) => {
      const [value, set] = useState(from);
      const [last, setLast] = useState(from);
      if (last !== from) { setLast(from); set(from); }
      return { value, ...useUndo(value, set) };
    }, { initialProps: { from: "a" } });
    act(() => void result.current.commit("b", "Add"));
    act(() => void result.current.commit("c", "Move"));
    expect(result.current.undoes).toBe("Move");
    act(() => void result.current.undo!());
    expect([result.current.value, result.current.redoes]).toEqual(["b", "Move"]);
    act(() => void result.current.redo!());
    act(() => void result.current.undo!());
    act(() => void result.current.undo!());
    expect([result.current.value, result.current.undo]).toEqual(["a", undefined]);
    act(() => void result.current.commit("d", "Add"));
    expect(result.current.redo).toBeUndefined();
    rerender({ from: "z" });
    expect([result.current.value, result.current.undo]).toEqual(["z", undefined]);
  });
});

describe("payloadText", () => {
  it("lays out JSON that came as text and survives what isn't JSON", () => {
    expect(payloadText('{"a":1}')).toEqual({ text: '{\n  "a": 1\n}', json: true });
    expect(payloadText("[not json")).toEqual({ text: "[not json", json: false });
    const loop: Record<string, unknown> = {};
    loop.me = loop;
    expect(payloadText(loop).json).toBe(false);
  });
});

describe("useGlide", () => {
  it("starts from where a fold has left things, not from where they were before it", async () => {
    let top = 100;
    const from: string[] = [];
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) { return new DOMRect(0, this.dataset.glide ? top : 0, 10, 10); });
    HTMLElement.prototype.animate = function (frames: Keyframe[]) { from.push(String(frames[0].transform)); return { cancel() {}, onfinish: null } as unknown as Animation; } as typeof HTMLElement.prototype.animate;
    function List({ n }: { n: number }) {
      const root = useRef<HTMLDivElement>(null);
      useGlide(root);
      return <div ref={root} data-n={n}><i data-glide="row" /><b /></div>;
    }
    const { rerender, container } = render(<List n={1} />);
    await act(() => new Promise((r) => afterPaint(() => r(undefined))));
    top = 60;
    const over = new Event("transitionend", { bubbles: true });
    Object.assign(over, { propertyName: "grid-template-rows" });
    fireEvent(container.querySelector("b")!, over);
    top = 90;
    rerender(<List n={2} />);
    expect(from).toEqual(["translate(0px, -30px)"]);
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  });
});
