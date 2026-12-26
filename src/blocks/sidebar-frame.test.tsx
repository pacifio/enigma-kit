// @vitest-environment jsdom
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { shownEntries, SidebarFrame, SidebarItem, SidebarItems, SidebarSection, SidebarSwap, SidebarUsage, type SidebarEntry } from "./sidebar-frame";

const rows = (n: number, more: Partial<SidebarEntry> = {}): SidebarEntry[] => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, label: `Row ${i}`, icon: <svg data-testid={`i${i}`} />, ...more }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (el: Element, init = {}) => {
  const e = createEvent.click(el, init);
  fireEvent(el, e);
  return e;
};

describe("shownEntries", () => {
  it("cuts a long list but keeps the current place and whoever is pressing", () => {
    const all = rows(20).map((r, i) => ({ ...r, pressing: i === 15 }));
    expect(shownEntries(all, 3, "r9").map((r) => r.id)).toEqual(["r0", "r1", "r2", "r9", "r15"]);
    expect(shownEntries(rows(4), 3, null)).toHaveLength(4);
  });
});

describe("SidebarFrame", () => {
  it("becomes a rail of the same rows: same elements, same names, focus kept", async () => {
    const user = userEvent.setup();
    const onCollapsedChange = vi.fn();
    render(<SidebarFrame label="Nordwind" onCollapsedChange={onCollapsedChange}><SidebarItems items={rows(2)} /></SidebarFrame>);
    const [icon, row] = [screen.getByTestId("i0"), button("Row 0")];
    await user.click(button("Collapse menu"));
    expect(onCollapsedChange).toHaveBeenCalledWith(true);
    expect(screen.getByRole("navigation", { name: "Nordwind" }).dataset.rail).toBe("true");
    expect(screen.getByTestId("i0")).toBe(icon);
    expect(button("Row 0")).toBe(row);
    expect(document.activeElement).toBe(button("Expand menu"));
  });

  it("shows labels as tooltips in the rail, and only there", async () => {
    const user = userEvent.setup();
    const menu = (collapsed: boolean) => <SidebarFrame label="N" collapsed={collapsed}><SidebarItems items={rows(1, { count: 4, counts: "unread" })} /></SidebarFrame>;
    const { rerender } = render(menu(false));
    await user.hover(button(/Row 0/));
    expect(screen.queryByRole("tooltip")).toBeNull();
    rerender(menu(true));
    await user.tab();
    expect(document.activeElement).toBe(button(/Row 0/));
    expect(screen.getByRole("tooltip").textContent).toBe("Row 0, 4 unread");
  });

  it("is one tab stop per list, on the current place, with arrows inside", async () => {
    const user = userEvent.setup();
    render(<SidebarFrame label="N" defaultCurrent="r2"><SidebarItems items={rows(5)} /></SidebarFrame>);
    await user.tab();
    expect(document.activeElement).toBe(button("Row 2"));
    expect(document.activeElement!.getAttribute("aria-current")).toBe("page");
    await user.keyboard("{ArrowDown}{End}");
    expect(document.activeElement).toBe(button("Row 4"));
    await user.keyboard("{Enter}");
    expect(button("Row 4").getAttribute("aria-current")).toBe("page");
    await user.tab();
    expect(document.activeElement).toBe(button("Collapse menu"));
  });

  it("leaves links to the browser unless somebody handles them", () => {
    const onSelect = vi.fn();
    const items = rows(1, { href: "#there" });
    const { rerender } = render(<SidebarFrame label="N" onSelect={onSelect}><SidebarItems items={items} /></SidebarFrame>);
    const link = () => screen.getByRole("link", { name: "Row 0" });
    expect(press(link(), { metaKey: true }).defaultPrevented).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
    expect(press(link()).defaultPrevented).toBe(true);
    expect(onSelect).toHaveBeenCalledWith("r0");
    rerender(<SidebarFrame label="N"><SidebarItems items={items} /></SidebarFrame>);
    expect(press(link()).defaultPrevented).toBe(false);
  });

  it("caps counts at 99+, says the real one, and keeps the room at zero", () => {
    const menu = (count: number) => <SidebarFrame label="N"><SidebarItem id="a" label="Inbox" count={count} counts="unread" /></SidebarFrame>;
    const { rerender, container } = render(menu(1204));
    expect(button("Inbox 1,204 unread")).toBeTruthy();
    expect(container.querySelector(".ds-side__count")!.textContent).toBe("99+");
    rerender(menu(0));
    expect(button("Inbox")).toBeTruthy();
    expect(container.querySelector(".ds-side__count")!.textContent).toBe("");
  });

  it("opens a long list and moves the focus to the first new row", async () => {
    const user = userEvent.setup();
    render(<SidebarFrame label="N" defaultCurrent="r8"><SidebarItems items={rows(12)} max={3} /></SidebarFrame>);
    expect(screen.queryByRole("button", { name: "Row 5" })).toBeNull();
    await user.click(button("8 more"));
    expect(document.activeElement).toBe(button("Row 3"));
  });

  it("brings each view back to where it was scrolled", () => {
    const menu = (view: string) => <SidebarFrame label="N" view={view}><SidebarItems items={rows(3)} /></SidebarFrame>;
    const { rerender, container } = render(menu("a"));
    const box = container.querySelector<HTMLElement>(".ui-sac__viewport")!;
    box.scrollTop = 120;
    fireEvent.scroll(box);
    rerender(menu("b"));
    expect(box.scrollTop).toBe(0);
    rerender(menu("a"));
    expect(box.scrollTop).toBe(120);
  });

  it("folds a section, and says what is hidden in it", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<SidebarFrame label="N"><SidebarSection title="Channels" hidden="2 failed" onOpenChange={onOpenChange}><SidebarItems items={rows(1)} /></SidebarSection></SidebarFrame>);
    expect(screen.queryByText("2 failed")).toBeNull();
    await user.click(button("Channels"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.getByText("2 failed")).toBeTruthy();
    expect(screen.getByTestId("i0").closest("[inert]")).toBeTruthy();
  });

  it("doesn't lose the focus when somebody else closes the menu", () => {
    const menu = (collapsed: boolean) => <SidebarFrame label="N" collapsed={collapsed}><SidebarSwap wide={<button type="button">In a tree</button>} rail={<SidebarItem label="Tree" onOpen={() => {}} />} /></SidebarFrame>;
    const { rerender } = render(menu(false));
    button("In a tree").focus();
    rerender(menu(true));
    expect(document.activeElement).toBe(button("Expand menu"));
  });

  it("can be made wider with the keyboard, within limits", async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    const Menu = () => {
      const [w, setW] = useState(264);
      return <SidebarFrame label="N" width={w} onWidthChange={(n) => { seen(n); setW(n); }}>x</SidebarFrame>;
    };
    render(<Menu />);
    screen.getByRole("separator").focus();
    await user.keyboard("{ArrowRight}{End}{ArrowRight}{Home}");
    expect(seen.mock.calls.flat()).toEqual([272, 380, 220]);
  });
});

describe("SidebarUsage", () => {
  const show = (used: number, limit = 10_000) => render(<SidebarFrame label="N"><SidebarUsage label="Task runs" used={used} limit={limit} detail="Resets Jan 1" action={{ label: "Upgrade", onClick: () => {} }} /></SidebarFrame>);
  it("says what is left, and offers more only when it runs out", () => {
    show(8412);
    expect(screen.getByText("1,588 of 10,000 left")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Upgrade" })).toBeNull();
  });
  it("offers more from 90% on, and stays honest over the limit", () => {
    show(10_250);
    expect(screen.getByText("250 over 10,000")).toBeTruthy();
    expect(button("Upgrade")).toBeTruthy();
  });
  it("doesn't make up a number", () => {
    show(NaN);
    expect(screen.getByText("Not known yet")).toBeTruthy();
  });
});
