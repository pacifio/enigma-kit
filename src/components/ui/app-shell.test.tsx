// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./app-shell";

let width = 1000;
beforeEach(() => {
  width = 1000;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width);
  return () => vi.restoreAllMocks();
});
const shell = (page = "one", view?: (el: HTMLDivElement | null) => void) => <AppShell nav={<a href="#a">Runs</a>} navLabel="places" bar={<b>Title</b>} pageKey={page} viewportRef={view}><p>{page}</p></AppShell>;

describe("AppShell", () => {
  it("shows panel and page side by side when there is room", () => {
    render(shell());
    expect(screen.getByRole("link", { name: "Runs" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open places" })).toBeNull();
    expect(screen.getByRole("main").textContent).toBe("one");
  });

  it("turns the panel into a drawer in a narrow box, and gives the focus back", async () => {
    width = 380;
    const { container } = render(shell());
    const nav = container.querySelector<HTMLElement>(".ds-shell__nav")!;
    const main = container.querySelector<HTMLElement>(".ds-shell__main")!;
    expect(nav.hasAttribute("inert")).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Open places" }));
    expect(nav.hasAttribute("inert")).toBe(false);
    expect(main.hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(nav);
    await userEvent.keyboard("{Escape}");
    expect(nav.hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open places" }));
  });

  it("starts a new page at the top and closes the drawer", async () => {
    width = 380;
    let view!: HTMLDivElement;
    const keep = (el: HTMLDivElement | null) => { if (el) view = el; };
    const { container, rerender } = render(shell("one", keep));
    view.scrollTop = 300;
    await userEvent.click(screen.getByRole("button", { name: "Open places" }));
    rerender(shell("two", keep));
    expect(view.scrollTop).toBe(0);
    expect(container.querySelector(".ds-shell")!.hasAttribute("data-open")).toBe(false);
  });
});
