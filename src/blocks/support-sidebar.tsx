"use client";

import { FilterIcon, Search01Icon, Timer02Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { MouseEvent, ReactNode } from "react";
import { allot, Announce, cx, formatNumber, formatPercent, Hidden, plural, StatusTag, Style } from "@/kernel";
import { Avatar } from "@/components/ui/avatar-clean";
import { TreeView, type TreeNode } from "@/components/ui/tree-view-clean";
import { SidebarFrame, SidebarItem, SidebarItems, SidebarSection, SidebarSwap, useGoTo, useSidebar, type SidebarEntry, type SidebarFrameProps } from "./sidebar-frame";

/*
 * Support Sidebar – the side menu of an inbox that people and an agent share: what waits, where, and who is there.
 * Built for this kit from specs/blocks/support-sidebar.md, on the shared Sidebar Frame.
 *
 * The bar at the foot says how replies keep to their target, and each of its three numbers goes to its queue: a
 * "3 late" nobody can open is only a reproach. What was hard are the counts. They change all day, so each has the room
 * of "99+" from the start, and the full number is in the name of its row, never only in the picture.
 */

export type SupportView = { id: string; label: string; icon?: ReactNode; /** Shown up to 99 */ count?: number; /** Any list, even an empty one, makes it a branch */ children?: SupportView[] };
export type SupportChannel = { id: string; name: string; icon: ReactNode; unread?: number; /** It stopped working, and what to do: "Sign in again" */ problem?: string; href?: string };
export type SupportMember = { id: string; name: string; avatar?: string; /** An agent has its mark instead of a face */ agent?: { color?: string; working?: boolean }; presence: "online" | "away" | "busy" | "offline"; href?: string };
export type SupportReplies = {
  /** "First reply" by default */
  label?: string;
  /** "within 1 h" */
  target?: string;
  onTime: number;
  atRisk: number;
  late: number;
  /** The queue each number opens. One that is left out is only a number */
  places?: Partial<Record<"onTime" | "atRisk" | "late", { id: string; href?: string }>>;
};

export type SupportSidebarProps = Omit<SidebarFrameProps, "label" | "view" | "header" | "footer" | "children"> & {
  workspace: { name: string; detail?: string; logo?: ReactNode; onSwitch?: () => void };
  onSearch?: () => void;
  /** Only shown. Listening to it is up to the app */
  searchKeys?: string | string[];
  /** Give each its `count`, and in `counts` what is counted: "unread" */
  queues: SidebarEntry[];
  views?: SupportView[];
  expanded?: string[];
  defaultExpanded?: string[];
  onExpandedChange?: (ids: string[]) => void;
  channels?: SupportChannel[];
  team?: SupportMember[];
  replies?: SupportReplies;
  user?: { name: string; detail?: string; avatar?: string; onOpen?: () => void };
  loading?: boolean;
};

const icon = (i: typeof Search01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.5} />;
const PRESENCE = { online: "Online", away: "Away", busy: "Busy", offline: "Offline" };

/** Whole numbers from zero up, and the share that is on time. null when nothing was replied to yet */
export function readReplies({ onTime, atRisk, late }: Pick<SupportReplies, "onTime" | "atRisk" | "late">) {
  const [a, b, c] = [onTime, atRisk, late].map((n) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0));
  const total = a + b + c;
  return { onTime: a, atRisk: b, late: c, total, share: total ? a / total : null };
}

const asNodes = (views: SupportView[]): TreeNode[] => views.map((v) => ({
  id: v.id, label: v.label, icon: v.icon, children: v.children && asNodes(v.children),
  meta: v.count === undefined ? undefined : v.count > 0 && <><span aria-hidden="true">{v.count > 99 ? "99+" : v.count}</span><Hidden>{plural(v.count, "conversation")}</Hidden></>,
}));
const holds = (views: SupportView[], id: string | null): boolean => views.some((v) => v.id === id || holds(v.children ?? [], id));

