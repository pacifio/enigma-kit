// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Head } from "./head";
import { fromHash, linkOf } from "./shell";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({}) }));
afterEach(() => vi.restoreAllMocks());

describe("the top of a page", () => {
  it("copies the prompt with the address of this site, and says so", async () => {
    const user = userEvent.setup();
    render(<Head title="Agent Tree" about="Who started whom" prompt={(site) => `Read ${site}/llms.txt`} />);
    expect(screen.getByRole("heading", { level: 1, name: "Agent Tree" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Copy prompt" }));
    expect(await navigator.clipboard.readText()).toBe(`Read ${location.origin}/llms.txt`);
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
  });
  it("says when the browser doesn't let it", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("no"));
    render(<Head title="Agent Tree" about="" prompt={() => "x"} />);
    await user.click(screen.getByRole("button", { name: "Copy prompt" }));
    expect(await screen.findByRole("button", { name: "Can't copy" })).toBeTruthy();
  });
});

describe("links", () => {
  it("forwards the addresses from before every page had its own", () => {
    expect(fromHash("#component/agent-tree")).toBe("/component/agent-tree");
    expect(fromHash("#shot/block/kpi-board?dark")).toBe("/shot#block/kpi-board?dark");
    expect(fromHash("")).toBeNull();
    expect(fromHash("#//evil.example")).toBeNull();
  });
  it("only takes over plain clicks on pages of this site", () => {
    const click = (html: string, more = {}) => {
      document.body.innerHTML = html;
      return linkOf({ target: document.querySelector("a")!, defaultPrevented: false, button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...more });
    };
    expect(click('<a href="/component/agent-tree">x</a>')).toBe("/component/agent-tree");
    expect(click('<a href="/">x</a>')).toBe("/");
    expect(click('<a href="/component/agent-tree">x</a>', { metaKey: true })).toBeNull();
    for (const href of ["https://www.affectui.com/", "//evil.example", "/llms.txt", "#top"]) expect(click(`<a href="${href}">x</a>`), href).toBeNull();
    expect(click('<a href="/x" target="_blank">x</a>')).toBeNull();
    expect(click('<div data-stage=""><a href="/orders">x</a></div>')).toBeNull();
  });
});
