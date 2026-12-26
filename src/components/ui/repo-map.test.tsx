// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collides, folderOf, layoutRepo, RepoMap, type RepoAgent, type RepoFile } from "./repo-map";

const files: RepoFile[] = [
  { path: "src/lib/auth.ts", lines: 320, edits: [{ agent: "auth", added: 64, removed: 12 }] },
  { path: "src/lib/session.ts", lines: 240 },
  { path: "src/ui/Form.tsx", lines: 210, edits: [{ agent: "ui", added: 5 }, { agent: "auth", added: 1 }] },
  { path: "tests/auth.test.ts", lines: 230 },
  { path: "src/lib/empty.ts", lines: 0 },
];
const agents: RepoAgent[] = [{ id: "auth", name: "Auth agent", file: "src/lib/auth.ts", color: "red" }, { id: "ui", name: "UI agent", file: "src/ui/Form.tsx", action: "read", color: "blue", task: "Wider fields" }];
const thousands = (n: number): RepoFile[] => Array.from({ length: n }, (_, i) => ({ path: `packages/p${(i * 7) % 60}/src/f${i}.ts`, lines: 5 + ((i * 37) % 101) ** 2 / 14 }));
const map = () => screen.getByRole("group", { name: /, map$/ });
const tile = (name: RegExp) => within(map()).getByRole("button", { name });
const style = () => [...document.querySelectorAll<HTMLElement>("[data-tile]")].map((e) => [e.dataset.tile, e.style.left, e.style.top, e.style.width, e.style.height]);
const row = (name: RegExp) => within(document.querySelector<HTMLElement>(".ds-rmap__list")!).getByRole("button", { name });
const rowNames = () => [...document.querySelectorAll(".ds-rmap__list button")].map((b) => b.getAttribute("aria-label")!.split(",")[0]);
const find = (q: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value: q } });

describe("layoutRepo", () => {
  it("puts every file with lines into exactly one tile, inside its folder and without overlaps", () => {
    const many = thousands(3000);
    const { tiles, folders } = layoutRepo(many, 690, 360);
    expect(tiles.flatMap((t) => t.ids).sort()).toEqual(many.map((f) => f.path).sort());
    for (const t of tiles) {
      const f = folders.find((x) => x.name === t.folder);
      const box = f?.rect ?? { x: 0, y: 0, width: 690, height: 360 };
      expect(t.rect.x).toBeGreaterThanOrEqual(box.x - 0.01);
      expect(t.rect.y).toBeGreaterThanOrEqual(box.y - 0.01);
      expect(t.rect.x + t.rect.width).toBeLessThanOrEqual(box.x + box.width + 0.01);
      expect(t.rect.y + t.rect.height).toBeLessThanOrEqual(box.y + box.height + 0.01);
      expect(Math.min(t.rect.width, t.rect.height)).toBeGreaterThan(4);
    }
    for (const [i, a] of tiles.entries()) for (const b of tiles.slice(i + 1)) expect(a.rect.x + a.rect.width <= b.rect.x + 0.01 || b.rect.x + b.rect.width <= a.rect.x + 0.01 || a.rect.y + a.rect.height <= b.rect.y + 0.01 || b.rect.y + b.rect.height <= a.rect.y + 0.01).toBe(true);
  });
  it("lays 3,000 files out well under 100ms", () => {
    const many = thousands(3000);
    layoutRepo(many, 690, 360);
    const runs = Array.from({ length: 5 }, () => { const t = performance.now(); layoutRepo(many, 690, 360); return performance.now() - t; });
    expect(Math.min(...runs)).toBeLessThan(50);
  });
  it("groups by as many folders as asked for", () => {
    expect([folderOf("src/a/b/c.ts"), folderOf("src/a/b/c.ts", 1), folderOf("c.ts")]).toEqual(["src/a", "src", "Top level"]);
  });
  it("calls it a conflict when one of two writes", () => {
    const at = (...actions: ("edit" | "read")[]) => collides(actions.map((action, i) => ({ id: `${i}`, name: "", action })));
    expect([at("edit"), at("read", "read"), at("edit", "read"), at("edit", "edit")]).toEqual([false, false, true, true]);
  });
});

