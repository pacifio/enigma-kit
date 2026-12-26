// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ScrollFade, type ScrollFadeProps } from "./scroll-fade";

let full = 600;
beforeEach(() => {
  full = 600;
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => 200);
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(() => full);
  return () => vi.restoreAllMocks();
});

function setup(props: Partial<ScrollFadeProps> = {}) {
  let view!: HTMLDivElement;
  const { container } = render(<ScrollFade aria-label="Files" viewportRef={(el) => { if (el) view = el; }} {...props}>text</ScrollFade>);
  const root = container.querySelector(".ds-sfade")!;
  const scroll = (to: number) => act(() => { view.scrollTop = to; fireEvent.scroll(view); });
  return { root, scroll, ends: () => [root.hasAttribute("data-start"), root.hasAttribute("data-end")] };
}

describe("ScrollFade", () => {
  it("fades an end only while there is more behind it", () => {
    const { ends, scroll } = setup();
    expect(ends()).toEqual([false, true]);
    scroll(100);
    expect(ends()).toEqual([true, true]);
    scroll(400);
    expect(ends()).toEqual([true, false]);
  });
  it("fades nothing when everything fits", () => {
    full = 200;
    expect(setup().ends()).toEqual([false, false]);
  });
  it("leaves out the end it is told to", () => {
    const one = setup({ edges: "end" });
    one.scroll(100);
    expect(one.ends()).toEqual([false, true]);
  });
  it("masks the content only when it doesn't know the ground", () => {
    expect(setup().root.hasAttribute("data-mask")).toBe(true);
    const known = setup({ color: "white" });
    expect(known.root.hasAttribute("data-mask")).toBe(false);
    expect(known.root.querySelectorAll(".ds-lfade")).toHaveLength(2);
  });
  it("works the same without a bar", () => {
    const { root, scroll, ends } = setup({ bar: false });
    expect(root.querySelector(".ui-sac")).toBeNull();
    scroll(100);
    expect(ends()).toEqual([true, true]);
    expect(screen.getByRole("region", { name: "Files" }).tabIndex).toBe(0);
  });
  it("can be reached by name while it scrolls", () => {
    setup();
    expect(screen.getByLabelText("Files").tabIndex).toBe(0);
  });
});
