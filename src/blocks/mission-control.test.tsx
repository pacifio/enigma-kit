// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { MissionControl } from "./mission-control";
import type { MissionRun } from "./mission-frame";

/* That the counts agree in all three areas is tested in mission-frame.test.tsx, for every filter and after an answer */
const run: MissionRun = {
  startedAt: 0,
  agents: [{ id: "a", name: "Lead" }, { id: "b", name: "Scout", parentId: "a" }],
  spans: [{ id: "1", agentId: "a", kind: "agent", name: "Plan", status: "running", start: 0 }, { id: "2", agentId: "b", kind: "agent", name: "Search", status: "running", start: 5_000 }],
  approvals: [{ id: "q", agentId: "b", title: "Merge it", risk: "low", status: "pending", at: 20_000 }],
};

it("starts with the tree, on the branch that needs somebody, and Tab comes to that first", () => {
  render(<MissionControl run={run} now={30_000} onDecide={() => {}} />);
  expect(document.querySelector(".ds-fleet")).toBeTruthy();
  const stops = [...document.querySelectorAll<HTMLElement>(".ds-mission :is(button, input, a, [tabindex='0'])")].filter((e) => e.tabIndex === 0 && !e.closest("[inert], [hidden], .ds-inbox__views"));
  expect(stops[0].textContent).toMatch(/^Merge itNeeds you/);
  expect(document.querySelector("[data-node='b']")).toBeTruthy();
});
