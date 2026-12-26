// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MissionRun } from "./mission-frame";
import { MissionTimeline } from "./mission-timeline";

const MIN = 60_000;
const run: MissionRun = {
  startedAt: new Date(2026, 11, 11, 9).getTime(),
  agents: [{ id: "a", name: "Lead" }, { id: "b", name: "Scout", parentId: "a" }],
  spans: [{ id: "1", agentId: "a", kind: "agent", name: "Plan", status: "running", start: 0 }, { id: "2", agentId: "b", kind: "agent", name: "Search", status: "done", start: 5 * MIN, end: 15 * MIN }],
  approvals: [{ id: "q", agentId: "a", title: "Merge it", risk: "low", status: "pending", at: 20 * MIN }],
};
let widths: PropertyDescriptor;
beforeEach(() => {
  widths = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;
  Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get(this: Element) { return this.classList.contains("ds-mission") ? 1200 : 600; } });
  // The curve is 600px wide and begins at 200
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) { return { left: this.classList.contains("ds-recap__chart") ? 200 : 0, width: 600, top: 0, bottom: 0, right: 800, height: 0, x: 0, y: 0, toJSON() {} } as DOMRect; });
});
afterEach(() => {
  Object.defineProperty(Element.prototype, "clientWidth", widths);
  vi.restoreAllMocks();
});
const moment = () => document.querySelector<HTMLElement>(".ds-mission__moment")?.style.getPropertyValue("--at");
const tip = () => document.querySelector(".ds-recap__tip")?.textContent;

it("shows the same moment in both charts, whichever the pointer is over", () => {
  render(<MissionTimeline run={run} now={30 * MIN} span={30 * MIN} />);
  // Half of the way: 9:15, where the search ended
  fireEvent.pointerMove(document.querySelector(".ds-lanes")!, { clientX: 500 });
  expect(tip()).toBe("9:15 AM Search");
  expect(Number(moment())).toBeCloseTo(0.5, 6);
  fireEvent.pointerMove(document.querySelector(".ds-recap__chart")!, { clientX: 600 });
  expect(tip()).toBe("9:20 AM Merge it");
  expect(Number(moment())).toBeCloseTo(2 / 3, 6);
  // Right of now there is nothing to point at
  fireEvent.pointerMove(document.querySelector(".ds-lanes")!, { clientX: 820 });
  expect(moment()).toBeUndefined();
});

it("keeps the filter and the marked agent between the clock and the tree", async () => {
  const onViewChange = vi.fn();
  render(<MissionTimeline run={run} now={30 * MIN} onViewChange={onViewChange} />);
  expect(document.querySelector(".ds-lanes")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: /^Needs you/ }));
  fireEvent.click(screen.getByRole("button", { name: /^Merge it/ }));
  fireEvent.click(screen.getByRole("radio", { name: "Tree" }));
  expect(onViewChange).toHaveBeenCalledWith("tree");
  await act(async () => {});
  expect(screen.getByRole("radio", { name: /^Needs you/ }).getAttribute("aria-checked")).toBe("true");
  expect(document.querySelector("[data-node='a']")!.hasAttribute("data-lit")).toBe(true);
  expect(document.querySelector("[data-node='b']")).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Clock" }));
  await act(async () => {});
  expect(document.querySelectorAll("[data-bar][data-lit]").length).toBe(2);
});
