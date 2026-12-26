"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { FolderOpenIcon, InboxIcon, UserGroupIcon, ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { agentColor, AgentMark, Announce, boxStep, cx, DIAGRAM_FROM, DiagramHead, formatCount, Hidden, NodeCard, NodeDetails, plural, STATUS, StatusGlyph, Style, useAction, useControllable, useNodeBoxes, useSize, Wires, listed, type Agent, type RunStatus, type WireLink } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Board – every agent, the projects they work on, and what comes out of it, in three rows.
 * Built for this kit from specs/components/agent-board.md.
 *
 * A wire says that somebody worked somewhere, once, however often it was; how often stands on the cards. Pointing at a
 * card or stepping onto it lights its wires and whatever is at their other ends. Everything is quiet, except for the
 * one kind of card that can't go on without a person.
 */

export type BoardAgent = Agent & { /** 16px. Without it, the agent's own mark */ logo?: ReactNode; status?: RunStatus };
export type BoardProject = {
  id: string;
  name: string;
  /** Where it lives: "Code host" */
  source?: string;
  /** 16px */
  icon?: ReactNode;
  /** A person has to sign something off. `agent` is who asks */
  needs?: { agent?: string; text: string };
};
export type BoardOutput = { id: string; name: string; icon?: ReactNode };
/** Hands work to agents. A row above them */
export type BoardLead = { id: string; name: string; logo?: ReactNode; agents: string[] };
/** Where outputs end up. A row below them */
export type BoardDestination = { id: string; name: string; icon?: ReactNode; from: string[] };
export type BoardUpdate = {
  id: string;
  agent: string;
  project: string;
  /** "Opened the retry for failed webhooks" */
  text: string;
  /** What came out of it */
  output?: string;
  /** "#604" */
  ref?: string;
};

export type AgentBoardProps = {
  agents: BoardAgent[];
  projects: BoardProject[];
  outputs?: BoardOutput[];
  leads?: BoardLead[];
  destinations?: BoardDestination[];
  /** Oldest first */
  updates: BoardUpdate[];
  /** Sign-off for a project that needs it. Return a promise to show that it is on its way, reject to say why not */
  onReview?: (project: string) => void | Promise<unknown>;
  title?: string;
  /** The card whose updates are open. Ids are unique across the whole board */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  loading?: boolean;
  className?: string;
};

type Kind = "lead" | "agent" | "project" | "output" | "destination";
type Card = { id: string; kind: Kind; name: string; lead: ReactNode; status?: RunStatus; needs?: BoardProject["needs"]; /** Quiet, below the name */ note?: string; updates: BoardUpdate[] };

