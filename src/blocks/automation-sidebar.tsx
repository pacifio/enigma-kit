"use client";

import { PlusSignIcon, Search01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { AgentMark, Announce, cx, listed, plural, StatusTag, Style, type Agent, type RunStatus } from "@/kernel";
import { Avatar } from "@/components/ui/avatar-clean";
import { SidebarAction, SidebarFrame, SidebarItem, SidebarItems, SidebarSection, SidebarUsage, type SidebarEntry, type SidebarFrameProps, type SidebarUsageProps } from "./sidebar-frame";

/*
 * Automation Sidebar – the side menu of a workflow app: which workflows run well, and which failed lately.
 * Built for this kit from specs/blocks/automation-sidebar.md, on the shared Sidebar Frame.
 *
 * Each workflow carries its last twelve runs as bars. What was hard is the room: the bars stand on the second line,
 * next to the apps, so a long name and a long list of apps give way and the bars never do. A failed run is twice as
 * high as the others and says so in red, a skipped one is only a dot, and all of it is one sentence to a screen reader.
 */

export type AutomationWorkflow = {
  id: string;
  name: string;
  /** The trigger first. Its icon stands for the workflow */
  apps: { id: string; name: string; icon: ReactNode }[];
  /** An agent runs it: its mark stands for the workflow */
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** The oldest first. The last twelve are shown */
  runs: RunStatus[];
  /** Switched off by a person */
  paused?: boolean;
  href?: string;
};

export type AutomationSidebarProps = Omit<SidebarFrameProps, "label" | "view" | "header" | "footer" | "children"> & {
  workspace: { name: string; detail?: string; logo?: ReactNode; onSwitch?: () => void };
  create?: { label: string; onClick: () => unknown };
  onSearch?: () => void;
  /** Only shown. Listening to it is up to the app */
  searchKeys?: string | string[];
  /** Give the Runs place a `live` while something runs: that is its dot */
  places: SidebarEntry[];
  workflows: AutomationWorkflow[];
  /** "Workflows" by default. "Pinned", if these are not all of them */
  workflowsLabel?: string;
  usage?: SidebarUsageProps;
  user?: { name: string; detail?: string; avatar?: string; onOpen?: () => void };
  loading?: boolean;
};

const BARS = 12;
const icon = (i: typeof Search01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.5} />;

/** "11 of 12 runs worked, 1 running". Only runs that came to an end are counted as worked or not */
export function runsInWords(all: RunStatus[]): string {
  const runs = all.slice(-BARS);
  const n = (s: RunStatus) => runs.filter((r) => r === s).length;
  const over = n("done") + n("failed") + n("stopped");
  return [
    over ? `${n("done")} of ${plural(over, "run")} worked` : n("running") + n("waiting") + n("skipped") ? "" : "No runs yet",
    n("skipped") && `${n("skipped")} skipped`, n("running") && `${n("running")} running`, n("waiting") && `${n("waiting")} ${n("waiting") === 1 ? "needs" : "need"} you`,
  ].filter(Boolean).join(", ");
}

/** How a workflow stands: what needs a person, then how its last finished run went */
export function workflowState(w: Pick<AutomationWorkflow, "runs" | "paused">): "waiting" | "paused" | "failed" | "running" | null {
  if (w.runs.includes("waiting")) return "waiting";
  if (w.paused) return "paused";
  if (w.runs.findLast((r) => r === "done" || r === "failed") === "failed") return "failed";
  return w.runs.at(-1) === "running" ? "running" : null;
}

const Strip = ({ runs }: { runs: RunStatus[] }) => (
  <span className="ds-asb__strip" role="img" aria-label={runsInWords(runs)} title={runsInWords(runs)}>
    {Array.from({ length: BARS }, (_, i) => runs.slice(-BARS)[i - BARS + Math.min(BARS, runs.length)]).map((r, i) => <i key={i} data-run={r ?? "none"} />)}
  </span>
);

function workflowEntry(w: AutomationWorkflow): SidebarEntry {
  const state = workflowState(w);
  const apps = w.apps.map((a) => a.name).join(", ");
  return {
    id: w.id, label: w.name, href: w.href, quiet: w.paused,
    icon: w.agent ? <AgentMark id={w.agent.id} color={w.agent.color} working={w.runs.at(-1) === "running"} /> : (w.apps[0]?.icon ?? <b className="ds-asb__letter">{w.name.trim().charAt(0).toUpperCase()}</b>),
    note: <span className="ds-asb__second"><span title={apps}>{apps}</span><Strip runs={w.runs} /></span>,
    aside: state && state !== "running" ? <StatusTag status={state} /> : undefined,
    tip: `${w.name}${w.paused ? ", paused" : ""}. ${runsInWords(w.runs)}`,
    dot: state === "waiting" ? "needs" : state === "failed" ? "failed" : state === "running" ? "live" : undefined,
    pressing: state === "waiting" || state === "failed",
  };
}

export function AutomationSidebar({ workspace, create, onSearch, searchKeys, places, workflows, workflowsLabel = "Workflows", usage, user, loading, className, ...frame }: AutomationSidebarProps) {
  const failed = workflows.filter((w) => workflowState(w) === "failed");
  const waiting = workflows.filter((w) => workflowState(w) === "waiting");
  const trouble = [waiting.length && `${waiting.length} ${waiting.length === 1 ? "needs" : "need"} you`, failed.length && `${failed.length} failed`].filter(Boolean).join(", ");
  return (
    <SidebarFrame
      {...frame} className={cx("ds-asb", className)} label={workspace.name}
      header={
        <>
          <SidebarItem label={workspace.name} note={workspace.detail} icon={workspace.logo ?? <Avatar shape="square" size={24} name={workspace.name} aria-label="" />} onOpen={workspace.onSwitch} aside={workspace.onSwitch && icon(UnfoldMoreIcon)} />
          {create && <SidebarAction label={create.label} icon={icon(PlusSignIcon)} onClick={create.onClick} />}
          {onSearch && <SidebarItem quiet label="Search" icon={icon(Search01Icon)} shortcut={searchKeys} onOpen={onSearch} />}
        </>
      }
      footer={
        <>
          {usage && <SidebarUsage {...usage} />}
          {user && <SidebarItem label={user.name} note={user.detail} icon={<Avatar size={24} name={user.name} src={user.avatar} aria-label="" />} onOpen={user.onOpen} />}
        </>
      }
    >
      <Style name="automation-sidebar">{css}</Style>
      <SidebarItems label="Places" items={places} loading={loading} />
      <SidebarSection title={workflowsLabel} hidden={trouble || undefined}>
        <SidebarItems label={workflowsLabel} tall loading={loading} max={8} items={workflows.map(workflowEntry)} empty="No workflows yet. Each one shows up here with its last runs." />
      </SidebarSection>
      <Announce>{[failed.length && `${listed(failed.map((w) => w.name))} failed`, waiting.length && `${listed(waiting.map((w) => w.name))} ${waiting.length === 1 ? "needs" : "need"} you`].filter(Boolean).join(". ")}</Announce>
    </SidebarFrame>
  );
}

const css = `
.ds-asb__second { display: flex; align-items: center; gap: 8px; }
.ds-asb__second > span:first-child { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-asb__strip { flex: none; display: flex; align-items: flex-end; gap: 2px; height: 12px; align-self: flex-end; margin-bottom: 4px; }
.ds-asb__strip > i { width: 3px; height: 6px; border-radius: 1px; background: var(--ds-slate); }
.ds-asb__strip > i[data-run="failed"] { height: 12px; background: var(--ds-red); }
.ds-asb__strip > i[data-run="stopped"] { height: 12px; }
.ds-asb__strip > i[data-run="running"] { background: var(--ds-accent); }
.ds-asb__strip > i[data-run="waiting"] { background: var(--ds-orange); }
.ds-asb__strip > i:is([data-run="skipped"], [data-run="queued"]) { height: 3px; }
/* Too few runs for twelve bars: the rest is only a line */
.ds-asb__strip > i[data-run="none"] { height: 1px; background: var(--ds-border-strong); }
.ds-side__row[data-quiet] .ds-asb__strip { opacity: 0.5; }
.ds-asb__letter { font-weight: 500; font-size: 12px; line-height: 16px; }
`;
