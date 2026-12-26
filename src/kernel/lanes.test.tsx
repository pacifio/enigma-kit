// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TimeWires, type TimeLink } from "@/kernel";

afterEach(() => void vi.restoreAllMocks());

describe("TimeWires", () => {
  const path = (link: Partial<TimeLink>) => {
    // jsdom has no layout: 100px wide, the two bars 40px apart
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) { return this.dataset.node === "b" ? 40 : 0; });
    render(<TimeWires layout="" links={[{ id: "l", from: "a", to: "b", start: 10, end: 50, ...link }]}><i data-node="a" /><i data-node="b" /></TimeWires>);
    return document.querySelector(".ds-wire")!;
  };
  it("turns in the middle, or once: at its start or at its end", () => {
    expect(path({}).querySelector("path")!.getAttribute("d")).toBe("M10 0H24Q30 0 30 6V34Q30 40 36 40H50");
    document.body.innerHTML = "";
    expect(path({ turn: "first" }).querySelector("path")!.getAttribute("d")).toBe("M10 0L10 34Q10 40 16 40L50 40");
    document.body.innerHTML = "";
    expect(path({ turn: "last" }).querySelector("path")!.getAttribute("d")).toBe("M10 0L44 0Q50 0 50 6L50 40");
  });
  it("draws itself with a light at its tip, later if it is told to", () => {
    const wire = path({ draw: true, light: true, delay: 90 }) as unknown as SVGElement;
    expect(wire.querySelector(".ds-wire-draw")).toBeTruthy();
    expect(wire.querySelector(".ds-wire-light")).toBeTruthy();
    expect(wire.style.getPropertyValue("--wire-delay")).toBe("90ms");
  });
});
