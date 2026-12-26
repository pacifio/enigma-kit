"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Mail01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { agentColor, AgentMark, Announce, cx, DIAGRAM_FROM, DiagramHead, formatPercent, Hidden, NODE_INDENT, NodeCard, NodeDetails, NodeMeta, StatusTag, Style, useAction, useControllable, useNodeBoxes, useSize, Wires, WireLabel, boxStep, NodeMore, type Agent, type Fact, type RunStatus, type WireLink } from "@/kernel";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Router – requests come in on the left, the router reads them, the agent that fits takes them on the right.
 * Built for this kit from specs/components/agent-router.md.
 *
 * What the router isn't sure about must never look like the rest. So a person has no place in the column of agents: the
 * way there leaves the router at the bottom, is orange, and says how unsure it was. The diagram follows one request at
 * a time, the newest or the one you point at, because a percentage on every wire would say nothing. Why it chose is in
 * the request's card, next to what all the others scored; sending it elsewhere is noted as a correction.
 */

export type RouterAgent = Omit<Agent, "parentId"> & {
  status?: RunStatus;
  /** What it does right now */
  activity?: string;
  /** Requests that wait for it */
  queue?: number;
};

export type RouterRequest = {
  id: string;
  /** The subject: "Refund for order 1093" */
  title: string;
  /** Who sent it, and how: "Mira, by mail" */
  source?: string;
  /** 16px, for the channel */
  icon?: ReactNode;
  /** new waits · routing is being read · routed went to `to` · escalated was too unsure and waits for the person · done is answered */
  status: "new" | "routing" | "routed" | "escalated" | "done";
  /** Who has it: the id of an agent, or of the person */
  to?: string;
  /** How sure the router was about `to`, 0 to 1 */
  confidence?: number;
  /** By agent id, 0 to 1 */
  scores?: Record<string, number>;
  /** Why, in a sentence */
  reason?: string;
  /** Who had it before a person corrected the router */
  correctedFrom?: string;
};

export type AgentRouterProps = {
  router: Pick<RouterAgent, "id" | "name" | "model" | "color" | "activity">;
  agents: RouterAgent[];
  /** Decides what the router isn't sure about */
  person?: Pick<RouterAgent, "id" | "name" | "activity">;
  /** Newest first */
  requests: RouterRequest[];
  /** Below this it goes to the person, 0 to 1 */
  threshold?: number;
  title?: string;
  /** Shows Send next to every other agent in a request's details. Return a promise and the button waits for it */
  onReroute?: (requestId: string, to: string, from?: string) => void | Promise<unknown>;
  /** The request whose details are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Requests shown at once. Whoever needs a person stays visible */
  limit?: number;
  loading?: boolean;
  className?: string;
};

const LOOKS = { new: "queued", routing: "running", routed: "done", escalated: "waiting", done: "done" } as const satisfies Record<RouterRequest["status"], RunStatus>;
/** Agents shown at once */
const COLUMN = 7;
const BONES = [128, 96, 112];

/** What the router was surest of first, then those it didn't score */
export const byScore = (agents: RouterAgent[], scores: Record<string, number> = {}) => [...agents].sort((a, b) => (scores[b.id] ?? -1) - (scores[a.id] ?? -1));

/** The first `limit`, and whoever `must` be seen in its place */
const pick = <T,>(list: T[], limit: number, must: (item: T) => boolean) => (list.length <= limit + 1 ? list : list.filter((x, i) => i < limit || must(x)));

