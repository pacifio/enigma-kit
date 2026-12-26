// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Profiler } from "react";
import { describe, expect, it, vi } from "vitest";
import { NavPanel, type NavPanelGroup, type NavPanelProps } from "./nav-panel";

const groups: NavPanelGroup[] = [
  { id: "work", label: "Work", items: [{ id: "runs", label: "Runs" }, { id: "inbox", label: "Inbox", keywords: "mail" }] },
  { id: "agents", label: "Agents", items: [{ id: "scout", label: "Scout" }, { id: "coder", label: "Coder", href: "#coder" }] },
];
const show = (props: Partial<NavPanelProps> = {}) => render(<NavPanel label="Places" groups={groups} {...props} />);
const names = () => [...document.querySelectorAll(".ds-nav__row[data-index] .ds-nav__name")].map((n) => n.textContent);

describe("NavPanel", () => {
  it("marks the current place and tells about another one", async () => {
    const onSelect = vi.fn();
    show({ current: "runs", onSelect });
    expect(screen.getByRole("button", { name: "Runs" }).getAttribute("aria-current")).toBe("page");
    await userEvent.click(screen.getByRole("link", { name: "Coder" }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("coder");
    // Controlled: it moves when the owner says so
    expect(screen.getByRole("button", { name: "Runs" }).getAttribute("aria-current")).toBe("page");
  });

  it("shows a group without a name as plain rows that can't be folded", async () => {
    show({ groups: [{ id: "top", items: [{ id: "home", label: "Overview" }] }, ...groups], defaultClosed: ["top", "work", "agents"] });
    expect(names()).toEqual(["Overview"]);
    expect(document.querySelectorAll(".ds-nav__title")).toHaveLength(2);
    await userEvent.type(screen.getByRole("searchbox"), "undefined");
    expect(names()).toEqual([]);
  });

  it("leaves a link to the browser for a new tab", () => {
    const onSelect = vi.fn();
    show({ onSelect });
    fireEvent.click(screen.getByRole("link", { name: "Coder" }), { metaKey: true });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("finds by name and by keyword, best first, and opens the best with Enter", async () => {
    const onSelect = vi.fn();
    show({ onSelect });
    const field = screen.getByRole("searchbox");
    await userEvent.type(field, "mail");
    expect(names()).toEqual(["Inbox"]);
    await userEvent.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith("inbox");
    await userEvent.keyboard("{Escape}");
    expect(names()).toEqual(["Runs", "Inbox", "Scout", "Coder"]);
    fireEvent.change(field, { target: { value: "zzz" } });
    expect(screen.getByText("Nothing found for “zzz”.")).toBeTruthy();
  });

  it("goes to the search with / and from there into the rows and back", async () => {
    show();
    await userEvent.keyboard("/");
    const field = screen.getByRole("searchbox");
    expect(document.activeElement).toBe(field);
    expect((field as HTMLInputElement).value).toBe("");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Inbox" }));
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(document.activeElement).toBe(field);
  });

  it("is one tab stop, on the current place", () => {
    show({ current: "scout" });
    const stops = [...document.querySelectorAll<HTMLElement>(".ds-nav__row")].filter((r) => r.tabIndex === 0);
    expect(stops.map((s) => s.textContent)).toEqual(["Scout"]);
  });

  it("folds a group, skips its rows with the keys, and shows that the current place is inside", async () => {
    show({ current: "scout" });
    const title = screen.getByRole("button", { name: /^Agents/ });
    await userEvent.click(title);
    expect(title.getAttribute("aria-expanded")).toBe("false");
    expect(names()).toEqual(["Runs", "Inbox"]);
    expect(within(title).getByTitle("You are in here")).toBeTruthy();
  });

  it("renders nothing when the pointer runs over the rows", () => {
    const onRender = vi.fn();
    render(<Profiler id="nav" onRender={onRender}><NavPanel label="Places" groups={groups} /></Profiler>);
    const before = onRender.mock.calls.length;
    const light = document.querySelector('[data-kind="hover"]')!;
    fireEvent.pointerOver(screen.getByRole("button", { name: "Runs" }));
    expect(light.hasAttribute("data-on")).toBe(true);
    fireEvent.pointerOver(screen.getByRole("button", { name: "Inbox" }));
    fireEvent.pointerLeave(document.querySelector(".ds-nav__list")!);
    expect(light.hasAttribute("data-on")).toBe(false);
    expect(onRender.mock.calls.length).toBe(before);
  });
});
