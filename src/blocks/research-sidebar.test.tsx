// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { TreeNode } from "@/components/ui/tree-view-clean";
import { pathTo, ResearchSidebar, type ResearchWork } from "./research-sidebar";

const pages: TreeNode[] = [{ id: "brief", label: "Brief" }, { id: "talks", label: "Interviews", children: [{ id: "graz", label: "Shop in Graz" }] }];
const hundred: ResearchWork[] = Array.from({ length: 100 }, (_, i) => ({ id: `h${i}`, title: `Summary ${i}`, at: -i * 3_600_000 }));
const models = [{ id: "m", name: "Medium", speed: 3, quality: 3, cost: 3 }, { id: "l", name: "Large", speed: 1, quality: 5, cost: 5 }];
const base = { brand: { name: "Research" }, places: [{ id: "home", label: "Home" }], notebook: { id: "n", title: "Coupons", pages }, now: 0 };
const button = (name: string | RegExp) => screen.getByRole("button", { name });

it("finds the way to a page", () => {
  expect(pathTo(pages, "graz")).toEqual(["Interviews", "Shop in Graz"]);
  expect(pathTo(pages, "nowhere")).toEqual([]);
});

describe("ResearchSidebar", () => {
  it("shows every level of a deep tree with its full name at hand", () => {
    const deep = (n: number): TreeNode => ({ id: `d${n}`, label: `Level ${n}`, children: n < 12 ? [deep(n + 1)] : undefined });
    render(<ResearchSidebar {...base} notebook={{ id: "n", title: "Law", pages: [deep(1)] }} defaultExpanded={Array.from({ length: 12 }, (_, i) => `d${i + 1}`)} />);
    const last = screen.getByRole("treeitem", { name: "Level 12" });
    expect(last.getAttribute("aria-level")).toBe("12");
    expect(within(last).getByTitle("Level 12")).toBeTruthy();
  });

  it("keeps the foot outside of what scrolls, two tab stops after 100 recent items", async () => {
    const user = userEvent.setup();
    render(<ResearchSidebar {...base} recent={hundred} defaultCurrent="h0" sources={{ count: 126, onOpen: () => {} }} />);
    const foot = button("126 sources");
    expect(foot.closest(".ui-sac__viewport")).toBeNull();
    button(/^Summary 0/).focus();
    // jsdom walks into inert parts, a browser doesn't
    const tab = async () => { do await user.tab(); while (document.activeElement!.closest("[inert]")); };
    await tab();
    expect(document.activeElement).toBe(button("80 more"));
    await tab();
    expect(document.activeElement).toBe(foot);
    await user.click(button("80 more"));
    expect(document.activeElement).toBe(button(/^Summary 20/));
    await tab();
    expect(document.activeElement).toBe(foot);
  });

  it("goes to a page and to recent work through the same onSelect", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<ResearchSidebar {...base} onSelect={onSelect} recent={hundred.slice(0, 2)} />);
    await user.click(screen.getByText("Brief"));
    expect(screen.getByRole("treeitem", { name: "Brief" }).getAttribute("aria-selected")).toBe("true");
    await user.click(button(/^Summary 1/));
    expect(screen.getByRole("treeitem", { name: "Brief" }).getAttribute("aria-selected")).toBe("false");
    expect(onSelect.mock.calls.flat()).toEqual(["brief", "h1"]);
  });

  it("marks the folded notebook as the place when the person is inside it", async () => {
    render(<ResearchSidebar {...base} defaultCurrent="graz" />);
    const book = button("Coupons");
    expect(book.getAttribute("aria-current")).toBeNull();
    await userEvent.setup().click(book);
    expect(book.getAttribute("aria-expanded")).toBe("false");
    expect(book.getAttribute("aria-current")).toBe("page");
  });

  it("opens the menu again from the rail, with the pages", async () => {
    const onCollapsedChange = vi.fn();
    render(<ResearchSidebar {...base} defaultCollapsed defaultNotebookOpen={false} onCollapsedChange={onCollapsedChange} />);
    expect(screen.getByRole("tree", { hidden: true }).closest("[inert]")).toBeTruthy();
    await userEvent.setup().click(button("Coupons"));
    expect(onCollapsedChange).toHaveBeenCalledWith(false);
    expect(screen.getByRole("tree").closest("[inert]")).toBeNull();
    expect(button("Coupons").getAttribute("aria-expanded")).toBe("true");
  });

  it("picks the model, from the rail too", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ResearchSidebar {...base} defaultCollapsed model={{ models, defaultValue: "m", onChange }} />);
    await user.click(button("Model: Medium"));
    await user.click(screen.getByRole("option", { name: /Large/, hidden: true }));
    expect(onChange).toHaveBeenCalledWith("l");
    expect(button("Model: Large")).toBeTruthy();
  });

  it("names the sources behind the count, and says what needs a person", () => {
    const icon = <svg />;
    render(<ResearchSidebar {...base} sources={{ count: 1, items: [{ id: "a", name: "Web", icon }, { id: "b", name: "Mail", icon }] }} recent={[{ id: "x", title: "Taxes", at: 0, status: "waiting" }]} />);
    expect(screen.getByRole("img", { name: "From Web, Mail" })).toBeTruthy();
    expect(screen.getByText("1 source")).toBeTruthy();
    expect(button(/Taxes.*Needs you/)).toBeTruthy();
  });

  it("explains an empty notebook", () => {
    render(<ResearchSidebar {...base} notebook={{ id: "n", title: "New", pages: [] }} recent={[]} />);
    expect(screen.getByText(/No pages yet/)).toBeTruthy();
    expect(screen.getByText(/Nothing yet/)).toBeTruthy();
  });
});
