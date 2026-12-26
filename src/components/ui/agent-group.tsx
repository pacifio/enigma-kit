"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { agentColor, Announce, cx, Hidden, plural, STATUS, StatusGlyph, StatusTag, Style, useControllable, useGlide, useMorph, type Agent, type RunStatus } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Agent Group – a lead agent and the agents it handed work to: a pill of logos that opens into the group.
 * Built for this kit from specs/components/agent-group.md.
 *
 * It is one element in two sizes. The list with the logos is there in both, so opening only changes where they are:
 * they travel (useGlide) while the shape around them grows (useMorph). The button is one as well. It covers the pill
 * while that is shut and is the cross in the corner while it is open, so the focus never has to be carried over.
 */

export type GroupAgent = Agent & {
  /** The maker's logo, 16px. Without it the agent's own mark */
  logo?: ReactNode;
  /** What it was handed, in a few words: "Compare the prices" */
  task?: string;
  /** Default "queued" */
  status?: RunStatus;
};

export type AgentGroupProps = {
  /** What the group works on */
  title: string;
  lead: GroupAgent;
  /** Whom the lead handed work to, in that order */
  agents: GroupAgent[];
  /** The last one between them. An id that isn't in the group, such as a person's name, shows as it is */
  message?: { from: string; to: string; text: string };
  /** Logos in the pill, the lead's included. The rest is a number */
  max?: number;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  loading?: boolean;
  className?: string;
};

/** The one fact the pill has room for: what needs you, then what broke, then who is at work */
export function groupState(agents: Pick<GroupAgent, "status">[]): { status: RunStatus; label: string } | null {
  if (!agents.length) return null;
  const of = (s: RunStatus) => agents.filter((a) => (a.status ?? "queued") === s).length;
  const over = of("done") + of("skipped");
  if (of("waiting")) return { status: "waiting", label: `${of("waiting")} ${of("waiting") === 1 ? "needs" : "need"} you` };
  if (of("failed")) return { status: "failed", label: `${of("failed")} failed` };
  if (of("running")) return { status: "running", label: `${of("running")} running` };
  if (over === agents.length) return { status: "done", label: "All done" };
  for (const s of ["paused", "stopped"] as const) if (of(s)) return { status: s, label: `${of(s)} ${s}` };
  return { status: "queued", label: over ? `${over} of ${agents.length} done` : "Queued" };
}