export function SupportSidebar({
  workspace, onSearch, searchKeys, queues, views, expanded, defaultExpanded, onExpandedChange, channels, team, replies, user, loading, className, ...frame
}: SupportSidebarProps) {
  const broken = channels?.filter((c) => c.problem).length ?? 0;
  const late = replies ? readReplies(replies).late : 0;
  return (
    <SidebarFrame
      {...frame} className={cx("ds-ssb", className)} label={workspace.name}
      header={
        <>
          <SidebarItem label={workspace.name} note={workspace.detail} icon={workspace.logo ?? <Avatar shape="square" size={24} name={workspace.name} aria-label="" />} onOpen={workspace.onSwitch} aside={workspace.onSwitch && icon(UnfoldMoreIcon)} />
          {onSearch && <SidebarItem quiet label="Search" icon={icon(Search01Icon)} shortcut={searchKeys} onOpen={onSearch} />}
        </>
      }
      footer={
        <>
          {replies && <Replies {...replies} />}
          {user && <SidebarItem label={user.name} note={user.detail} icon={<Avatar size={24} name={user.name} src={user.avatar} aria-label="" />} onOpen={user.onOpen} />}
        </>
      }
    >
      <Style name="support-sidebar">{css}</Style>
      <SidebarItems label="Queues" items={queues} loading={loading} empty="No queues yet. The first one comes with your first channel." />
      {views && <SidebarSection title="Views"><Views views={views} expanded={expanded} defaultExpanded={defaultExpanded} onExpandedChange={onExpandedChange} /></SidebarSection>}
      {channels && (
        <SidebarSection title="Channels" hidden={broken ? `${broken} ${broken === 1 ? "needs" : "need"} you` : undefined}>
          <SidebarItems
            label="Channels" max={8} loading={loading} empty="No channels yet. Connect mail or chat, and its messages arrive here."
            items={channels.map((c) => ({ id: c.id, label: c.name, href: c.href, icon: c.icon, count: c.problem && !c.unread ? undefined : (c.unread ?? 0), counts: "unread", note: c.problem, aside: c.problem && <StatusTag status="waiting" />, dot: c.problem ? "needs" : undefined, pressing: !!c.problem, tip: c.problem && `${c.name}. ${c.problem}` }))}
          />
        </SidebarSection>
      )}
      {team && (
        <SidebarSection title="Team">
          <SidebarItems
            label="Team" max={8} loading={loading} empty="Nobody else is here yet."
            items={team.map((m) => ({
              id: m.id, label: m.name, href: m.href, aside: PRESENCE[m.presence], tip: `${m.name}, ${PRESENCE[m.presence].toLowerCase()}`, quiet: m.presence === "offline",
              icon: <Avatar size={20} name={m.name} src={m.avatar} status={m.presence === "offline" ? undefined : m.presence} aria-label="" {...(m.agent && { kind: "agent" as const, seed: m.id, color: m.agent.color, working: m.agent.working })} />,
            }))}
          />
        </SidebarSection>
      )}
      <Announce>{replies ? (late ? `${plural(late, "reply is", "replies are")} late` : "No reply is late") : ""}</Announce>
    </SidebarFrame>
  );
}

function Views({ views, ...branches }: { views: SupportView[] } & Pick<SupportSidebarProps, "expanded" | "defaultExpanded" | "onExpandedChange">) {
  const { current, select, setRail } = useSidebar();
  if (!views.length) return <SidebarItems items={[]} empty="No views yet. Save a filter, and it stays here." />;
  return (
    <SidebarSwap
      wide={<TreeView aria-label="Views" items={asNodes(views)} selected={current} onSelect={select} {...branches} />}
      rail={<SidebarItem label="Views" icon={icon(FilterIcon)} current={holds(views, current) || undefined} onOpen={() => setRail(false)} />}
    />
  );
}

const PARTS = [["onTime", "On time"], ["atRisk", "At risk"], ["late", "Late"]] as const;

