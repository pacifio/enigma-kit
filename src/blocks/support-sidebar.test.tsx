// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { readReplies, SupportSidebar, type SupportChannel } from "./support-sidebar";

const queues = [{ id: "inbox", label: "Inbox", count: 1204, counts: "unread", tone: "unread" as const }, { id: "at", label: "Mentions", count: 0, counts: "unread" }];
const replies = { onTime: 95, atRisk: 4, late: 1, places: { atRisk: { id: "risk" }, late: { id: "late", href: "#late" } } };
const base = { workspace: { name: "Support" }, queues };
const button = (name: string | RegExp) => screen.getByRole("button", { name });

it("reads replies without making anything up", () => {
  expect(readReplies({ onTime: 3, atRisk: NaN, late: -2 })).toEqual({ onTime: 3, atRisk: 0, late: 0, total: 3, share: 1 });
  expect(readReplies({ onTime: 0, atRisk: 0, late: 0 }).share).toBeNull();
});

describe("SupportSidebar", () => {
  it("links late replies to their queue, and marks it as the place", async () => {
    const onSelect = vi.fn();
    render(<SupportSidebar {...base} replies={replies} onSelect={onSelect} />);
    const late = screen.getByRole("link", { name: /Late\s*1/ });
    expect(late.getAttribute("href")).toBe("#late");
    await userEvent.setup().click(late);
    expect(onSelect).toHaveBeenCalledWith("late");
    expect(late.getAttribute("aria-current")).toBe("page");
    // On time has no queue here, so it doesn't look as if it could be opened
    expect(screen.queryByRole("button", { name: /On time/ })).toBeNull();
  });

  it("goes to the late ones from the rail", async () => {
    const onSelect = vi.fn();
    render(<SupportSidebar {...base} replies={replies} onSelect={onSelect} defaultCollapsed />);
    await userEvent.setup().click(screen.getByRole("link", { name: "First reply" }));
    expect(onSelect).toHaveBeenCalledWith("late");
  });

  it("shows even one late reply among many in the bar, and says the bar in words", () => {
    render(<SupportSidebar {...base} replies={{ ...replies, onTime: 9_999 }} />);
    const bar = screen.getByRole("img", { name: "99% on time, 4 at risk, 1 late" });
    expect(Number((bar.querySelector("[data-part='late']") as HTMLElement).style.flexGrow)).toBeGreaterThan(0);
  });

  it("puts unread counts into the names, in full", () => {
    const channels: SupportChannel[] = [{ id: "mail", name: "Mail", icon: null, unread: 7 }];
    render(<SupportSidebar {...base} channels={channels} views={[{ id: "closed", label: "Closed", count: 2310 }]} />);
    expect(button("Inbox 1,204 unread")).toBeTruthy();
    expect(button("Mentions")).toBeTruthy();
    expect(button("Mail 7 unread")).toBeTruthy();
    const view = screen.getByRole("treeitem", { name: "Closed" });
    expect(document.getElementById(view.getAttribute("aria-describedby")!)!.textContent).toBe("99+2,310 conversations");
  });

  it("changes a count without a new row or losing the focus", () => {
    const { rerender } = render(<SupportSidebar {...base} />);
    const row = button(/^Inbox/);
    row.focus();
    rerender(<SupportSidebar {...base} queues={[{ ...queues[0], count: 9 }, queues[1]]} />);
    expect(button("Inbox 9 unread")).toBe(row);
    expect(document.activeElement).toBe(row);
  });

  it("says who is there in words", () => {
    render(<SupportSidebar {...base} team={[{ id: "a", name: "Ines Roth", presence: "online" }, { id: "b", name: "Scout", agent: {}, presence: "busy" }]} />);
    const team = within(screen.getByRole("list", { name: "Team" }));
    expect(team.getAllByRole("button").map((b) => b.textContent)).toEqual([expect.stringContaining("Online"), expect.stringContaining("Busy")]);
  });

  it("says a broken channel needs somebody, also when the channels are folded", async () => {
    render(<SupportSidebar {...base} channels={[{ id: "phone", name: "Phone", icon: null, problem: "The sign-in ran out" }]} />);
    expect(button(/Phone.*The sign-in ran out.*Needs you/)).toBeTruthy();
    await userEvent.setup().click(button("Channels"));
    expect(screen.getByText("1 needs you")).toBeTruthy();
  });

  it("explains the first day", () => {
    render(<SupportSidebar {...base} queues={[]} views={[]} channels={[]} team={[]} replies={{ onTime: 0, atRisk: 0, late: 0 }} />);
    for (const text of [/No queues yet/, /No views yet/, /No channels yet/, /Nobody else/]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("img", { name: "no replies yet" })).toBeTruthy();
  });
});
