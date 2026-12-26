"use client";

import { AiBrain01Icon, Clock01Icon, Layers01Icon, Notebook01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useId, type ReactNode } from "react";
import { AgentMark, cx, Fold, formatAgo, plural, StatusTag, Style, useControllable, useNow, type RunStatus } from "@/kernel";
import { Avatar } from "@/components/ui/avatar-clean";
import { ModelPicker, type ModelPickerProps } from "@/components/ui/model-picker";
import { Tooltip } from "@/components/ui/tooltip-clean";
import { TreeView, type TreeNode } from "@/components/ui/tree-view-clean";
import { SidebarAction, SidebarFrame, SidebarItem, SidebarItems, SidebarSection, SidebarSwap, useSidebar, type SidebarEntry, type SidebarFrameProps } from "./sidebar-frame";

/*
 * Research Sidebar – the side menu of a research app: the open notebook, recent work, and what answers with which sources.
 * Built for this kit from specs/blocks/research-sidebar.md, on the shared Sidebar Frame.
 *
 * The pages are Tree View and the model is Model Picker, both as they are. What was hard is the rail, where neither
 * fits. The notebook's own row stays and opens the menu again with its pages. Of the model picker only the icon is
 * left, but it is still the same button, so the choice opens from the rail too.
 */

export type ResearchWork = { id: string; title: string; /** Epoch ms of the last change */ at: number; status?: RunStatus; href?: string };

export type ResearchSidebarProps = Omit<SidebarFrameProps, "label" | "view" | "header" | "footer" | "children"> & {
  brand: { name: string; detail?: string; logo?: ReactNode; onSwitch?: () => void };
  /** The main button. An agent does the work, so it carries an agent's mark */
  create?: { label: string; onClick: () => unknown };
  onSearch?: () => void;
  /** Only shown. Listening to it is up to the app */
  searchKeys?: string | string[];
  places: SidebarEntry[];
  /** The one that is open. A branch is any page with children */
  notebook?: { id: string; title: string; pages: TreeNode[] };
  notebookOpen?: boolean;
  defaultNotebookOpen?: boolean;
  onNotebookOpenChange?: (open: boolean) => void;
  /** Ids of the pages whose children are shown */
  expanded?: string[];
  defaultExpanded?: string[];
  onExpandedChange?: (ids: string[]) => void;
  /** The newest first */
  recent?: ResearchWork[];
  model?: Pick<ModelPickerProps, "models" | "value" | "defaultValue" | "onChange" | "settings" | "defaultSettings" | "onSettingsChange" | "checkedOn" | "loading">;
  /** What an answer may use. Three of the icons are shown */
  sources?: { count: number; items?: { id: string; name: string; icon: ReactNode }[]; onOpen?: () => void };
  user?: { name: string; detail?: string; avatar?: string; onOpen?: () => void };
  loading?: boolean;
  /** Epoch ms. The kernel's clock by default */
  now?: number;
};

const icon = (i: typeof Search01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.5} />;

/** The names from the notebook down to a page. Empty when it isn't in there */
export function pathTo(pages: TreeNode[], id: string | null): string[] {
  for (const p of pages) {
    if (p.id === id) return [p.label];
    const below = pathTo(p.children ?? [], id);
    if (below.length) return [p.label, ...below];
  }
  return [];
}

export function ResearchSidebar({
  brand, create, onSearch, searchKeys, places, notebook, notebookOpen, defaultNotebookOpen = true, onNotebookOpenChange, expanded, defaultExpanded, onExpandedChange, recent, model, sources, user, loading, now, className, ...frame
}: ResearchSidebarProps) {
  const [open, setOpen] = useControllable(notebookOpen, defaultNotebookOpen, onNotebookOpenChange);
  return (
    <SidebarFrame
      {...frame} className={cx("ds-rsb", className)} label={brand.name}
      header={
        <>
          <SidebarItem label={brand.name} note={brand.detail} icon={brand.logo ?? <Avatar shape="square" size={24} name={brand.name} aria-label="" />} onOpen={brand.onSwitch} />
          {create && <SidebarAction label={create.label} icon={<AgentMark id="research" color="currentColor" />} onClick={create.onClick} />}
          {onSearch && <SidebarItem quiet label="Search" icon={icon(Search01Icon)} shortcut={searchKeys} onOpen={onSearch} />}
        </>
      }
      footer={
        <>
          {sources && <Sources {...sources} />}
          {model && <Model {...model} />}
          {user && <SidebarItem label={user.name} note={user.detail} icon={<Avatar size={24} name={user.name} src={user.avatar} aria-label="" />} onOpen={user.onOpen} />}
        </>
      }
    >
      <Style name="research-sidebar">{css}</Style>
      <SidebarItems label="Places" items={places} loading={loading} />
      {notebook && <Notebook {...notebook} open={open} onOpen={setOpen} expanded={expanded} defaultExpanded={defaultExpanded} onExpandedChange={onExpandedChange} />}
      {recent && <Recent recent={recent} now={now} loading={loading} />}
    </SidebarFrame>
  );
}

