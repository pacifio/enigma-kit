// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { around, Rail, RailDot } from "./index";

describe("around", () => {
  it("shows a window with the row that counts, and never hides just one", () => {
    expect(around(0, 0, 8)).toEqual([0, 0]);
    expect(around(9, 4, 8)).toEqual([0, 9]);
    for (let count = 0; count < 40; count++)
      for (let at = 0; at < count; at++) {
        const [from, to] = around(count, at, 8);
        expect(at >= from && at < to).toBe(true);
        expect(from).not.toBe(1);
        expect(to).not.toBe(count - 1);
      }
  });
});

describe("Rail", () => {
  afterEach(() => void vi.restoreAllMocks());
  it("draws a line only between dots that are there, the active one on top", () => {
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) { return this.dataset.node === "b" ? 40 : this.dataset.node === "c" ? 80 : 8; });
    const { container } = render(
      <Rail links={[{ from: "a", to: "b", active: true }, { from: "b", to: "c" }, { from: "c", to: "gone" }]}>
        {["a", "b", "c"].map((id) => <RailDot key={id} id={id}>·</RailDot>)}
      </Rail>,
    );
    const lines = [...container.querySelectorAll(".ds-wire > path")].map((p) => p.getAttribute("d"));
    expect(lines).toEqual(["M0 40V80", "M0 8V40"]);
  });

  it("draws only the line to what has just arrived, and leaves the others still", () => {
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) { return this.dataset.node === "b" ? 40 : this.dataset.node === "c" ? 80 : 8; });
    const { container } = render(
      <Rail links={[{ from: "a", to: "b" }, { from: "b", to: "c", fresh: true }]}>
        {["a", "b", "c"].map((id) => <RailDot key={id} id={id}>·</RailDot>)}
      </Rail>,
    );
    expect([...container.querySelectorAll(".ds-wire-draw")].map((p) => p.getAttribute("d"))).toEqual(["M0 40V80"]);
    expect(container.querySelectorAll(".ds-wire-light")).toHaveLength(1);
  });
});
