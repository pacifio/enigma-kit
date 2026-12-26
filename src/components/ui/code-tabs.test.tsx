// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CodeTabs } from "./code-tabs";

const long = Array.from({ length: 40 }, (_, i) => `const line${i} = ${i};`).join("\n");
const tabs = [{ id: "npm", label: "npm", code: "npx add tree", language: "bash" }, { id: "src", label: "Source", code: long, language: "ts" }];
const copied = async () => navigator.clipboard.readText();

describe("CodeTabs", () => {
  it("switches between the ways it is written", async () => {
    const onChange = vi.fn();
    render(<CodeTabs label="Install" tabs={tabs} onChange={onChange} />);
    expect(screen.getByRole("tabpanel", { name: "npm" }).textContent).toContain("npx add tree");
    await userEvent.click(screen.getByRole("tab", { name: "Source" }));
    expect(onChange).toHaveBeenCalledWith("src");
    expect(screen.getByRole("tabpanel", { name: "Source" }).textContent).toContain("line0");
  });

  it("copies all of the code, also what is hidden, and says so", async () => {
    const user = userEvent.setup();
    const onCopy = vi.fn();
    render(<CodeTabs label="Source" tabs={[tabs[1]]} lines={10} onCopy={onCopy} />);
    await user.click(screen.getByRole("button", { name: "Copy Source" }));
    expect(await copied()).toBe(long);
    expect(onCopy).toHaveBeenCalledWith("src");
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("says when the browser doesn't allow copying", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("no"));
    render(<CodeTabs label="Source" tabs={tabs} />);
    await user.click(screen.getByRole("button", { name: "Copy npm" }));
    expect(await screen.findByRole("button", { name: "Couldn't copy" })).toBeTruthy();
  });

  it("opens long code on demand, and just shows what is only a little too long", async () => {
    const { rerender } = render(<CodeTabs label="Source" tabs={[tabs[1]]} lines={10} />);
    const more = screen.getByRole("button", { name: "Show all 40 lines" });
    await userEvent.click(more);
    expect(screen.getByRole("button", { name: "Show less" }).getAttribute("aria-expanded")).toBe("true");
    rerender(<CodeTabs label="Source" tabs={[tabs[1]]} lines={38} />);
    expect(screen.queryByRole("button", { name: /Show/ })).toBeNull();
  });

  it("shows nothing without a tab", () => {
    const { container } = render(<CodeTabs label="Nothing" tabs={[]} />);
    expect(container.textContent).toBe("");
  });
});