/** Updates shown when a card is open. More than anybody reads */
const MOST = 50;
const BONES = ["a", "b", "c"];
const LABEL: Record<Kind, string> = { lead: "Hands out the work", agent: "Agents", project: "Projects", output: "What comes out", destination: "Where it goes" };
const icon = (i: typeof InboxIcon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const NONE: never[] = [];

/** One wire per pair, however many updates it had */
export function boardLinks({ leads = NONE, agents, projects, outputs = NONE, destinations = NONE, updates }: Pick<AgentBoardProps, "leads" | "agents" | "projects" | "outputs" | "destinations" | "updates">): { id: string; from: string; to: string }[] {
  const there = new Set([...leads.map((l) => `lead ${l.id}`), ...agents.map((a) => `agent ${a.id}`), ...projects.map((p) => `project ${p.id}`), ...outputs.map((o) => `output ${o.id}`), ...destinations.map((d) => `destination ${d.id}`)]);
  const links = new Map<string, { id: string; from: string; to: string }>();
  const join = (from: string, to: string) => { if (there.has(from) && there.has(to)) links.set(`${from} > ${to}`, { id: `${from} > ${to}`, from, to }); };
  for (const l of leads) for (const a of l.agents) join(`lead ${l.id}`, `agent ${a}`);
  // Whoever asks for a sign-off works there, also before the first update
  for (const p of projects) if (p.needs?.agent) join(`agent ${p.needs.agent}`, `project ${p.id}`);
  for (const u of updates) {
    join(`agent ${u.agent}`, `project ${u.project}`);
    if (u.output) join(`project ${u.project}`, `output ${u.output}`);
  }
  for (const d of destinations) for (const o of d.from) join(`output ${o}`, `destination ${d.id}`);
  return [...links.values()];
}

export function AgentBoard({ agents, projects, outputs = NONE, leads = NONE, destinations = NONE, updates, onReview, title = "Agent board", open: openProp, defaultOpen = null, onOpenChange, loading, className }: AgentBoardProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [over, setOver] = useState<string | null>(null);
  const [stopAt, setStop] = useState<string | null>(null);
  const { busy, error, run } = useAction(root, heading);
  const bones = !!loading && !agents.length && !projects.length;

  const rows = useMemo(() => {
    const by = { agent: new Map<string, BoardUpdate[]>(), project: new Map<string, BoardUpdate[]>(), output: new Map<string, BoardUpdate[]>() };
    const add = (m: Map<string, BoardUpdate[]>, id: string, u: BoardUpdate) => void (m.get(id)?.push(u) ?? m.set(id, [u]));
    for (const u of updates) { add(by.agent, u.agent, u); add(by.project, u.project, u); if (u.output) add(by.output, u.output, u); }
    const all: { kind: Kind; cards: Card[] }[] = [
      { kind: "lead", cards: leads.map((l) => ({ id: l.id, kind: "lead", name: l.name, lead: l.logo ?? icon(UserGroupIcon), updates: l.agents.flatMap((a) => by.agent.get(a) ?? []), note: plural(l.agents.length, "agent") })) },
      { kind: "agent", cards: agents.map((a, i) => ({ id: a.id, kind: "agent", name: a.name, status: a.status, lead: a.logo ?? <AgentMark id={a.id} color={a.color ?? agentColor(i)} working={a.status === "running"} />, updates: by.agent.get(a.id) ?? [] })) },
      { kind: "project", cards: projects.map((p) => ({ id: p.id, kind: "project", name: p.name, needs: p.needs, lead: p.icon ?? icon(FolderOpenIcon), note: p.source, updates: by.project.get(p.id) ?? [] })) },
      { kind: "output", cards: outputs.map((o) => ({ id: o.id, kind: "output", name: o.name, lead: o.icon ?? icon(InboxIcon), updates: by.output.get(o.id) ?? [] })) },
      { kind: "destination", cards: destinations.map((d) => ({ id: d.id, kind: "destination", name: d.name, lead: d.icon ?? icon(ArrowDown01Icon), updates: d.from.flatMap((o) => by.output.get(o) ?? []), note: `From ${plural(d.from.length, "output")}` })) },
    ];
    return all.filter((r) => r.cards.length > 0);
  }, [leads, agents, projects, outputs, destinations, updates]);
  const cards = rows.flatMap((r) => r.cards.map((c) => ({ ...c, node: `${r.kind} ${c.id}` })));

  /* ---- Wires ---- */
  const joined = useMemo(() => boardLinks({ leads, agents, projects, outputs, destinations, updates }), [leads, agents, projects, outputs, destinations, updates]);
  const [boxes, read] = useNodeBoxes(canvas, `${wide}|${bones}|${cards.map((c) => c.node).join("\n")}`, { scrolled: true });
  const at = [over, cards.find((c) => c.id === openId)?.node].find((n) => n && cards.some((c) => c.node === n)) ?? null;
  // Once per hover: its wires, and the cards at their other ends
  const near = new Set(at ? joined.filter((l) => l.from === at || l.to === at).flatMap((l) => [l.from, l.to]) : []);
  const asks = new Set(projects.filter((p) => p.needs?.agent).map((p) => `agent ${p.needs!.agent} > project ${p.id}`));
  // At rest, a wire to a card that is scrolled away steps back
  const away = (node: string) => { const b = boxes.get(node); return !!b && (b.x + b.width / 2 < 0 || b.x + b.width / 2 > width); };
  const links: WireLink[] = bones ? ["agent > project", "project > output"].flatMap((pair) => BONES.map((b) => { const [from, to] = pair.split(" > "); return { id: `${pair} ${b}`, from: `${from} ${b}`, to: `${to} ${b}` }; }))
    : joined.map((l) => {
      const active = l.from === at || l.to === at;
      return { ...l, status: asks.has(l.id) ? "waiting" : "done", active, muted: (at ? !active : away(l.from) || away(l.to)) || undefined };
    });
  const lights = updates.slice(-6).map((u) => {
    const lead = leads.find((l) => l.agents.includes(u.agent));
    const goal = u.output && destinations.find((d) => d.from.includes(u.output!));
    const way = [lead && `lead ${lead.id}`, `agent ${u.agent}`, `project ${u.project}`, u.output && `output ${u.output}`, goal && `destination ${goal.id}`];
    return { id: u.id, through: way.filter((n): n is string => !!n && cards.some((c) => c.node === n)) };
  });

  /* ---- Keyboard: all cards are one stop. Reaching one lights it, as pointing at it does ---- */
  const order = cards.map((c) => c.node);
  const stop = stopAt && order.includes(stopAt) ? stopAt : order[0];
  const card = (node: string) => canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(node)}"]`) ?? null;
  function onKeyDown(e: KeyboardEvent, node: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(node);
    const row = cards.filter((c) => c.kind === cards[i].kind).map((c) => c.node);
    const n = row.indexOf(node);
    const to = !wide ? { ArrowDown: order[i + 1], ArrowUp: order[i - 1], ArrowRight: order[i + 1], ArrowLeft: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key]
      // Along the row by order, also to what is scrolled away. To the next row by place
      : e.key === "ArrowRight" ? row[n + 1] : e.key === "ArrowLeft" ? row[n - 1] : boxStep(e.key, node, order, boxes);
    if (to) card(to)?.focus();
  }

  /* ---- Words ---- */
  const waiting = projects.filter((p) => p.needs);
  const working = agents.filter((a) => a.status === "running").length;
  const summary = [plural(agents.length, "agent"), working && `${formatCount(working)} working`, plural(projects.length, "project")].filter(Boolean).join(", ");
  const nameOf = (kind: Kind, id?: string) => cards.find((c) => c.kind === kind && c.id === id)?.name;
  const last = updates[updates.length - 1];
  /** The names at the other ends, for places without wires */
  const along = (c: Card) => {
    const [kind, word] = ({ lead: ["agent", "To"], agent: ["project", "On"], project: ["agent", "With"], output: ["project", "From"], destination: ["output", "From"] } as const)[c.kind];
    const me = `${c.kind} ${c.id}`;
    const names = joined.flatMap((l) => (l.from === me && l.to.startsWith(`${kind} `) ? [l.to] : l.to === me && l.from.startsWith(`${kind} `) ? [l.from] : [])).map((n) => cards.find((x) => x.node === n)!.name);
    return names.length ? `${word} ${listed(names)}` : "";
  };
  const toWaiting = () => {
    const nodes = waiting.map((p) => `project ${p.id}`);
    const next = nodes[(nodes.indexOf(document.activeElement?.getAttribute("data-node") ?? "") + 1) % nodes.length];
    card(next)?.focus();
  };

  const draw = (c: Card & { node: string }) => {
    const latest = c.updates[c.updates.length - 1];
    const others = along(c);
    const review = c.needs && onReview;
    return (
      <li key={c.id} data-review={review ? true : undefined}>
        <NodeCard
          node={c.node} as="button" open={openId === c.id} tabIndex={c.node === stop ? 0 : -1} aria-haspopup="dialog" aria-expanded={openId === c.id}
          near={near.has(c.node)} className={cx("ds-board__card", c.needs && "ds-board__needs")} lead={c.lead} name={c.name}
          end={c.status && c.status !== "queued" && c.status !== "done" ? <StatusGlyph status={c.status} title={STATUS[c.status].label} /> : undefined}
          line={c.needs ? undefined : c.kind === "agent" ? latest?.text ?? "Nothing yet" : !wide && (c.kind === "lead" || c.kind === "destination") ? undefined : c.note}
          onClick={() => setOpen(openId === c.id ? null : c.id)} onKeyDown={(e) => onKeyDown(e, c.node)}
          onPointerEnter={() => setOver(c.node)} onPointerLeave={() => setOver(null)} onFocus={() => { setOver(c.node); setStop(c.node); }} onBlur={() => setOver(null)}
        >
          {c.needs ? <span className="ds-board__ask" title={c.needs.text}>{c.needs.text}</span> : <span className="ds-node__meta"><span>{c.updates.length ? plural(c.updates.length, "update") : c.kind === "agent" ? "" : "No updates yet"}</span>{c.kind === "output" && latest?.ref && <span className="ds-board__ref" title={latest.ref}>{latest.ref}</span>}</span>}
          {others && (wide ? <Hidden>. {others}</Hidden> : <span className="ds-board__along" title={others}>{others}</span>)}
          {error?.action === c.node && <span className="ds-node__error" role="alert">{error.text}</span>}
          {c.needs && <span className="ds-board__tag"><Badge tone="warning" dot>Needs you</Badge></span>}
        </NodeCard>
        {/* Next to the card, not in it: a button can't hold another one */}
        {review && <Button size="sm" className="ds-board__review" aria-label={`Review ${c.name}`} loading={busy === c.node} onFocus={() => setOver(c.node)} onBlur={() => setOver(null)} onClick={() => run(c.node, () => onReview(c.id), { fallback: "The sign-off couldn't be opened." })}>Review</Button>}
      </li>
    );
  };
  const bone = (kind: Kind) => BONES.map((b) => <li key={b}><NodeCard node={`${kind} ${b}`} className="ds-board__card" lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={92} height={10} />} line={<Skeleton line="16px" width={124} height={8} />} /></li>);

  const shown = bones ? (["agent", "project", "output"] as const).map((kind) => ({ kind, cards: NONE as Card[] })) : rows;
  const open = cards.find((c) => c.id === openId);
  const from = (u: BoardUpdate) => [open?.kind !== "agent" && nameOf("agent", u.agent), open?.kind !== "project" && nameOf("project", u.project), u.ref].filter(Boolean).join(", ");

  return (
    <section className={cx("ds-board", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-board">{css}</Style>
      <DiagramHead title={title} summary={cards.length ? summary : ""} headingRef={heading}>
        {waiting.length > 0 && <button type="button" className="ds-board__find" onClick={toWaiting}><Badge tone="warning" dot>{`${plural(waiting.length, "sign-off")} for you`}</Badge></button>}
      </DiagramHead>
      {!shown.length ? <p className="ds-diagram__none">No agents yet. Each one shows up here with the projects it works on and what comes out of them.</p> : (
        <div className="ds-board__canvas" ref={canvas} data-wide={wide || undefined}>
          {wide && <Wires boxes={boxes} links={links} lights={lights} axis="down" shape="curve" clip />}
          {shown.map((r) => {
            const list = <ul aria-label={bones ? undefined : LABEL[r.kind]}>{bones ? bone(r.kind) : r.cards.map((c) => draw({ ...c, node: `${r.kind} ${c.id}` }))}</ul>;
            return wide ? <ScrollArea key={r.kind} orientation="horizontal" fade className="ds-board__row" aria-label={`${LABEL[r.kind]}, scrolls sideways`} onScroll={read}>{list}</ScrollArea>
              : <div key={r.kind} className="ds-board__row" data-kind={r.kind}><h4 aria-hidden="true">{LABEL[r.kind]}</h4>{list}</div>;
          })}
        </div>
      )}
      <NodeDetails title={open?.name ?? ""} note={open && [open.note, plural(open.updates.length, "update"), open.updates.length > MOST && `the newest ${MOST}`].filter(Boolean).join(", ")} open={!!open} onClose={() => setOpen(null)}
        anchor={{ get current() { return open ? card(open.node) : null; } }}>
        {open?.needs && <p className="ds-board__full">{open.needs.text}</p>}
        {open?.updates.length ? <ul className="ds-board__updates" tabIndex={0} aria-label="Updates, newest first">{open.updates.slice(-MOST).reverse().map((u) => <li key={u.id}><p>{u.text}</p><span>{from(u)}</span></li>)}</ul> : !open?.needs && <p className="ds-board__quiet">No updates yet.</p>}
      </NodeDetails>
      <Announce>{last ? [`${nameOf("agent", last.agent) ?? "An agent"}: ${last.text}`, waiting.length > 0 && `${plural(waiting.length, "sign-off")} for you`].filter(Boolean).join(". ") : ""}</Announce>
    </section>
  );
}

const css = `
.ds-board { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-board__find { all: unset; display: flex; border-radius: 6px; cursor: pointer; }
.ds-board__find:hover { text-decoration: underline; text-decoration-color: var(--ds-warning); text-underline-offset: 2px; }
.ds-board__find:focus-visible, .ds-board__updates:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-board__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; }
/* Each row scrolls by itself. The room around it is for shadows and rings, which would be cut off, and for the scrollbar */
.ds-board__canvas[data-wide] { gap: 34px; margin: -4px -4px -14px; }
.ds-board__row ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.ds-board__canvas[data-wide] ul { grid-auto-flow: column; grid-auto-columns: minmax(168px, 248px); justify-content: safe center; gap: 12px; padding: 4px 4px 14px; }
.ds-board__row li { position: relative; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); }
.ds-board__row h4 { margin: 0 0 8px; font: 500 12px/16px var(--ds-font); color: var(--ds-muted); }
.ds-board__row[data-kind="agent"] ul, .ds-board__row[data-kind="output"] ul { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ds-board .ds-board__card { display: flex; flex-direction: column; justify-content: flex-start; }
.ds-board__card > .ds-board__tag { margin-top: auto; padding-top: 8px; box-sizing: content-box; }
.ds-board .ds-board__needs { background: linear-gradient(var(--ds-warning-soft), var(--ds-warning-soft)), var(--ds-surface); }
.ds-board .ds-board__card.ds-board__needs:hover, .ds-board .ds-board__card.ds-board__needs[data-open] { background: linear-gradient(var(--ds-subtle), var(--ds-subtle)), linear-gradient(var(--ds-warning-soft), var(--ds-warning-soft)), var(--ds-surface); }
.ds-board__card .ds-node__who { width: 100%; }
.ds-board__card .ds-node__meta { justify-content: space-between; width: 100%; }
.ds-board__card > .ds-node__line + .ds-node__meta { margin-top: 2px; }
.ds-board__ref { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-board__ask { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; margin-top: 2px; font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
/* Its button stands at the other end of this line */
.ds-board__tag { display: flex; align-items: center; height: 24px; }
.ds-board__along { width: 100%; color: var(--ds-muted); font-size: 12px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-board__row .ds-board__review { position: absolute; inset-inline-end: 12px; bottom: 10px; }
.ds-board__full { margin: 0 0 12px; overflow-wrap: anywhere; }
.ds-board__full:last-child { margin: 0; }
.ds-board__updates { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; max-height: 260px; overflow-y: auto; border-radius: 4px; }
.ds-board__updates p { margin: 0; overflow-wrap: anywhere; }
.ds-board__updates span, .ds-board__quiet { margin: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
`;