function Notebook({ title, pages, open, onOpen, ...branches }: { title: string; pages: TreeNode[]; open: boolean; onOpen: (open: boolean) => void } & Pick<ResearchSidebarProps, "expanded" | "defaultExpanded" | "onExpandedChange">) {
  const uid = useId();
  const { rail, setRail, current, select } = useSidebar();
  const path = pathTo(pages, current);
  return (
    <div className="ds-rsb__book" role="group" aria-label="Open notebook">
      <SidebarItem
        label={title} icon={icon(Notebook01Icon)} expanded={open && !rail} controls={`${uid}-pages`} tip={[title, ...path].join(" / ")}
        // While its pages can't be seen, this row is where the person is
        current={path.length > 0 && (rail || !open) ? true : undefined}
        onOpen={() => { onOpen(rail || !open); if (rail) setRail(false); }}
      />
      <div id={`${uid}-pages`}>
        <SidebarSwap wide={
          <Fold open={open}>
            {pages.length ? <TreeView aria-label={`Pages of ${title}`} items={pages} selected={current} onSelect={select} {...branches} /> : <p className="ds-side__empty">No pages yet. What you and your agents write down shows up here.</p>}
          </Fold>
        } />
      </div>
    </div>
  );
}

function Recent({ recent, now: nowProp, loading }: { recent: ResearchWork[]; now?: number; loading?: boolean }) {
  const now = useNow(recent.length > 0, 30_000, nowProp);
  const { setRail } = useSidebar();
  const items = recent.map((r): SidebarEntry => {
    const said = r.status === "failed" || r.status === "waiting" || r.status === "paused";
    return { id: r.id, label: r.title, href: r.href, live: r.status === "running", aside: said ? <StatusTag status={r.status!} /> : r.status === "running" ? undefined : formatAgo(r.at, now), pressing: r.status === "failed" || r.status === "waiting" };
  });
  const waiting = recent.filter((r) => r.status === "waiting").length;
  return (
    <SidebarSection title="Recent" hidden={waiting ? `${waiting} ${waiting === 1 ? "needs" : "need"} you` : undefined}>
      {/* A hundred titles without icons are nothing for a rail: one clock stands for them */}
      <SidebarSwap
        wide={<SidebarItems label="Recent" items={items} max={20} loading={loading} empty="Nothing yet. Each research you start shows up here." />}
        rail={<SidebarItem label="Recent" icon={icon(Clock01Icon)} onOpen={() => setRail(false)} dot={waiting ? "needs" : recent.some((r) => r.status === "running") ? "live" : undefined} />}
      />
    </SidebarSection>
  );
}

function Sources({ count, items = [], onOpen }: NonNullable<ResearchSidebarProps["sources"]>) {
  const names = items.map((s) => s.name).join(", ");
  return (
    <SidebarItem
      label={count ? plural(count, "source") : "No sources yet"} icon={icon(Layers01Icon)} onOpen={onOpen}
      aside={items.length > 0 && <span className="ds-rsb__logos" role="img" aria-label={`From ${names}`} title={names}>{items.slice(0, 3).map((s) => <span key={s.id}>{s.icon}</span>)}</span>}
    />
  );
}

function Model(props: NonNullable<ResearchSidebarProps["model"]>) {
  const { rail } = useSidebar();
  const [value, setValue] = useControllable(props.value, props.defaultValue ?? "", props.onChange);
  const name = props.models.find((m) => m.id === value)?.name ?? "Choose a model";
  return (
    <Tooltip content={`Model: ${name}`} side="right" delay={200} offset={10} disabled={!rail}>
      <div className="ds-rsb__model">
        <span className="ds-side__lead" aria-hidden="true">{icon(AiBrain01Icon)}</span>
        <ModelPicker {...props} side="top" value={value} onChange={setValue} />
      </div>
    </Tooltip>
  );
}

const css = `
.ds-rsb__book { margin-top: 8px; }
/* Its chevrons stand on the line of the icons. Smaller steps than usual, so that deep down there is room for a name */
.ds-rsb .ui-tvc { --ui-tvc-pad: 10px; --ui-tvc-indent: 12px; }
.ds-rsb__logos { display: flex; gap: 6px; }
.ds-rsb__logos > span { display: grid; place-items: center; width: 16px; height: 16px; }
.ds-rsb__model { position: relative; display: flex; align-items: center; }
.ds-rsb__model > .ds-side__lead { position: absolute; z-index: 1; inset-inline-start: 10px; pointer-events: none; }
.ds-rsb__model > .ds-model { width: 100%; }
/* The picker's own button, as wide as a row. In the rail its words are cut off and it is a square with the icon */
.ds-rsb__model > .ds-model > button { flex: 1; height: 32px; min-width: 0; padding: 0; padding-inline: 36px 10px; font-weight: 400; color: var(--ds-ink); justify-content: space-between; overflow: clip; }
.ds-rsb__model > .ds-model > button > * { transition: opacity var(--ds-dur-2) ease; }
.ds-side[data-rail] .ds-rsb__model > .ds-model > button { padding-inline: 0; }
.ds-side[data-rail] .ds-rsb__model > .ds-model > button > * { opacity: 0; }
@media (pointer: coarse) { .ds-rsb__model > .ds-model > button { height: 40px; } }
@media (prefers-reduced-motion: reduce) { .ds-rsb__model > .ds-model > button > * { transition: none; } }
`;
