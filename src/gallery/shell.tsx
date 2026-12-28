"use client";

import { BubbleChatIcon, ChartColumnIcon, ChartLineData01Icon, Clock01Icon, Compass01Icon, ComputerIcon, CreditCardIcon, CursorPointer01Icon, DashboardSquare01Icon, FlowIcon, GitBranchIcon, GridIcon, Home01Icon, KanbanIcon, KeyboardIcon, Layers01Icon, LayoutLeftIcon, ListViewIcon, Moon02Icon, Notification01Icon, PackageIcon, PaintBoardIcon, Search01Icon, Sun03Icon, Table01Icon, TextFontIcon, TextIcon, UserCheck01Icon, WorkflowSquare01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { AppShell } from "@/components/ui/app-shell";
import { CommandMenu, type Command } from "@/components/ui/command-menu";
import { IconButton } from "@/components/ui/icon-button-clean";
import { Kbd } from "@/components/ui/kbd-clean";
import { NavPanel, type NavPanelGroup } from "@/components/ui/nav-panel";
import { releases } from "./changelog";
import { entryOf, groupOf, inOrder, shelves } from "./entries";
import { GROUPS, hrefOf } from "./site";

/*
 * The frame around every page: the kit's own App Shell, Nav Panel and Command Menu. It stays while the pages change, so
 * the menu keeps its place. Each page has a real address and its text in the HTML, for search engines and agents too.
 */

const ICONS: Record<(typeof GROUPS)[number], typeof Home01Icon> = {
  "Asking a person": UserCheck01Icon, "Row lists": ListViewIcon, Trails: GitBranchIcon, Timelines: Clock01Icon, Graphs: WorkflowSquare01Icon, Flows: FlowIcon, "Agent charts": ChartLineData01Icon, "Cells and strips": GridIcon, "Agent tables": Table01Icon, Boards: KanbanIcon, "Card decks": Layers01Icon, Treemaps: DashboardSquare01Icon, "Text that streams": TextIcon, Scenes: ComputerIcon,
  "App shell": LayoutLeftIcon, Chat: BubbleChatIcon, "Data display": ChartColumnIcon, Inputs: KeyboardIcon, Navigation: Compass01Icon, Buttons: CursorPointer01Icon, Cards: CreditCardIcon, Text: TextFontIcon, Feedback: Notification01Icon, Sidebars: LayoutLeftIcon, Blocks: PackageIcon, Extra: PaintBoardIcon,
};
const icon = (glyph: typeof Home01Icon, size = 14) => <HugeiconsIcon icon={glyph} size={size} strokeWidth={1.5} />;

/** The gallery's own pages, in the order of the menu */
const OWN = [
  { id: "", label: "Overview" },
  { id: "install", label: "Install", keywords: "npm shadcn setup get started" },
  { id: "changelog", label: "Changelog", keywords: "versions releases new" },
];
const menu: NavPanelGroup[] = [
  { id: "start", items: OWN.map((p) => ({ ...p, href: hrefOf(p.id) })) },
  ...shelves.map(([name, list]) => ({ id: name.toLowerCase().replaceAll(" ", "-"), label: name, icon: icon(ICONS[name as keyof typeof ICONS] ?? PackageIcon), items: list.map((e) => ({ id: e.id, label: e.name, href: hrefOf(e.id), keywords: `${e.slug} ${e.about}` })) })),
];
const commands: Command[] = [
  ...OWN.map((p) => ({ ...p, group: "Go to" })),
  ...inOrder.map((e) => ({ id: e.id, label: e.name, group: groupOf(e), keywords: `${e.slug} ${e.about}` })),
];

/** Until 1.0.1 every page was behind a #. Links to those are out there: "/#component/agent-tree" */
export const fromHash = (hash: string) => (/^#(component|block|beautiful)\/[\w-]+$/.test(hash) ? hrefOf(hash.slice(1)) : hash.startsWith("#shot/") ? `/shot#${hash.slice(6)}` : null);

/** The link of this site that a click means to follow in this window, or null: another site, a file, a new tab */
export function linkOf(e: Pick<MouseEvent, "target" | "defaultPrevented" | "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">): string | null {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const a = (e.target as Element).closest?.("a");
  const href = a?.getAttribute("href");
  // The demos have links of their own that lead nowhere
  return a && href && !a.target && !a.closest("[data-stage]") && /^\/(?!\/)[^.]*$/.test(href) ? href : null;
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const id = path.slice(1);
  const current = entryOf(id);
  const own = OWN.find((p) => p.id === id);
  const [open, setOpen] = useState(false);
  // The script in the head of the page has set it before anything was drawn
  const [dark, setDark] = useState(false);
  useLayoutEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const turn = () => {
    const root = document.documentElement;
    const next = dark ? "light" : "dark";
    // All at once: parts that fade their colors on hover would trail behind the rest
    root.className = `${next} g-still`;
    void root.offsetWidth;
    root.className = next;
    localStorage.setItem("theme", next);
    setDark(!dark);
  };
  useEffect(() => {
    const to = fromHash(location.hash);
    if (to?.startsWith("/shot")) location.replace(to);
    else if (to) router.replace(to);
  }, [router]);

  const nav = useMemo(() => <NavPanel label="Components" groups={menu} current={id} hotkey={id ? "/" : null} header={<a className="g-brand" href="/"><img src="/enigma.svg" alt="" width={20} height={20} />Enigma Kit<span>v{releases[0].version}</span></a>} />, [id]);

  return (
    <div
      className="g"
      // Every link in here is a plain one, for whoever reads the HTML. With a script the frame stays and only the page changes
      onClick={(e) => { const to = linkOf(e); if (to) { e.preventDefault(); router.push(to); } }}
      onPointerOver={(e) => { const to = linkOf(e); if (to) router.prefetch(to); }}
    >
      <AppShell
        nav={nav} navLabel="components" pageKey={path}
        bar={
          <>
            <nav className="g-trail" aria-label="Where you are">{current ? <><a href="/">Components</a><i aria-hidden="true">/</i><span>{groupOf(current)}</span><i aria-hidden="true">/</i><b aria-current="page">{current.name}</b></> : <b>{own?.label ?? "Not found"}</b>}</nav>
            <button type="button" className="g-find" onClick={() => setOpen(true)}>{icon(Search01Icon)}<span>Go to</span><Kbd keys={["mod", "K"]} /></button>
            <IconButton label={dark ? "Light theme" : "Dark theme"} icon={icon(dark ? Sun03Icon : Moon02Icon, 16)} onClick={turn} />
          </>
        }
      >
        {children}
      </AppShell>
      <CommandMenu commands={commands} open={open} onOpenChange={setOpen} placeholder="Go to a component" onRun={(c) => router.push(hrefOf(c.id))} />
    </div>
  );
}