function Replies({ label = "First reply", target, places, ...counts }: SupportReplies) {
  const { current } = useSidebar();
  const go = useGoTo();
  const sum = readReplies(counts);
  // Even one late reply among thousands is a part that can be seen
  const widths = allot(PARTS.map(([k]) => sum[k]), 100);
  const said = sum.share === null ? "no replies yet" : `${formatPercent(sum.share)} on time, ${formatNumber(sum.atRisk)} at risk, ${formatNumber(sum.late)} late`;
  const wide = (
    <div className="ds-ssb__replies" role="group" aria-label={`${label}${target ? ` ${target}` : ""}`}>
      <p><span title={label}>{label}</span>{target && <span>{target}</span>}</p>
      <div className="ds-ssb__bar" role="img" aria-label={said}>{sum.total ? PARTS.map(([k], i) => widths[i] > 0 && <i key={k} data-part={k} style={{ flexGrow: widths[i] }} />) : <i />}</div>
      <div className="ds-ssb__parts">
        {PARTS.map(([k, name]) => {
          const place = places?.[k];
          const n = sum[k];
          const inside = <><span><i data-part={k} aria-hidden="true" />{name}</span> <b>{formatNumber(n)}</b></>;
          const props = { "aria-current": place && place.id === current ? ("page" as const) : undefined, onClick: (e: MouseEvent) => go(e, place!) };
          return !place ? <span key={k}>{inside}</span> : place.href ? <a key={k} href={place.href} {...props}>{inside}</a> : <button key={k} type="button" {...props}>{inside}</button>;
        })}
      </div>
    </div>
  );
  // In the rail one icon is left. It goes where somebody is needed first
  const first = sum.late ? places?.late : places?.atRisk;
  return <SidebarSwap wide={wide} rail={<SidebarItem id={first?.id} href={first?.href} label={label} icon={icon(Timer02Icon)} tip={`${label}: ${said}`} dot={sum.late ? "failed" : sum.atRisk ? "needs" : undefined} />} />;
}

const css = `
.ds-ssb .ui-tvc { --ui-tvc-pad: 10px; --ui-tvc-indent: 12px; }
.ds-ssb .ui-tvc__meta { position: relative; min-width: 32px; text-align: end; }
.ds-ssb__replies { padding: 8px 4px; }
.ds-ssb__replies > p { display: flex; justify-content: space-between; gap: 8px; margin: 0; padding: 0 6px; }
.ds-ssb__replies > p > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-ssb__replies > p > span + span { flex: none; font-size: 12px; color: var(--ds-muted); }
.ds-ssb__bar { display: flex; gap: 2px; height: 6px; margin: 6px 6px 4px; }
.ds-ssb__bar > i { flex: 1 1 0; min-width: 3px; border-radius: 2px; background: var(--ds-subtle-strong); transition: flex-grow var(--ds-dur-4) var(--ds-ease); }
.ds-ssb [data-part="onTime"] { background: var(--ds-slate); }
.ds-ssb [data-part="atRisk"] { background: var(--ds-orange); }
.ds-ssb [data-part="late"] { background: var(--ds-red); }
.ds-ssb__parts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.ds-ssb__parts > * { all: unset; box-sizing: border-box; min-width: 0; display: grid; padding: 4px 6px; border-radius: var(--ds-radius); }
.ds-ssb__parts > :is(a, button) { cursor: pointer; }
.ds-ssb__parts > :is(a, button):hover { background: var(--ds-subtle); }
.ds-ssb__parts > [aria-current] { background: var(--ds-subtle-strong); }
.ds-ssb__parts > :focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-ssb__parts > * > span { display: flex; align-items: center; gap: 5px; font-size: 12px; line-height: 16px; color: var(--ds-muted); white-space: nowrap; }
.ds-ssb__parts i { flex: none; width: 6px; height: 6px; border-radius: 1.5px; }
.ds-ssb__parts b { font-weight: 500; font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: reduce) { .ds-ssb__bar > i { transition: none; } }
`;