export function AgentRouter({ router, agents, person, requests: given, threshold = 0.7, title = "Router", onReroute, open: openProp, defaultOpen = null, onOpenChange, limit = 5, loading, className }: AgentRouterProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [allAgents, setAllAgents] = useState(false);
  // What was sent elsewhere here, until the data says so too
  const [moved, setMoved] = useState<Record<string, { to: string; from?: string }>>({});
  const { busy, error, run, clearError } = useAction<string>(root);

  const bones = !!loading && !given.length;
  const requests = given.map((r): RouterRequest => (moved[r.id] && moved[r.id].to !== r.to ? { ...r, to: moved[r.id].to, correctedFrom: moved[r.id].from ?? r.correctedFrom, status: moved[r.id].to === person?.id ? "escalated" : "routed" } : r));
  const nameOf = (id?: string) => (id === undefined ? "nobody" : id === person?.id ? person.name : agents.find((a) => a.id === id)?.name ?? id);
  const unsure = (r: RouterRequest) => r.status === "escalated" || (!!person && r.to === person.id);

  /* ---- The one it is about: open, pointed at, being read, or the newest that was decided ---- */
  const about = requests.find((r) => r.id === openId) ?? requests.find((r) => `in ${r.id}` === over) ?? (over ? undefined : requests.find((r) => r.status === "routing") ?? requests.find((r) => r.to !== undefined && r.status !== "new"));
  const goes = (r: RouterRequest) => (r.status === "new" || r.status === "routing" ? undefined : r.to ?? (unsure(r) ? person?.id : undefined));
  const target = about && goes(about);
  const picked = !!over || !!openId;
  const mine = (r: RouterRequest) => r === about || (!!over && `out ${goes(r)}` === over);

  const shown = all ? requests : pick(requests, limit, (r) => r.status === "escalated" || r === about);
  const team = allAgents ? agents : pick(agents, COLUMN, (a) => a.id === target);

  /* ---- Wires ---- */
  const [boxes] = useNodeBoxes(canvas, `${wide}|${bones}|${shown.map((r) => r.id).join()}|${team.map((a) => a.id).join()}|${person?.id}`);
  const across: WireLink[] = bones ? [...BONES.map((_, i) => ({ id: `in ${i}`, from: `in ${i}`, to: "router" })), ...team.map((a) => ({ id: a.id, from: "router", to: `out ${a.id}` }))] : [
    ...shown.map((r): WireLink => ({ id: r.id, from: `in ${r.id}`, to: "router", status: LOOKS[r.status], active: mine(r) && !unsure(r) })),
    ...team.map((a): WireLink => ({ id: `to ${a.id}`, from: "router", to: `out ${a.id}`, active: requests.some((r) => mine(r) && goes(r) === a.id) })),
  ];
  const decide = requests.filter((r) => r.status === "escalated");
  const down: WireLink[] = person ? [{ id: "person", from: "router", to: `out ${person.id}`, status: decide.length ? "waiting" : "done" }] : [];
  // Into the router when it starts to read, on when it has decided, and again to whoever a person sends it to
  const lights = [...requests].reverse().flatMap((r) => {
    if (r.status === "routing") return [{ id: `${r.id} in`, through: [`in ${r.id}`, "router"], person: false }];
    const to = goes(r);
    return to ? [{ id: `${r.id} ${to}`, through: ["router", `out ${to}`], person: to === person?.id }] : [];
  });
  const box = target ? boxes.get(`out ${target}`) : undefined;
  const hub = boxes.get("router");
  const label = about && target && about.confidence !== undefined && !about.correctedFrom && box && hub ? (target === person?.id ? { x: hub.x + hub.width / 2, y: (hub.y + hub.height + box.y) / 2 } : { x: box.x - (box.x - hub.x - hub.width) / 4, y: box.y + box.height / 2 }) : null;

  /* ---- Keyboard: one stop for all cards that open or light up something ---- */
  const order = bones ? [] : [...shown.map((r) => `in ${r.id}`), "router", ...(person ? [`out ${person.id}`] : []), ...team.map((a) => `out ${a.id}`)];
  const stop = focused && order.includes(focused) ? focused : order[0];
  const card = (id: string) => canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) ?? null;
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    const to = wide ? boxStep(e.key, id, order, boxes) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    if (to) card(to)?.focus();
  }
  const keys = (id: string) => ({
    node: id, tabIndex: id === stop ? 0 : -1, onKeyDown: (e: KeyboardEvent) => onKeyDown(e, id), onFocus: () => { setFocused(id); setOver(id); }, onBlur: () => setOver(null),
    onPointerEnter: () => setOver(id), onPointerLeave: () => setOver(null),
  });

  const says = (r: RouterRequest) => {
    if (r.status === "new") return "Waits its turn";
    if (r.status === "routing") return "Being read";
    const sure = !wide && r.confidence !== undefined && !r.correctedFrom ? `, ${formatPercent(r.confidence)} sure` : "";
    return `${r.status === "done" ? "Answered by" : "To"} ${nameOf(r.to)}${r.correctedFrom ? ", corrected" : sure}`;
  };
  const last = requests.find((r) => goes(r));
  const lastSaid = !last ? "" : last.correctedFrom ? `“${last.title}” was corrected from ${nameOf(last.correctedFrom)} to ${nameOf(goes(last))}` : unsure(last) ? `Too unsure about “${last.title}”, ${nameOf(goes(last))} decides` : `“${last.title}” was ${last.status === "done" ? "answered by" : "sent to"} ${nameOf(last.to)}`;
  const count = (s: RouterRequest["status"]) => requests.filter((r) => r.status === s).length;
  const summary = !requests.length ? "" : [count("new") > 0 && `${count("new")} waiting`, count("routing") > 0 && `${count("routing")} being read`, count("routed") + count("done") > 0 && `${count("routed") + count("done")} routed`, decide.length > 0 && `${decide.length} ${decide.length === 1 ? "needs" : "need"} you`].filter(Boolean).join(", ");

  const details = (r: RouterRequest) => {
    const to = goes(r);
    const rows: Fact[] = [
      ...(r.reason ? [{ label: "Why", value: r.reason }] : []),
      ...(unsure(r) && !r.correctedFrom && r.confidence !== undefined ? [{ label: "Unsure", value: `${formatPercent(r.confidence)}, it needs ${formatPercent(threshold)}` }] : []),
      ...(r.correctedFrom ? [{ label: "Corrected", value: `It was with ${nameOf(r.correctedFrom)}` }] : []),
    ];
    const scored = byScore(agents, r.scores);
    const list = [...scored, ...(person && onReroute ? [person] : [])];
    const send = !!onReroute && r.status !== "new" && r.status !== "routing";
    return (
      <NodeDetails title={r.title} note={r.source} open={openId === r.id} onClose={() => { clearError(); setOpen(null); }} rows={rows}>
        {(r.scores || send) && (
          <ul className="ds-router__scores" aria-label="How sure it was about each agent" style={{ "--threshold": threshold } as CSSProperties}>
            {list.map((a) => {
              const score = r.scores?.[a.id];
              return (
                <li key={a.id} data-chosen={a.id === to || undefined}>
                  <span title={a.name}>{a.name}</span>
                  {score === undefined ? <i data-none /> : <i><b style={{ width: `${Math.min(1, Math.max(0, score)) * 100}%` }} /></i>}
                  <em>{score === undefined ? "" : formatPercent(score)}</em>
                  {send && (a.id === to ? <strong>Here</strong> : <Button size="sm" variant="secondary" loading={busy === `${r.id} ${a.id}`} aria-label={`Send to ${a.name}`} onClick={() => run(`${r.id} ${a.id}`, () => onReroute(r.id, a.id, to), { done: () => { setMoved((m) => ({ ...m, [r.id]: { to: a.id, from: to } })); setOpen(null); card(`in ${r.id}`)?.focus(); }, fallback: "It couldn't be moved. It is still where it was." })}>Send</Button>)}
                </li>
              );
            })}
          </ul>
        )}
        {error?.action.startsWith(`${r.id} `) && <span className="ds-node__error" role="alert">{error.text}</span>}
      </NodeDetails>
    );
  };

  return (
    <section className={cx("ds-router", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-router">{css}</Style>
      <DiagramHead title={title} summary={summary} />
      <div className="ds-router__canvas" ref={canvas} data-wide={wide || undefined}>
        {wide && <><Wires boxes={boxes} axis="right" links={across} lights={lights.map((l) => ({ id: l.id, through: l.person ? [] : l.through }))} /><Wires boxes={boxes} links={down} lights={lights.map((l) => ({ id: l.id, through: l.person ? l.through : [] }))} /></>}
        <div className="ds-router__column">
          <ul aria-label="Requests">
            {bones && BONES.map((w, i) => <li key={w}><NodeCard node={`in ${i}`} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={w} height={10} />} line={<Skeleton line="16px" width={w - 24} height={8} />} /></li>)}
            {shown.map((r) => (
              <li key={r.id}>
                <NodeCard
                  {...keys(`in ${r.id}`)} as="button" status={r.status === "new" ? "queued" : undefined} open={openId === r.id} className={cx(picked && mine(r) && !unsure(r) && "ds-router__lit", unsure(r) && r.status !== "done" && "ds-router__unsure")}
                  aria-haspopup="dialog" aria-expanded={openId === r.id} onClick={() => setOpen(openId === r.id ? null : r.id)}
                  lead={r.icon ?? <HugeiconsIcon icon={Mail01Icon} size={16} strokeWidth={1.8} />} name={r.title} line={unsure(r) && r.status !== "done" ? undefined : says(r)}
                >
                  {unsure(r) && r.status !== "done" && <NodeMeta><StatusTag status="waiting" />{r.confidence !== undefined && !r.correctedFrom && <span>{formatPercent(r.confidence)} sure</span>}</NodeMeta>}
                  {wide && !unsure(r) && r.confidence !== undefined && <Hidden>{`, ${formatPercent(r.confidence)} sure`}</Hidden>}
                </NodeCard>
                {details(r)}
              </li>
            ))}
          </ul>
          {!bones && !requests.length && <p className="ds-router__none">No requests yet. Each one shows up here and moves on to the agent that fits.</p>}
          {requests.length > shown.length && <NodeMore onClick={() => setAll(true)}>{`${requests.length - shown.length} more`}</NodeMore>}
        </div>
        <div className="ds-router__middle">
          <NodeCard
            {...(bones ? { node: "router" } : keys("router"))} role="group" lead={<AgentMark id={router.id} color={router.color} working={count("routing") > 0} />} name={router.name} aside={router.model}
            line={router.activity ?? (count("routing") ? `Reading “${requests.find((r) => r.status === "routing")!.title}”` : "Waits for requests")}
          >
            {person && <NodeMeta><span>{`Sends on from ${formatPercent(threshold)}`}</span></NodeMeta>}
          </NodeCard>
          {person && <NodeCard {...(bones ? { node: `out ${person.id}` } : keys(`out ${person.id}`))} role="group" lead={<AgentMark id={person.id} person />} name={person.name} line={decide.length ? `${decide.length} to decide` : person.activity ?? "Decides what is unsure"} />}
        </div>
        <div className="ds-router__column">
          <ul aria-label="Agents">
            {team.map((a) => (
              <li key={a.id}>
                <NodeCard
                  {...(bones ? { node: `out ${a.id}` } : keys(`out ${a.id}`))} role="group" className={picked && target === a.id ? "ds-router__lit" : undefined} status={a.status === "queued" ? undefined : a.status}
                  lead={<AgentMark id={a.id} color={a.color ?? agentColor(agents.indexOf(a) + 1)} working={a.status === "running"} />} name={a.name}
                  end={a.status && a.status !== "queued" && a.status !== "done" ? <StatusTag status={a.status} /> : undefined} line={a.activity ?? a.role ?? "Free"}
                >
                  {(a.model || !!a.queue) && <NodeMeta>{a.model && <span>{a.model}</span>}{!!a.queue && <span>{`${a.queue} waiting`}</span>}</NodeMeta>}
                </NodeCard>
              </li>
            ))}
          </ul>
          {!agents.length && !loading && <p className="ds-router__none">Nobody to send to yet. {person ? `Until then ${person.name} gets everything.` : ""}</p>}
          {agents.length > team.length && <NodeMore onClick={() => setAllAgents(true)}>{`${agents.length - team.length} more`}</NodeMore>}
        </div>
        {wide && label && <WireLabel at={label} tone={target === person?.id ? "waiting" : "active"} aria-hidden="true">{formatPercent(about!.confidence!)}</WireLabel>}
      </div>
      {/* The light is gone after a second, and there is none in the list or with reduced motion. This stays */}
      {lastSaid && <p className="ds-router__last" title={lastSaid}>{lastSaid}</p>}
      <Announce>{lastSaid}</Announce>
    </section>
  );
}

