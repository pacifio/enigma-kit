// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Tooltip } from "./tooltip-clean";

/* Only what this kit added to the vendor's file: the arrow */

const box = (b: Partial<DOMRect>) => ({ x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}), ...b }) as DOMRect;
/** A window of 1000 by 800, a label of 100 by 24, and a trigger of 20 by 20 */
function at(left: number, top: number) {
  vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1000);
  vi.stubGlobal("innerHeight", 800);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(24);
  vi.spyOn(HTMLButtonElement.prototype, "getBoundingClientRect").mockReturnValue(box({ left, top, right: left + 20, bottom: top + 20, width: 20, height: 20 }));
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const show = (props: Partial<Parameters<typeof Tooltip>[0]> = {}) => {
  render(<Tooltip open content="Search runs" {...props}><button type="button">Find</button></Tooltip>);
  return screen.getByRole("tooltip");
};
const pointsAt = (tip: HTMLElement) => tip.style.getPropertyValue("--ui-tipc-at");

describe("the arrow of a tooltip", () => {
  it("is only there when asked for, and the gap stays what it was without it", () => {
    at(500, 400);
    const tip = show();
    expect(tip.querySelector(".ui-tipc__arrow")).toBeNull();
    expect(tip.style.top).toBe("370px"); // 400 - 6 - 24
  });
  it("points at the middle of the trigger, with its tip 2px away", () => {
    at(500, 400);
    const tip = show({ arrow: true });
    expect(tip.querySelector(".ui-tipc__arrow")?.getAttribute("aria-hidden")).toBe("true");
    expect(pointsAt(tip)).toBe("50px");
    expect(tip.style.top).toBe("368px"); // 400 - 2 - 6 - 24
  });
  it("still points at the trigger when the label is pushed back into the window", () => {
    at(20, 400);
    const tip = show({ arrow: true });
    expect(tip.style.left).toBe("8px");
    expect(pointsAt(tip)).toBe("22px"); // 30 is the middle of the trigger
  });
  it("stays out of the round corners", () => {
    at(0, 400);
    expect(pointsAt(show({ arrow: true }))).toBe("12px");
  });
  it("turns with the label when that flips", () => {
    at(500, 4);
    const tip = show({ arrow: true });
    expect(tip.dataset.side).toBe("bottom");
    expect(tip.style.top).toBe("32px"); // 24 + 2 + 6
  });
  it("points sideways from beside the trigger", () => {
    at(500, 400);
    const tip = show({ arrow: true, side: "right" });
    expect(tip.style.left).toBe("528px");
    expect(pointsAt(tip)).toBe("12px");
  });
  it("takes an offset of its own", () => {
    at(500, 400);
    expect(show({ arrow: true, offset: 10 }).style.top).toBe("360px");
  });
});
