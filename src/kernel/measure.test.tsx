// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { StrictMode, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useScrollEdges, useSize } from "./index";

let watched: Element[] = [];
beforeEach(() => {
  watched = [];
  vi.stubGlobal("ResizeObserver", class {
    own: Element[] = [];
    observe(el: Element) { this.own.push(el); watched.push(el); }
    unobserve() {}
    disconnect() { watched = watched.filter((el) => !this.own.includes(el)); }
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return Number(this.dataset.w ?? 0); });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function Probe({ show, w = 300 }: { show: boolean; w?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { width } = useSize(ref);
  return <><p>{width}</p>{show && <div key={w} ref={ref} data-w={w} />}</>;
}

describe("useSize", () => {
  it("measures an element that shows up later, was replaced, or went away", () => {
    const { container, rerender, unmount } = render(<StrictMode><Probe show={false} /></StrictMode>);
    const said = () => container.querySelector("p")!.textContent;
    expect(said()).toBe("0");
    act(() => rerender(<StrictMode><Probe show /></StrictMode>));
    expect(said()).toBe("300");
    act(() => rerender(<StrictMode><Probe show w={500} /></StrictMode>));
    expect(said()).toBe("500");
    expect(watched).toHaveLength(1);
    act(() => rerender(<StrictMode><Probe show={false} /></StrictMode>));
    expect(said()).toBe("0");
    unmount();
    expect(watched).toHaveLength(0);
  });
});

describe("useScrollEdges", () => {
  function Box({ show = true, full = 500 }: { show?: boolean; full?: number }) {
    const ref = useRef<HTMLDivElement>(null);
    const { start, end } = useScrollEdges(ref);
    return <><p>{`${start} ${end}`}</p>{show && <div ref={ref} data-full={full} />}</>;
  }
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => 200);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) { return Number(this.dataset.full ?? 0); });
  });
  it("says which ends hide something, while it scrolls", () => {
    const { container } = render(<Box />);
    const said = () => container.querySelector("p")!.textContent;
    const box = container.querySelector("div")!;
    const to = (top: number) => act(() => { box.scrollTop = top; box.dispatchEvent(new Event("scroll")); });
    expect(said()).toBe("false true");
    to(150);
    expect(said()).toBe("true true");
    to(300);
    expect(said()).toBe("true false");
  });
  it("is false on both ends without an overflow or without the element", () => {
    expect(render(<Box full={200} />).container.textContent).toBe("false false");
    expect(render(<Box show={false} />).container.textContent).toBe("false false");
  });
});