const css = `
.ds-router { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-router__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-width: 480px; }
/* The agents need the wider gap: the wire's last piece carries the number */
.ds-router__canvas[data-wide] { grid-template-columns: minmax(140px, 208px) minmax(120px, 164px) minmax(140px, 212px); justify-content: space-between; align-items: center; column-gap: 56px; max-width: none; }
.ds-router__column { min-width: 0; }
.ds-router__column > ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-router__column li { min-width: 0; }
.ds-router__middle { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; }
.ds-router__canvas[data-wide] > .ds-router__middle { gap: 64px; }
.ds-router__canvas:not([data-wide]) > .ds-router__middle ~ .ds-router__column { margin-inline-start: ${NODE_INDENT}px; }
.ds-router__canvas:not([data-wide]) > .ds-router__middle > .ds-node + .ds-node { width: calc(100% - ${NODE_INDENT}px); margin-inline-start: ${NODE_INDENT}px; }
.ds-router .ds-node { transition: box-shadow var(--ds-dur-1) ease; }
.ds-router .ds-node:focus-visible { outline-offset: 1px; }
.ds-router .ds-router__lit { box-shadow: 0 0 0 1px var(--ds-wire-active); }
.ds-router .ds-router__unsure { box-shadow: 0 0 0 1px var(--ds-orange); }
.ds-router__none { margin: 0; padding: 12px 0; color: var(--ds-muted); text-wrap: balance; }
.ds-router__last { margin: 12px 0 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-router__scores { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: 12px; line-height: 16px; }
.ds-router__scores li { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.ds-router__scores li > span { flex: 0 0 76px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); }
.ds-router__scores [data-chosen] > span { color: var(--ds-ink); font-weight: 500; }
/* The mark at the threshold: what stays left of it isn't sent on */
.ds-router__scores li > i { position: relative; flex: 1; height: 4px; border-radius: 2px; background: linear-gradient(var(--ds-muted), var(--ds-muted)) calc(var(--threshold) * 100%) 0 / 1px 100% no-repeat var(--ds-subtle-strong); }
.ds-router__scores li > i[data-none] { background: none; }
.ds-router__scores i > b { display: block; height: 100%; border-radius: 2px; background: var(--ds-slate); }
.ds-router__scores [data-chosen] i > b { background: var(--ds-accent); }
.ds-router__scores li > em { flex: none; width: 28px; text-align: end; font-style: normal; font-variant-numeric: tabular-nums; }
.ds-router__scores li > strong { flex: none; min-width: 44px; text-align: center; font-weight: 400; color: var(--ds-muted); }
@media (prefers-reduced-motion: reduce) { .ds-router .ds-node { transition: none; } }
`;
