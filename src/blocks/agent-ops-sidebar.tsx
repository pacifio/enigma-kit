"use client";

import { ChartHistogramIcon, Search01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { AgentMark, agentColor, Announce, BarPlot, cx, formatDate, formatNumber, formatCount, formatPercent, Hidden, listed, plural, Style, useRowActions, type Agent } from "@/kernel";
import { Avatar } from "@/components/ui/avatar-clean";
import { Skeleton } from "@/components/ui/skeleton-clean";
import { Switch } from "@/components/ui/switch-clean";
import { SidebarFrame, SidebarItem, SidebarItems, SidebarSection, SidebarSwap, useSidebar, type SidebarEntry, type SidebarFrameProps } from "./sidebar-frame";

/*
 * Agent Ops Sidebar – the side menu of an app that runs agents: which are on, what they touch, and how the last day went.
 * Built for this kit from specs/blocks/agent-ops-sidebar.md, on the shared Sidebar Frame.
 *
 * What was hard is the switch. It must never say something other than the rest of the app, so this block keeps no
 * state of its own for it: a click calls onToggleAgent right away, and the switch shows what `agents` says. If the
 * app needs a moment, the row says "Pausing…". If it fails, the row says why, and the switch still tells the truth.
 */

export type OpsAgent = Pick<Agent, "id" | "name" | "color"> & {
  /** false: a person paused it */
  on: boolean;
  /** What is true of it now. Left out while it only waits for work */
  status?: "running" | "waiting" | "failed";
  runsToday?: number;
  /** What it works with. Three are shown, all are named */
  tools?: { id: string; name: string; icon: ReactNode }[];
  href?: string;
};
export type OpsHour = { /** Epoch ms of its start */ at: number; runs: number; /** Of these */ failed?: number };

export type AgentOpsSidebarProps = Omit<SidebarFrameProps, "label" | "view" | "header" | "footer" | "children"> & {
  workspace: { name: string; detail?: string; logo?: ReactNode; onSwitch?: () => void };
  onSearch?: () => void;
  /** Only shown. Listening to it is up to the app */
  searchKeys?: string | string[];
  places: SidebarEntry[];
  /** The few that matter. Nothing about them is stored here: change `on` in your data and every place shows it */
  agents: OpsAgent[];
  /** "Pinned agents" by default */
  agentsLabel?: string;
  /** Without it there are no switches. Return a promise if it takes a moment, and reject it if it fails */
  onToggleAgent?: (id: string, on: boolean) => unknown;
  /** The oldest first, the current hour last. 24 are shown */
  hours?: OpsHour[];
  user?: { name: string; detail?: string; avatar?: string; onOpen?: () => void };
  loading?: boolean;
};

const icon = (i: typeof Search01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.5} />;
const whole = (n: number | undefined) => (Number.isFinite(n) ? Math.max(0, Math.floor(n!)) : 0);
const hourOf = (at: number | Date) => formatDate(at, { hour: "numeric" });

/** The last 24 hours as whole numbers. More failed than ran can't be */
export function readHours(hours: OpsHour[]) {
  const all = hours.slice(-24).map((h) => ({ at: h.at, runs: whole(h.runs), failed: Math.min(whole(h.runs), whole(h.failed)) }));
  const runs = all.reduce((n, h) => n + h.runs, 0);
  const failed = all.reduce((n, h) => n + h.failed, 0);
  return { all, runs, failed };
}

export function AgentOpsSidebar({
  workspace, onSearch, searchKeys, places, agents, agentsLabel = "Pinned agents", onToggleAgent, hours, user, loading, className, ...frame
}: AgentOpsSidebarProps) {
  const actions = useRowActions();
  const waiting = agents.filter((a) => a.on && a.status === "waiting");
  const failed = agents.filter((a) => a.on && a.status === "failed");
  const paused = agents.filter((a) => !a.on);
  const hidden = [waiting.length && `${waiting.length} ${waiting.length === 1 ? "needs" : "need"} you`, failed.length && `${failed.length} failed`].filter(Boolean).join(", ") || (paused.length ? `${paused.length} paused` : undefined);

  const entry = (a: OpsAgent, i: number): SidebarEntry => {
    const state = a.on ? a.status : undefined;
    const busy = actions.busy[a.id];
    const error = actions.errors[a.id]?.text;
    const today = a.runsToday === undefined ? "" : `${formatNumber(whole(a.runsToday))} today`;
    const said = busy ? `${busy}…` : !a.on ? "Paused" : state === "waiting" ? "Needs you" : state === "failed" ? "Failed" : "";
    const toggle = () => actions.run(a.id, a.on ? "Pausing" : "Starting", () => onToggleAgent!(a.id, !a.on), { fallback: `Couldn't ${a.on ? "pause" : "start"} it` });
    return {
      id: a.id, label: a.name, href: a.href, quiet: !a.on, pressing: state === "waiting" || state === "failed" || !!error,
      icon: <AgentMark id={a.id} color={a.on ? (a.color ?? agentColor(i)) : "var(--ds-muted)"} working={state === "running"} />,
      note: error ? <span className="ds-osb__error" title={error}>{error}</span> : (
        <span className="ds-osb__second">
          <span>{said ? <span className="ds-osb__said" data-tone={busy ? undefined : state}>{said}</span> : today || "On"}{state === "running" && <Hidden>, running now</Hidden>}</span>
          {!!a.tools?.length && <Tools tools={a.tools} />}
        </span>
      ),
      tip: [a.name, error ?? (said || (state === "running" ? "running now" : "on")).toLowerCase(), today].filter(Boolean).join(", "),
      dot: error || state === "failed" ? "failed" : state === "waiting" ? "needs" : state === "running" ? "live" : undefined,
      end: onToggleAgent && ((keys) => <Switch size="sm" aria-label={a.name} checked={a.on} aria-busy={busy ? true : undefined} onChange={toggle} {...keys} />),
    };
  };

  return (
    <SidebarFrame
      {...frame} className={cx("ds-osb", className)} label={workspace.name}
      header={
        <>
          <SidebarItem label={workspace.name} note={workspace.detail} icon={workspace.logo ?? <Avatar shape="square" size={24} name={workspace.name} aria-label="" />} onOpen={workspace.onSwitch} aside={workspace.onSwitch && icon(UnfoldMoreIcon)} />
          {onSearch && <SidebarItem quiet label="Search" icon={icon(Search01Icon)} shortcut={searchKeys} onOpen={onSearch} />}
        </>
      }
      footer={user && <SidebarItem label={user.name} note={user.detail} icon={<Avatar size={24} name={user.name} src={user.avatar} aria-label="" />} onOpen={user.onOpen} />}
    >
      <Style name="agent-ops-sidebar">{css}</Style>
      <SidebarItems label="Places" items={places} loading={loading} />
      <SidebarSection title={agentsLabel} hidden={hidden}>
        <SidebarItems label={agentsLabel} tall loading={loading} max={6} items={agents.map(entry)} empty="No agents here yet. Pin the few you want to keep an eye on." />
      </SidebarSection>
      {(hours || loading) && <Hours hours={hours} />}
      <Announce>
        {[
          ...agents.flatMap((a) => (actions.errors[a.id] ? [`${a.name}: ${actions.errors[a.id].text}`] : [])),
          waiting.length && `${listed(waiting.map((a) => a.name))} ${waiting.length === 1 ? "needs" : "need"} you`, failed.length && `${listed(failed.map((a) => a.name))} failed`,
        ].filter(Boolean).join(". ")}
      </Announce>
    </SidebarFrame>
  );
}

function Tools({ tools }: { tools: NonNullable<OpsAgent["tools"]> }) {
  const names = `Works with ${tools.map((t) => t.name).join(", ")}`;
  // A "+1" takes the room of the icon it hides
  const shown = tools.length > 4 ? tools.slice(0, 3) : tools;
  return (
    <span className="ds-osb__tools" role="img" aria-label={names} title={names}>
      {shown.map((t) => <span key={t.id}>{t.icon}</span>)}
      {tools.length > shown.length && `+${tools.length - shown.length}`}
    </span>
  );
}

function Hours({ hours }: { hours?: OpsHour[] }) {
  const { setRail } = useSidebar();
  const { all, runs, failed } = readHours(hours ?? []);
  const words = !hours ? "Loading" : `${plural(runs, "run")}${failed ? `, ${formatNumber(failed)} failed` : ""}`;
  return (
    <SidebarSection title="Last 24 hours" hidden={hours && words}>
      <SidebarSwap
        wide={!hours ? <div className="ds-osb__hours"><Skeleton height={124} /></div> : !runs ? <p className="ds-side__empty">No runs in this time. Each hour gets a bar here.</p> : (
          <div className="ds-osb__hours">
            <p><span>{plural(runs, "run")}</span>{failed > 0 && <span className="ds-osb__said" data-tone="failed">{formatNumber(failed)} failed<Hidden>, {formatPercent(failed / runs)}</Hidden></span>}</p>
            <BarPlot
              label="Runs per hour" height={104} format={formatCount}
              bars={all.map((h) => ({
                id: String(h.at), label: hourOf(h.at),
                parts: [{ id: "worked", from: 0, to: h.runs - h.failed, color: "var(--ds-slate)" }, { id: "failed", from: h.runs - h.failed, to: h.runs, color: "var(--ds-red)" }].filter((p) => p.to > p.from),
                rows: [{ label: h.runs === 1 ? "run" : "runs", value: formatNumber(h.runs) }, ...(h.failed ? [{ label: "failed", value: formatNumber(h.failed), color: "var(--ds-red)" }] : [])],
              }))}
            />
          </div>
        )}
        rail={<SidebarItem label="Last 24 hours" icon={icon(ChartHistogramIcon)} tip={`Last 24 hours: ${words}`} onOpen={() => setRail(false)} />}
      />
    </SidebarSection>
  );
}

const css = `
.ds-osb__second { display: flex; align-items: center; gap: 8px; }
.ds-osb__second > span:first-child { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-osb__said[data-tone="waiting"] { color: var(--ds-warning); }
.ds-osb__said[data-tone="failed"] { color: var(--ds-danger); }
/* What went wrong is worth a taller row */
.ds-side__row[data-tall] > .ds-side__go:has(.ds-osb__error) { height: auto; min-height: 48px; padding-block: 6px; grid-template-rows: 20px auto; }
.ds-side:not([data-rail]) .ds-side__note:has(> .ds-osb__error) { white-space: normal; }
.ds-osb__error { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; overflow-wrap: anywhere; color: var(--ds-danger); }
.ds-osb__tools { flex: none; display: flex; align-items: center; gap: 4px; }
.ds-osb__tools > span { display: grid; place-items: center; width: 14px; height: 14px; }
.ds-osb__tools svg { width: 14px; height: 14px; }
.ds-side__row[data-quiet] .ds-osb__tools { opacity: 0.5; }
.ds-osb__hours { padding: 0 10px; }
.ds-osb__hours > p { display: flex; justify-content: space-between; gap: 8px; margin: 0 0 4px; font-variant-numeric: tabular-nums; }
.ds-osb__hours > p > span + span { font-size: 12px; }
`;
