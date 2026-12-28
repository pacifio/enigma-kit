// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Install } from "./install";

const code = (name: string) => screen.getByRole("region", { name }).textContent!.replace(/\s+/g, " ");

describe("the page about installing", () => {
  it("has the command for each package manager", async () => {
    render(<Install />);
    const box = screen.getByRole("region", { name: "Install the package" });
    expect(code("Install the package")).toContain("npm install enigma-kit");
    await userEvent.click(within(box).getByText("bun"));
    expect(code("Install the package")).toContain("bun add enigma-kit");
  });
  it("names the registry the same way in the file and in the command", () => {
    render(<Install />);
    expect(code("Add the registry")).toContain('"@enigma-kit": "http');
    expect(code("Add the registry")).toContain("/r/{name}.json");
    expect(code("Add a component")).toContain("shadcn@latest add @enigma-kit/agent-tree");
  });
});
