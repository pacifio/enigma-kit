"use client";

import { CodeIcon, Globe02Icon, Notification01Icon, PlusSignIcon, Search01Icon, TestTube01Icon, UnfoldMoreIcon, ViewIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { Announce, cx, foldText, listed, STATUS, StatusTag, Style, useControllable, type RunStatus } from "@/kernel";
import { Avatar } from "@/components/ui/avatar-clean";
import { IconButton } from "@/components/ui/icon-button-clean";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { SidebarFrame, SidebarItem, SidebarItems, SidebarSection, SidebarSwap, SidebarUsage, type SidebarEntry, type SidebarFrameProps, type SidebarUsageProps } from "./sidebar-frame";

/*
 * Platform Sidebar – the side menu of a platform that runs models: places, environments with their last deploy, compute.
 * Built for this kit from specs/blocks/platform-sidebar.md, on the shared Sidebar Frame.
 *
 * What was hard is production. It is told apart three times without a color: it stands first, its tile is filled where
 * the others are outlines, and the word is in the row even when the environment has another name. The two modes on top
 * are two menus: each has its own current place, which this block keeps, and its own scroll position, which the frame keeps.
 */

export type PlatformEnvironment = {
  id: string;
  name: string;
  /** production gets the filled tile and stands first */
  kind: "production" | "staging" | "preview" | "development";
  /** How the last deploy stands. done is live */
  deploy: RunStatus;
  /** "v2.4.1" */
  version?: string;
  href?: string;
};

export type PlatformMode = {
  id: string;
  /** One word: "Platform", "Assistant" */
  label: string;
  /** 16px */
  icon: ReactNode;
  places: SidebarEntry[];
  environments?: PlatformEnvironment[];
  /** More titled lists, such as recent chats */
  groups?: { id: string; title: string; items: SidebarEntry[]; empty?: string }[];
};

export type PlatformSidebarProps = Pick<SidebarFrameProps, "collapsed" | "defaultCollapsed" | "onCollapsedChange" | "width" | "defaultWidth" | "onWidthChange" | "error" | "onRetry" | "className"> & {
  workspace: { name: string; detail?: string; logo?: ReactNode; onSwitch?: () => void };
  /** Two views, each with a menu of its own. With one there is no switch */
  modes: PlatformMode[];
  mode?: string;
  defaultMode?: string;
  /** Comes with the place the person left there, so you can go back to it */
  onModeChange?: (mode: string, place: string | undefined) => void;
  /** The place per mode: { platform: "production", assistant: "chat-3" } */
  current?: Record<string, string>;
  defaultCurrent?: Record<string, string>;
  onSelect?: (place: string, mode: string) => void;
  onSearch?: () => void;
  /** Only shown. Listening to it is up to the app */
  searchKeys?: string | string[];
  notifications?: { unread: number; onOpen: () => void };
  onAddEnvironment?: () => void;
  usage?: SidebarUsageProps;
  user?: { name: string; detail?: string; avatar?: string; onOpen?: () => void };
  loading?: boolean;
};

const icon = (i: typeof Search01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.5} />;
const KIND = { production: "Production", staging: "Staging", preview: "Preview", development: "Development" };
// Not letters: production and preview begin with the same one
const FACE = { production: Globe02Icon, staging: TestTube01Icon, preview: ViewIcon, development: CodeIcon };
const DEPLOY: Partial<Record<RunStatus, string>> = { running: "Deploying", done: "Live" };
const word = (s: RunStatus) => DEPLOY[s] ?? STATUS[s].label;

/** Production first, whatever order they came in. The others stay as given */
export const inOrder = (all: PlatformEnvironment[]) => [...all.filter((e) => e.kind === "production"), ...all.filter((e) => e.kind !== "production")];

/** An environment as a row. Its kind is left out where the name says it already */
export function environmentEntry(e: PlatformEnvironment): SidebarEntry {
  const says = foldText(e.name).includes(e.kind);
  return {
    id: e.id, label: e.name, href: e.href,
    icon: <span className="ds-psb__tile" data-kind={e.kind}><HugeiconsIcon icon={FACE[e.kind]} size={14} strokeWidth={1.5} /></span>,
    note: [!says && KIND[e.kind], e.version].filter(Boolean).join(" · ") || word(e.deploy),
    aside: e.deploy === "done" ? "Live" : <StatusTag status={e.deploy} label={word(e.deploy)} />,
    tip: [e.name, !says && KIND[e.kind], word(e.deploy)].filter(Boolean).join(", "),
    dot: e.deploy === "failed" ? "failed" : e.deploy === "waiting" ? "needs" : e.deploy === "running" ? "live" : undefined,
    pressing: e.deploy === "failed" || e.deploy === "waiting" || e.kind === "production",
  };
}

const NONE = {};

export function PlatformSidebar({
  workspace, modes, mode: modeProp, defaultMode, onModeChange, current: currentProp, defaultCurrent = NONE, onSelect, onSearch, searchKeys, notifications, onAddEnvironment, usage, user, loading, className, ...frame
}: PlatformSidebarProps) {
  const [current, setCurrent] = useControllable<Record<string, string>>(currentProp, defaultCurrent);
  const [mode, setMode] = useControllable(modeProp, defaultMode ?? modes[0]?.id ?? "", (m) => onModeChange?.(m, current[m]));
  const at = modes.find((m) => m.id === mode) ?? modes[0];
  const failed = modes.flatMap((m) => m.environments ?? []).filter((e) => e.deploy === "failed");
  const go = (place: string) => {
    setCurrent({ ...current, [at.id]: place });
    onSelect?.(place, at.id);
  };
  return (
    <SidebarFrame
      {...frame} className={cx("ds-psb", className)} label={workspace.name} view={at?.id} current={(at && current[at.id]) ?? null} onSelect={go}
      header={
        <>
          <SidebarItem label={workspace.name} note={workspace.detail} icon={workspace.logo ?? <Avatar shape="square" size={24} name={workspace.name} aria-label="" />} onOpen={workspace.onSwitch} aside={workspace.onSwitch && icon(UnfoldMoreIcon)} />
          {modes.length > 1 && (
            <SidebarSwap
              wide={<SegmentedControl className="ds-psb__modes" aria-label="View" variant="tray" fullWidth value={at.id} onChange={setMode} options={modes.map((m) => ({ value: m.id, label: m.label, icon: m.icon }))} />}
              rail={<div className="ds-psb__pair" role="group" aria-label="View">{modes.map((m) => <IconButton key={m.id} icon={m.icon} label={m.label} pressed={m.id === at.id} onClick={() => setMode(m.id)} />)}</div>}
            />
          )}
          {onSearch && <SidebarItem quiet label="Search" icon={icon(Search01Icon)} shortcut={searchKeys} onOpen={onSearch} />}
          {notifications && <SidebarItem quiet label="Notifications" icon={icon(Notification01Icon)} count={notifications.unread} counts="unread" tone="unread" onOpen={notifications.onOpen} />}
        </>
      }
      footer={
        <>
          {usage && <SidebarUsage {...usage} />}
          {user && <SidebarItem label={user.name} note={user.detail} icon={<Avatar size={24} name={user.name} src={user.avatar} aria-label="" />} onOpen={user.onOpen} />}
        </>
      }
    >
      <Style name="platform-sidebar">{css}</Style>
      {/* Every mode stays in the page, so what was folded or opened in it is still so when the person comes back */}
      {modes.map((m) => (
        <div key={m.id} hidden={m !== at}>
          <SidebarItems label={`${m.label}, places`} items={m.places} loading={loading} empty={m.environments || m.groups?.length ? undefined : "Nothing here yet."} />
          {m.environments && (
            <SidebarSection title="Environments" hidden={failed.length ? `${failed.length} failed` : undefined} action={onAddEnvironment && { label: "Add an environment", icon: icon(PlusSignIcon), onClick: onAddEnvironment }}>
              <SidebarItems label="Environments" tall loading={loading} max={6} items={inOrder(m.environments).map(environmentEntry)} empty="No environments yet. They show up here with their first deploy." />
            </SidebarSection>
          )}
          {m.groups?.map((g) => <SidebarSection key={g.id} title={g.title}><SidebarItems label={g.title} items={g.items} max={20} loading={loading} empty={g.empty} /></SidebarSection>)}
        </div>
      ))}
      <Announce>{failed.length ? `The last deploy to ${listed(failed.map((e) => e.name))} failed` : ""}</Announce>
    </SidebarFrame>
  );
}

const css = `
/* Filled is production, an outline is everything else */
.ds-psb__tile { display: grid; place-items: center; box-sizing: border-box; width: 24px; height: 24px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); border: 1px dashed var(--ds-border-strong); }
.ds-psb__tile[data-kind="staging"] { border-style: solid; }
.ds-psb__tile[data-kind="production"] { color: var(--ds-on-primary); background: var(--ds-primary); border: 0; }
.ds-psb__modes { padding-block: 4px; }
.ds-psb__pair { display: grid; justify-items: center; gap: 2px; padding-block: 4px; }
`;
