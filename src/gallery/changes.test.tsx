// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import kit from "../../package.json";
import { releases } from "./changelog";
import { Changelog } from "./changes";
import { entries } from "./entries";

const number = (v: string) => v.split(".").reduce((n, p) => n * 1000 + Number(p), 0);

describe("the changelog", () => {
  it("begins with the version of the kit", () => {
    expect(releases[0].version).toBe(kit.version);
  });
  it("goes from the newest version to the oldest, and leaves out the first", () => {
    const all = releases.map((r) => number(r.version));
    expect(all).toEqual([...new Set(all)].sort((a, b) => b - a));
    expect(releases.map((r) => r.version)).not.toContain("1.0.0");
  });
  it("only names things that are in the gallery and have a demo", () => {
    for (const c of releases.flatMap((r) => r.changes)) expect(entries.find((e) => e.id === c.id)?.load, c.id).toBeTruthy();
  });
  it("shows what is new, running, with a way to its page", async () => {
    render(<Changelog />);
    const release = screen.getByRole("region", { name: "1.0.1" });
    expect(within(release).getByText("Dec 28, 2026")).toBeTruthy();
    expect(within(release).getByRole("link", { name: "Gooey Button" }).getAttribute("href")).toBe("/component/gooey-button");
    expect(within(release).getAllByRole("link", { name: "Skiper UI" }).map((a) => a.getAttribute("href"))).toEqual(["https://skiper-ui.com/", "https://skiper-ui.com/"]);
    expect(await within(release).findByRole("button", { name: "Run 4812" })).toBeTruthy();
    expect(await within(release).findByRole("button", { name: "Step up" })).toBeTruthy();
  });
});