describe("RepoMap", () => {
  beforeEach(() => void vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(690));
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it("only changes colors while agents work: no tile moves until a file comes", () => {
    const { rerender } = render(<RepoMap files={files} agents={agents} />);
    const before = style();
    const color = tile(/session\.ts/).style.getPropertyValue("--tile");
    const grown = files.map((f) => (f.path.endsWith("session.ts") ? { ...f, lines: 900, edits: [{ agent: "auth", added: 660 }] } : f));
    rerender(<RepoMap files={[...grown].reverse()} agents={agents} />);
    expect(style()).toEqual(before);
    expect(color).not.toBe("red");
    expect(tile(/session\.ts, 900 lines/).style.getPropertyValue("--tile")).toBe("red");
    rerender(<RepoMap files={[...grown, { path: "src/lib/new.ts", lines: 300 }]} agents={agents} />);
    expect(tile(/new\.ts/)).toBeTruthy();
    expect(style()).not.toEqual(before);
  });
  it("puts each agent's mark into its tile and keeps the element when it moves on", () => {
    const { rerender } = render(<RepoMap files={files} agents={agents} />);
    const mark = document.querySelector<HTMLElement>('[data-glide="auth"]')!;
    const inTile = (name: RegExp) => {
      const t = tile(name).style;
      const [x, y] = [parseFloat(mark.style.left) + 10, parseFloat(mark.style.top) + 10];
      return x > parseFloat(t.left) && x < parseFloat(t.left) + parseFloat(t.width) && y > parseFloat(t.top) && y < parseFloat(t.top) + parseFloat(t.height);
    };
    expect(inTile(/lib\/auth\.ts/)).toBe(true);
    rerender(<RepoMap files={files} agents={[{ ...agents[0], file: "tests/auth.test.ts" }, agents[1]]} />);
    expect(document.querySelector('[data-glide="auth"]')).toBe(mark);
    expect(inTile(/auth\.test\.ts/)).toBe(true);
  });
  it("warns about two agents in one file, in color, words and for screen readers", () => {
    vi.useFakeTimers();
    const { rerender } = render(<RepoMap files={files} agents={agents} />);
    expect(screen.queryByText("1 conflict")).toBeNull();
    rerender(<RepoMap files={files} agents={[agents[0], { ...agents[1], file: "src/lib/auth.ts" }]} />);
    expect(screen.getByText("1 conflict")).toBeTruthy();
    expect(tile(/auth\.ts, 320 lines, conflict, Auth agent editing and UI agent reading/).style.getPropertyValue("--tile")).toBe("var(--ds-warning)");
    expect(rowNames()[0]).toBe("src/lib/auth.ts");
    act(() => void vi.advanceTimersByTime(800));
    expect(screen.getByRole("status").textContent).toBe("Conflict: Auth agent and UI agent are in auth.ts");
  });
  it("shows a conflict in a file that has no tile of its own", () => {
    const many = [...thousands(3000), { path: "packages/p3/src/needle.ts", lines: 1 }];
    const both = agents.map((a) => ({ ...a, file: "packages/p3/src/needle.ts" }));
    render(<RepoMap files={many} agents={both} />);
    expect(tile(/conflict/).style.getPropertyValue("--tile")).toBe("var(--ds-warning)");
  });
  it("finds small files through their tile and through the search", () => {
    const many = [...thousands(3000), { path: "packages/p3/src/needle.ts", lines: 1 }];
    render(<RepoMap files={many} />);
    expect(document.querySelector('[data-tile="packages/p3/src/needle.ts"]')).toBeNull();
    find("needle");
    expect(rowNames()).toEqual(["packages/p3/src/needle.ts"]);
    fireEvent.click(row(/needle/));
    expect(screen.getByRole("dialog", { name: "needle.ts" })).toBeTruthy();
    fireEvent.click(row(/needle/));
    find("");
    const small = within(map()).getAllByRole("button", { name: /small files? in packages|in small folders/ })[0];
    const count = parseInt(small.getAttribute("aria-label")!.replace(",", ""));
    fireEvent.click(small);
    expect(screen.getByRole("heading", { level: 4 }).textContent).toContain(small.getAttribute("aria-label")!.split(",")[0]);
    expect(count).toBeGreaterThan(1);
    fireEvent.keyDown(small, { key: "Escape" });
    expect(screen.getByRole("heading", { level: 4 }).textContent).toBe("Largest files");
  });
  it("reaches a tile of small files with the arrow keys", () => {
    render(<RepoMap files={thousands(3000)} />);
    const first = map().querySelector<HTMLElement>('[tabindex="0"]')!;
    const ids = [...map().querySelectorAll<HTMLElement>("[data-tile]")].map((e) => e.dataset.tile!);
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "End" });
    expect((document.activeElement as HTMLElement).dataset.tile).toBe(ids.at(-1));
    expect(ids.at(-1)!.startsWith("\u0001") || ids.some((id) => id.startsWith("\u0001"))).toBe(true);
    const small = [...map().querySelectorAll<HTMLElement>("[data-tile]")].find((e) => e.dataset.tile!.startsWith("\u0001"))!;
    expect(document.querySelector(`[data-tile="${CSS.escape(small.dataset.tile!)}"]`)).toBe(small);
  });
  it("keeps one agent's files clear and lists only those, until Escape", () => {
    const change = vi.fn();
    render(<RepoMap files={files} agents={agents} onAgentChange={change} />);
    const button = screen.getByRole("button", { name: /^UI agent/ });
    fireEvent.click(button);
    expect(change).toHaveBeenLastCalledWith("ui");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(rowNames()).toEqual(["src/ui/Form.tsx"]);
    expect(tile(/lib\/auth\.ts/).style.getPropertyValue("--tile")).toContain("25%");
    expect(tile(/Form\.tsx/).style.getPropertyValue("--tile")).toBe("red");
    fireEvent.keyDown(button, { key: "Escape" });
    expect(change).toHaveBeenLastCalledWith(null);
    expect(tile(/lib\/auth\.ts/).style.getPropertyValue("--tile")).toBe("red");
  });
  it("opens a file with who changed it and who is in it", () => {
    render(<RepoMap files={files} agents={agents} />);
    fireEvent.click(tile(/Form\.tsx/));
    const card = screen.getByRole("dialog", { name: "Form.tsx" });
    expect(card.textContent).toContain("UI agent+5");
    expect(card.textContent).toContain("Auth agent+1");
    expect(card.textContent).toContain("UI agent is reading it: Wider fields");
  });
  it("lists a file without lines and says that it has no tile", () => {
    render(<RepoMap files={files} />);
    find("empty");
    expect(row(/empty\.ts, empty, not in the map/)).toBeTruthy();
    expect(document.querySelectorAll("[data-tile]")).toHaveLength(4);
  });
  it("shows folders with bars instead of a map when it is narrow", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(340);
    render(<RepoMap files={files} agents={agents} />);
    expect(document.querySelector("[data-tile]")).toBeNull();
    fireEvent.click(within(screen.getByRole("list", { name: /folders by size/ })).getByRole("button", { name: /^src\/lib/ }));
    expect(rowNames().sort()).toEqual(["src/lib/auth.ts", "src/lib/empty.ts", "src/lib/session.ts"]);
  });
  it("says when it is empty, loading or failed", () => {
    const retry = vi.fn();
    const { rerender } = render(<RepoMap files={[]} />);
    expect(screen.getByText(/No files yet/)).toBeTruthy();
    rerender(<RepoMap files={[]} loading />);
    expect(screen.getByRole("region").getAttribute("aria-busy")).toBe("true");
    rerender(<RepoMap files={[]} error="Not readable." onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalled();
  });
});
