// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMorph } from "@/kernel";
import { AgentGroup, groupState, type AgentGroupProps, type GroupAgent } from "./agent-group";

const lead: GroupAgent = { id: "lead", name: "Lead" };
const agents: GroupAgent[] = [
  { id: "scout", name: "Scout", task: "Collect prices", status: "done" },
  { id: "coder", name: "Coder", task: "Build the switch", status: "running" },
  { id: "tester", name: "Tester", task: "Test it" },
];
const message = { from: "scout", to: "lead", text: "14 prices, 3 changed" };
const setup = (props: Partial<AgentGroupProps> = {}) => render(<AgentGroup title="Pricing" lead={lead} agents={agents} message={message} {...props} />);
const logos = () => [...document.querySelectorAll<HTMLElement>("[data-glide]")];
const pill = () => screen.getByRole("button");

describe("AgentGroup", () => {
  it("moves the logos when it opens and doesn't redraw them", () => {
    setup();
    const before = logos();
    expect(before.map((l) => l.dataset.glide)).toEqual(["lead", "scout", "coder", "tester"]);
    fireEvent.click(pill());
    const after = logos();
    expect(after).toHaveLength(4);
    after.forEach((l, i) => expect(l).toBe(before[i]));
    fireEvent.click(pill());
    logos().forEach((l, i) => expect(l).toBe(before[i]));
  });

  it("has the focus on the pill again when it folds, by the cross and by Escape from anywhere inside", () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ id: `a${i}`, name: `Agent ${i}` }));
    setup({ agents: many });
    const button = pill();
    button.focus();
    fireEvent.click(button);
    expect(button.getAttribute("aria-label")).toBe("Close Pricing");
    // More than fit: the list can be scrolled with the keyboard
    const list = screen.getByRole("list", { name: "Agents" });
    list.focus();
    fireEvent.keyDown(list, { key: "Escape" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(document.activeElement).toBe(button);
  });

  it("says how many are at work while it is shut", () => {
    setup();
    expect(pill().getAttribute("aria-label")).toBe("Pricing: Lead and 3 agents, 1 running");
    expect(screen.getByText("1 running")).toBeTruthy();
    expect(screen.queryByText("Collect prices")).toBeNull();
  });

  it("picks the most urgent fact", () => {
    const of = (...s: GroupAgent["status"][]) => groupState(s.map((status) => ({ status })))?.label;
    expect(of("running", "waiting", "failed")).toBe("1 needs you");
    expect(of("running", "failed")).toBe("1 failed");
    expect(of("done", "skipped")).toBe("All done");
    expect(of("done", undefined)).toBe("1 of 2 done");
    expect(of(undefined)).toBe("Queued");
    expect(of("done", "paused")).toBe("1 paused");
    expect(groupState([])).toBeNull();
  });

  it("shows who was handed what, how it stands and the last message", () => {
    setup({ defaultOpen: true });
    const rows = within(screen.getByRole("list", { name: "Agents" })).getAllByRole("listitem");
    expect(rows[0].textContent).toBe("PricingLead leads, 1 of 3 done");
    expect(rows[1].textContent).toBe("ScoutCollect prices");
    expect(within(rows[1]).getByRole("img", { name: "Done" })).toBeTruthy();
    expect(within(rows[3]).getByRole("img", { name: "Queued" })).toBeTruthy();
    expect(screen.getByText("Scout to Lead").closest("p")!.textContent).toBe("Last message, Scout to Lead 14 prices, 3 changed");
  });

  it("counts the logos that don't fit, and copes with none and with waiting for them", () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ id: `a${i}`, name: `Agent ${i}` }));
    const { rerender } = setup({ agents: many });
    expect(logos()).toHaveLength(4);
    expect(screen.getByText("+8")).toBeTruthy();
    rerender(<AgentGroup title="Pricing" lead={lead} agents={[]} open />);
    expect(screen.getByText("Lead has no subagents yet")).toBeTruthy();
    rerender(<AgentGroup title="Pricing" lead={lead} agents={[]} open loading />);
    expect(screen.getByRole("status", { name: "Loading the group" })).toBeTruthy();
    expect(screen.queryByText(/no subagents/)).toBeNull();
  });

  it("asks when it is controlled, and announces what changed", async () => {
    vi.useFakeTimers();
    const onOpenChange = vi.fn();
    const { rerender } = setup({ open: false, onOpenChange });
    fireEvent.click(pill());
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(pill().getAttribute("aria-expanded")).toBe("false");
    rerender(<AgentGroup title="Pricing" lead={lead} agents={agents.map((a) => ({ ...a, status: "done" }))} />);
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(screen.getByRole("status").textContent).toBe("Pricing: All done");
    vi.useRealTimers();
  });
});

describe("useMorph", () => {
  const natural = { width: 100, height: 32 };
  let running: { frames: Keyframe[]; currentTime: number; cancelled: boolean; onfinish?: () => void }[] = [];
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  const rect = proto.getBoundingClientRect;
  /** A box whose size is what an animation says, or its natural one */
  function fake() {
    let seen: { width: number; height: number } | null = null;
    proto.getBoundingClientRect = () => ({ ...(running.some((r) => !r.cancelled) ? (seen ?? natural) : natural) });
    proto.animate = function (this: HTMLElement, frames: Keyframe[]) {
      const a = { frames, currentTime: 0, cancelled: false, cancel: () => void (a.cancelled = true) };
      if (this.dataset.box) running.push(a);
      return a;
    };
    return (s: typeof seen) => (seen = s);
  }
  afterEach(() => {
    proto.getBoundingClientRect = rect;
    delete proto.animate;
    running = [];
    Object.assign(natural, { width: 100, height: 32 });
  });
  const Box = ({ n }: { n: number }) => {
    const ref = useRef<HTMLDivElement>(null);
    useMorph(ref);
    return <div ref={ref} data-box="1"><p>{n}</p></div>;
  };

  it("glides from size to size, goes on through a render in between, and turns around from where it is", () => {
    const at = fake();
    const { rerender } = render(<Box n={0} />);
    expect(running).toHaveLength(0);
    Object.assign(natural, { width: 340, height: 200 });
    rerender(<Box n={1} />);
    expect(running.at(-1)!.frames).toEqual([{ width: "100px", height: "32px" }, { width: "340px", height: "200px" }]);
    // Something else changed on the way
    at({ width: 220, height: 116 });
    running.at(-1)!.currentTime = 90;
    rerender(<Box n={2} />);
    expect(running.at(-1)!.frames[0]).toEqual({ width: "100px", height: "32px" });
    expect(running.at(-1)!.currentTime).toBe(90);
    // Shut again before it was open
    Object.assign(natural, { width: 100, height: 32 });
    rerender(<Box n={3} />);
    expect(running.at(-1)!.frames).toEqual([{ width: "220px", height: "116px" }, { width: "100px", height: "32px" }]);
  });
});
