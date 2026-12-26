// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentGallery, standsUpright, type GalleryAgent } from "./agent-gallery";

const AGENTS: GalleryAgent[] = [
  { id: "a", name: "Scout", description: "Reads the news.", trigger: "It is Monday", steps: ["Reads"], limit: "Before it adds a source." },
  { id: "b", name: "Front desk", description: "Answers mails." },
  { id: "c", name: "Ledger", description: "Matches payments." },
];
/** jsdom has no layout, so the width is made up */
const wide = (px: number) => vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(px);
afterEach(() => vi.restoreAllMocks());

describe("AgentGallery", () => {
  it("stands upright only while the open one has room", () => {
    expect(standsUpright(800, 5)).toBe(true);
    expect(standsUpright(800, 14)).toBe(false);
    expect(standsUpright(380, 3)).toBe(false);
    expect(standsUpright(440, 1)).toBe(true);
  });

  it("is a list of tabs on a desktop, with one tab stop, and arrows open the next", () => {
    wide(800);
    const onOpenChange = vi.fn();
    render(<AgentGallery agents={AGENTS} title="Three agents" onOpenChange={onOpenChange} />);
    const tabs = screen.getAllByRole("tab");
    expect(screen.getByRole("tablist", { name: "Three agents" }).getAttribute("aria-owns")).toBe(tabs.map((t) => t.id).join(" "));
    expect(tabs.map((t) => [t.getAttribute("aria-selected"), t.tabIndex])).toEqual([["false", -1], ["true", 0], ["false", -1]]);
    tabs[1].focus();
    fireEvent.keyDown(tabs[1], { key: "ArrowRight" });
    expect(document.activeElement).toBe(tabs[2]);
    expect(onOpenChange).toHaveBeenLastCalledWith("c");
    fireEvent.keyDown(tabs[2], { key: "ArrowRight" });
    expect(screen.getByRole("tabpanel", { name: "Scout" }).hasAttribute("inert")).toBe(false);
    // Upright the open one stays open
    fireEvent.click(tabs[0]);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("keeps every text mounted and at its final width, so nothing rewraps", () => {
    // The width comes from the row and not from the panel. The browser drive measures the lines while a panel opens
    wide(800);
    render(<AgentGallery agents={AGENTS} />);
    const before = screen.getByText("Matches payments.");
    fireEvent.click(screen.getByRole("tab", { name: "Ledger" }));
    expect(screen.getByText("Matches payments.")).toBe(before);
    const css = [...document.querySelectorAll("style")].map((s) => s.textContent).join("");
    expect(css).toMatch(/\[data-upright\] \.ds-gal__page \{[^}]*width: calc\(100cqi/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.ds-gal \[data-upright\] > \.ds-gal__panel[^}]*transition: none/);
  });

  it("folds on a phone, where all may be shut", () => {
    wide(340);
    render(<AgentGallery agents={AGENTS} defaultOpen={null} />);
    expect(screen.queryByRole("tab")).toBeNull();
    const button = screen.getByRole("button", { name: "Scout" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("is a plain list without scripts", () => {
    const html = renderToStaticMarkup(<AgentGallery agents={AGENTS} />);
    for (const a of AGENTS) expect(html).toContain(a.description);
    expect(html).toMatch(/<noscript><style>[^<]*grid-template-rows: 1fr/);
  });

  it("offers the action for the open one, and shows one or none without tabs", () => {
    const onAction = vi.fn();
    const { rerender } = render(<AgentGallery agents={AGENTS.slice(0, 1)} onAction={onAction} />);
    expect(screen.queryByRole("tab")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "See it work: Scout" }));
    expect(onAction).toHaveBeenCalledExactlyOnceWith("a");
    rerender(<AgentGallery agents={[]} />);
    expect(screen.getByText("No agents to show yet")).toBeTruthy();
  });
});