export function AgentGroup({ title, lead, agents, message, max = 4, open: openProp, defaultOpen = false, onOpenChange, loading, className }: AgentGroupProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  // First where the logos belong, then the size: the other way around they would be measured on the way
  useGlide(root);
  useMorph(root);

  const all = [lead, ...agents];
  const shown = open ? agents : agents.slice(0, Math.max(1, max - 1));
  const state = groupState(agents);
  const name = (id: string) => all.find((a) => a.id === id)?.name ?? id;
  const waits = loading && !agents.length;
  const says = waits ? "loading" : (state?.label ?? "no subagents yet");
  const over = agents.filter((a) => a.status === "done" || a.status === "skipped").length;
  const logo = (a: GroupAgent, i: number) => (
    <span className="ds-group__logo" data-glide={a.id} aria-hidden="true">
      {a.logo ? <span className="ds-group__own">{a.logo}</span> : <Avatar kind="agent" shape="circle" size={24} seed={a.id} color={a.color ?? agentColor(i)} />}
    </span>
  );

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !open || e.defaultPrevented) return;
    e.preventDefault();
    setOpen(false);
    toggle.current?.focus();
  }

  return (
    <div ref={root} className={cx("ds-group", className)} data-open={open || undefined} role="group" aria-label={title} onKeyDown={onKeyDown}>
      <Style name="agent-group">{css}</Style>
      <div className="ds-group__body">
        <button
          ref={toggle} type="button" className="ds-group__toggle" aria-expanded={open} aria-controls={`${uid}-list`} title={open ? undefined : title}
          aria-label={open ? `Close ${title}` : `${title}: ${lead.name}${agents.length ? ` and ${plural(agents.length, "agent")}` : ""}, ${says}`} onClick={() => setOpen(!open)}
        >
          {open && <HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={1.8} aria-hidden="true" />}
        </button>
        <ul id={`${uid}-list`} aria-hidden={!open || undefined} aria-label="Agents" tabIndex={open && agents.length > ROWS ? 0 : undefined}>
          <li className="ds-group__lead">
            {logo(lead, 0)}
            {open && (
              <span className="ds-group__text">
                <strong title={title}>{title}</strong>
                <span>{waits ? `${lead.name} leads` : agents.length ? `${lead.name} leads, ${over} of ${agents.length} done` : `${lead.name} has no subagents yet`}</span>
              </span>
            )}
          </li>
          {shown.map((a, i) => {
            const status = a.status ?? "queued";
            return (
              <li key={a.id} data-status={status} style={open ? undefined : { zIndex: -1 - i }}>
                {logo(a, i + 1)}
                {open && (
                  <>
                    <span className="ds-group__text">
                      <span title={a.name}>{a.name}</span>
                      {a.task && <span title={a.task}>{a.task}</span>}
                    </span>
                    {status === "waiting" || status === "failed" ? <StatusTag status={status} /> : <StatusGlyph status={status} title={STATUS[status].label} />}
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {!open && (
          <span className="ds-group__sum" aria-hidden="true">
            {agents.length > shown.length && <span className="ds-group__more">+{agents.length - shown.length}</span>}
            {waits ? "Loading" : state ? <><StatusGlyph status={state.status} size={14} />{state.label}</> : lead.name}
          </span>
        )}
        {open && waits && (
          <Loading className="ds-group__wait" label="Loading the group">
            {[52, 68, 44].map((w) => <span key={w}><Skeleton width={24} height={24} radius="50%" /><span><Skeleton line width={`${w}%`} /></span></span>)}
          </Loading>
        )}
        {open && message && (
          <p className="ds-group__said" title={message.text}>
            <Hidden>Last message, </Hidden>
            <span key={message.text}><b>{name(message.from)} to {name(message.to)}</b> {message.text}</span>
          </p>
        )}
      </div>
      <Announce>{`${title}: ${says}`}</Announce>
    </div>
  );
}

const ROWS = 8;

const css = `
.ds-group { --group: var(--ds-surface); position: relative; z-index: 0; box-sizing: border-box; flex: none; width: fit-content; max-width: 100%; overflow: clip; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--group); border-radius: 16px; box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; transition: border-radius var(--ds-dur-4) var(--ds-ease); }
.ds-group[data-open] { width: 340px; border-radius: var(--ds-radius-lg); }
.ds-group:not([data-open]):hover { --group: var(--ds-subtle-solid); }
.ds-group__body { position: relative; display: flex; align-items: center; min-width: 0; }
.ds-group[data-open] .ds-group__body { display: block; }
.ds-group p { margin: 0; }
.ds-group ul { list-style: none; margin: 0; padding: 4px; min-width: 0; }
.ds-group:not([data-open]) ul { display: flex; flex: none; }
.ds-group:not([data-open]) li + li { position: relative; margin-inline-start: -4px; }
.ds-group[data-open] ul { position: relative; max-height: ${56 + ROWS * 48 + 20}px; box-sizing: border-box; padding: 0 0 6px; overflow-y: auto; overscroll-behavior: contain; }
.ds-group ul:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius-lg); }

/* One button: the whole pill while it is shut, the cross in the corner once it is open */
.ds-group__toggle { all: unset; position: absolute; z-index: 3; inset: 0; box-sizing: border-box; border-radius: 16px; cursor: pointer; }
.ds-group__toggle:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-group[data-open] .ds-group__toggle { inset: 12px 10px auto auto; display: grid; place-items: center; width: 28px; height: 28px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); }
.ds-group[data-open] .ds-group__toggle:dir(rtl) { inset: 12px auto auto 10px; }
.ds-group[data-open] .ds-group__toggle:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-group[data-open] .ds-group__toggle::after { content: ""; position: absolute; inset: -8px; }

.ds-group__logo { position: relative; flex: none; display: block; width: 24px; height: 24px; border-radius: 50%; background: var(--group); box-shadow: 0 0 0 2px var(--group); }
.ds-group__own { display: grid; place-items: center; width: 100%; height: 100%; border-radius: 50%; background: var(--ds-subtle-strong); }
.ds-group__sum { display: flex; align-items: center; gap: 6px; min-width: 0; padding-inline: 2px 12px; font-weight: 500; white-space: nowrap; font-variant-numeric: tabular-nums; animation: ds-group-in var(--ds-dur-3) ease; }
.ds-group__more { margin-inline-end: 2px; color: var(--ds-muted); font-weight: 400; }

.ds-group[data-open] li { position: relative; display: flex; align-items: center; gap: 10px; height: 48px; padding-inline: 16px; }
.ds-group[data-open] li.ds-group__lead { position: sticky; z-index: 2; top: 0; height: 56px; padding-inline-end: 48px; background: var(--group); animation: ds-group-clear var(--ds-dur-4) step-end; }
.ds-group[data-open] li.ds-group__lead:not(:last-child)::after { content: ""; position: absolute; inset-inline-start: 27.25px; top: 42px; bottom: 0; border-inline-start: 1.5px solid var(--ds-border-strong); animation: ds-group-in var(--ds-dur-4) ease; }
/* From whoever stands above: the lead handed them all their part */
.ds-group[data-open] li + li::before { content: ""; position: absolute; inset-inline-start: 27.25px; top: -12px; height: 24px; border-inline-start: 1.5px solid var(--ds-border-strong); animation: ds-group-in var(--ds-dur-4) ease; }
.ds-group__text { flex: 1; min-width: 0; display: grid; animation: ds-group-in var(--ds-dur-4) ease; }
.ds-group__text > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 400; }
.ds-group__text > strong { font-weight: 500; }
.ds-group__text > :nth-child(2) { font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-group [data-status="queued"] .ds-group__text > :first-child, .ds-group [data-status="skipped"] .ds-group__text > :first-child { color: var(--ds-muted); }
.ds-group__wait { display: grid; padding: 0 16px 8px; }
.ds-group__wait > span { display: flex; align-items: center; gap: 10px; height: 48px; }
.ds-group__wait > span > span:last-child { flex: 1; }
.ds-group__said { padding: 10px 16px 12px; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; animation: ds-group-in var(--ds-dur-4) ease; }
.ds-group__said > span:last-child { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; overflow-wrap: anywhere; animation: ds-group-in var(--ds-dur-4) ease; }
.ds-group__said b { display: block; font-weight: 400; color: var(--ds-muted); }
@keyframes ds-group-in { from { opacity: 0; } }
/* It covers the rows that scroll under it, but not the logos that fly past it on opening */
@keyframes ds-group-clear { from { background: transparent; } }
@media (pointer: coarse) { .ds-group__toggle::after { content: ""; position: absolute; inset: -6px 0; } }
@media (prefers-reduced-motion: reduce) {
  .ds-group { transition: none; }
  .ds-group__sum, .ds-group__text, .ds-group__said, .ds-group__said > span:last-child, .ds-group[data-open] li + li::before, .ds-group[data-open] li.ds-group__lead, .ds-group[data-open] li.ds-group__lead:not(:last-child)::after { animation: none; }
}
`;
