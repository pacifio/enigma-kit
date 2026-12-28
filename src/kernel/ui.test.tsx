// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { splitIcons } from "../../scripts/icons.mjs";
import { AgentMark, Fill, Keyframes } from "./index";

describe("Fill", () => {
  const filled = (share: number) => render(<Fill share={share} />).container.querySelector<HTMLElement>(".ds-fill")!.style.getPropertyValue("--fill");
  it("slides to its share and stays inside the track", () => {
    expect(filled(0.25)).toBe("25.00%");
    expect(filled(3)).toBe("100.00%");
    expect(filled(-1)).toBe("0.00%");
  });
  it("is empty when the share is no number", () => {
    expect(filled(NaN)).toBe("0.00%");
  });
});

describe("Keyframes", () => {
  it("change with the data and go with the component", () => {
    const { container, rerender, unmount } = render(<Keyframes>{"@keyframes a{to{opacity:0}}"}</Keyframes>);
    rerender(<Keyframes>{"@keyframes a{to{opacity:1}}"}</Keyframes>);
    expect(container.querySelector("style")!.textContent).toBe("@keyframes a{to{opacity:1}}");
    unmount();
    expect(document.body.innerHTML).not.toContain("@keyframes a");
  });
});

describe("AgentMark", () => {
  it("moves one part while it works, however many squares it has, and none at rest", () => {
    const { container, rerender } = render(<AgentMark id="lead" name="Lead" working />);
    expect(container.querySelectorAll(".ds-mark__wave")).toHaveLength(1);
    expect(container.querySelector("[role=img]")!.getAttribute("aria-label")).toBe("Lead");
    rerender(<AgentMark id="lead" name="Lead" />);
    expect(container.querySelector(".ds-mark__wave")).toBeNull();
  });
});

describe("splitIcons", () => {
  it("imports each icon from its own file, and keeps names and lines", () => {
    const out = splitIcons('import {\n  Search01Icon,\n  Clock01Icon as Clock,\n} from "@hugeicons/core-free-icons";\nconst a = 1;', "/app/src/a.tsx");
    expect(out).toMatch(/import Search01Icon from ".*Search01Icon\.js";/);
    expect(out).toMatch(/import Clock from ".*Clock01Icon\.js";/);
    expect(out.split("\n")).toHaveLength(5);
  });
  it("leaves an icon it can't find as it was", () => {
    expect(splitIcons('import { NoSuchIcon } from "@hugeicons/core-free-icons";', "/app/src/a.tsx")).toBe('import { NoSuchIcon } from "@hugeicons/core-free-icons";');
  });
});
