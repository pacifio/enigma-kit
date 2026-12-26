import { BubbleChatIcon, ChartColumnIcon, ChartLineData01Icon, Clock01Icon, Compass01Icon, ComputerIcon, CreditCardIcon, CursorPointer01Icon, DashboardSquare01Icon, FlowIcon, GitBranchIcon, GridIcon, Home01Icon, KanbanIcon, KeyboardIcon, Layers01Icon, LayoutLeftIcon, ListViewIcon, Moon02Icon, Notification01Icon, PackageIcon, PaintBoardIcon, Search01Icon, Sun03Icon, Table01Icon, TextFontIcon, TextIcon, UserCheck01Icon, WorkflowSquare01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/ui/app-shell";
import { CommandMenu, type Command } from "@/components/ui/command-menu";
import { IconButton } from "@/components/ui/icon-button-clean";
import { Kbd } from "@/components/ui/kbd-clean";
import { NavPanel, type NavPanelGroup } from "@/components/ui/nav-panel";
import { entries, groupOf, type Entry } from "./entries";
import { Home } from "./home";
import { firstExample, toHtml } from "./html";
import { Page } from "./page";
import { Stage } from "./stage";

/*
 * The library: every component and block of the kit with its preview, install command, React, HTML and props. The frame
 * is made of the kit's own App Shell, Nav Panel and Command Menu. #shot/<id>?dark renders one demo alone, for pictures, and with &live as it moves, for
 * the measurements of scripts/perf.mjs.
 */

const ICONS: Record<string, typeof Home01Icon> = {
  "Asking a person": UserCheck01Icon, "Row lists": ListViewIcon, Trails: GitBranchIcon, Timelines: Clock01Icon, Graphs: WorkflowSquare01Icon, Flows: FlowIcon, "Agent charts": ChartLineData01Icon, "Cells and strips": GridIcon, "Agent tables": Table01Icon, Boards: KanbanIcon, "Card decks": Layers01Icon, Treemaps: DashboardSquare01Icon, "Text that streams": TextIcon, Scenes: ComputerIcon,
  "App shell": LayoutLeftIcon, Chat: BubbleChatIcon, "Data display": ChartColumnIcon, Inputs: KeyboardIcon, Navigation: Compass01Icon, Buttons: CursorPointer01Icon, Cards: CreditCardIcon, Text: TextFontIcon, Feedback: Notification01Icon, Sidebars: LayoutLeftIcon, Blocks: PackageIcon, "Beautiful UI": PaintBoardIcon,
};
const ORDER = Object.keys(ICONS);
const icon = (glyph: typeof Home01Icon, size = 14) => <HugeiconsIcon icon={glyph} size={size} strokeWidth={1.5} />;

const pages = new Map(entries.map((e) => [e.id, e]));
const shelves: [string, Entry[]][] = (() => {
  const out = new Map<string, Entry[]>(ORDER.map((n) => [n, []]));
  for (const e of entries) out.set(groupOf(e), [...(out.get(groupOf(e)) ?? []), e]);
  return [...out].filter(([, list]) => list.length);
})();
const inOrder = shelves.flatMap(([, list]) => list);

const menu: NavPanelGroup[] = [
  { id: "start", items: [{ id: "", label: "Overview", href: "#" }] },
  ...shelves.map(([name, list]) => ({ id: name.toLowerCase().replaceAll(" ", "-"), label: name, icon: icon(ICONS[name] ?? PackageIcon), items: list.map((e) => ({ id: e.id, label: e.name, href: `#${e.id}`, keywords: `${e.slug} ${e.about}` })) })),
];
const commands: Command[] = [
  { id: "", label: "Overview", group: "Go to" },
  ...inOrder.map((e) => ({ id: e.id, label: e.name, group: groupOf(e), keywords: `${e.slug} ${e.about}` })),
];

const read = () => decodeURIComponent(location.hash.slice(1));
const useHash = () => {
  const [hash, setHash] = useState(read);
  useEffect(() => {
    const on = () => setHash(read());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash;
};
const go = (id: string) => void (location.hash = id);

export function App() {
  const hash = useHash();
  if (hash.startsWith("shot/")) return <Shot id={hash.slice(5).split("?")[0]} dark={hash.includes("dark")} still={!hash.includes("live")} />;
  return <Gallery hash={hash} />;
}

type Theme = "light" | "dark";

function Gallery({ hash }: { hash: string }) {
  const current = pages.get(hash);
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem("theme") as Theme | null) ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const root = document.documentElement;
    // All at once: parts that fade their colors on hover would trail behind the rest
    root.className = `${theme} g-still`;
    void root.offsetWidth;
    root.className = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);
  useEffect(() => {
    document.title = current ? `${current.name} – Enigma Kit` : "Enigma Kit";
  }, [current]);

  const turn = () => setTheme(theme === "dark" ? "light" : "dark");

  const nav = useMemo(() => <NavPanel label="Components" groups={menu} current={current?.id ?? ""} hotkey={current ? "/" : null} header={<a className="g-brand" href="#"><img src="./enigma.svg" alt="" width={20} height={20} />Enigma Kit<span>{entries.length}</span></a>} />, [current]);

  return (
    <div className="g">
      <AppShell
        nav={nav} navLabel="components" pageKey={hash}
        bar={
          <>
            <p className="g-trail">{current ? <><a href="#">Components</a><i aria-hidden="true">/</i><span>{groupOf(current)}</span><i aria-hidden="true">/</i><b>{current.name}</b></> : <b>Overview</b>}</p>
            <button type="button" className="g-find" onClick={() => setOpen(true)}>{icon(Search01Icon)}<span>Go to</span><Kbd keys={["mod", "K"]} /></button>
            <IconButton label={theme === "dark" ? "Light theme" : "Dark theme"} icon={icon(theme === "dark" ? Sun03Icon : Moon02Icon, 16)} onClick={turn} />
          </>
        }
      >
        {current ? <Page key={current.id} entry={current} order={inOrder} /> : <Home entries={inOrder} />}
      </AppShell>
      <CommandMenu commands={commands} open={open} onOpenChange={setOpen} placeholder="Go to a component" onRun={(c) => go(c.id)} />
    </div>
  );
}

/** One demo alone on the page; data-ready appears once it has been drawn */
function Shot({ id, dark, still }: { id: string; dark: boolean; still: boolean }) {
  const e = pages.get(id);
  const [ready, setReady] = useState(!e?.load);
  const onReady = useCallback(() => setReady(true), []);
  useEffect(() => {
    document.documentElement.className = dark ? "dark" : "light";
  }, [dark]);
  // For scripts that want the HTML of a component without the page around it
  useEffect(() => void Object.assign(window, { gallery: { toHtml, firstExample } }), []);
  return <div className="g-shot" data-ready={ready || undefined}>{e?.load ? <Stage entry={e} still={still} onReady={onReady} /> : <p data-error>No demo for {id}</p>}</div>;
}
