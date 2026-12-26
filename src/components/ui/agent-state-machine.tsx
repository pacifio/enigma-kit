"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Alert02Icon, CircleIcon, Flag01Icon, UserIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Announce, cx, DIAGRAM_FROM, DiagramHead, formatCount, formatDuration, layoutLayers, NODE_GAP, NODE_INDENT, NodeCard, NodeDetails, NodeMeta, plural, StatusTag, Style, useNodeBoxes, useRoving, useSize, Wires, loopRoutes, LoopWires, WireLabel, boxStep, NodeMore, type Box, type Fact, type Point, type RunStatus, type WireLink, type LoopRoute } from "@/kernel";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent State Machine – every state one agent can be in, how it gets from one to the next, and where it is now.
 * Built for this kit from specs/components/agent-state-machine.md.
 *
 * It reads from top to bottom, because a state machine is about what triggers a step, and a word on a wire needs the
 * room beside it. Ways back run on the right of all cards, ways that skip a level on the left, so no line goes through
 * a card. A move the machine doesn't know is not drawn but said: it is a bug worth seeing.
 */

export type MachineState = {
  id: string;
  /** Two or three words: "Calling a tool" */
  name: string;
  /** What the agent does there, in one sentence */
  description?: string;
  /** waiting needs a person · error is where it gives up · final is an end */
  kind?: "normal" | "waiting" | "error" | "final";
  /** Ms spent there so far, over all visits */
  time?: number;
  /** How often the agent came here */
  visits?: number;
};

export type MachineTransition = {
  from: string;
  to: string;
  /** What triggers it, in a word or two: "needs data" */
  label: string;
  /** How often the run took it. Left out or 0: never */
  count?: number;
  /** One more sentence, in its details */
  detail?: string;
};

export type AgentStateMachineProps = {
  /** The first one is where it starts */
  states: MachineState[];
  transitions: MachineTransition[];
  /** Id of the state the agent is in. A change along a known transition sends a light along it, any other is flagged */
  current?: string;
  /** Where it came from, if the page opens in the middle of a run. From then on the diagram remembers */
  previous?: string;
  title?: string;
  /** Below the facts in a state's details, e.g. Approve and Reject where the agent waits */
  renderDetails?: (state: MachineState) => ReactNode;
  /** From here on it is a list, and this many states show at once */
  limit?: number;
  loading?: boolean;
  className?: string;
};

type Merged = Required<Omit<MachineTransition, "label" | "detail">> & { id: string; labels: string[]; details: string[] };

/** Transitions between the same two states become one line. Those to or from states that don't exist are left out */
export function mergeTransitions(states: { id: string }[], transitions: MachineTransition[]): Merged[] {
  const known = new Set(states.map((s) => s.id));
  const out = new Map<string, Merged>();
  for (const t of transitions) {
    if (!known.has(t.from) || !known.has(t.to)) continue;
    const id = `${t.from} ${t.to}`;
    const was = out.get(id) ?? { id, from: t.from, to: t.to, count: 0, labels: [], details: [] };
    out.set(id, { ...was, count: was.count + (Number.isFinite(t.count) ? t.count! : 0), labels: [...new Set([...was.labels, t.label])], details: t.detail ? [...was.details, t.detail] : was.details });
  }
  return [...out.values()];
}

/** 20px more than in other diagrams: the name of a state is two or three words, and beside it stands "Needs you" */
const WIDTH = 232;
/** The widest a label with words gets. Two states side by side leave their labels this much */
const WORDS = { width: 104, height: 20 };
const COUNTS = { width: 32, height: 20 };
/** Room for a label between two levels */
const LEVEL = 60;

export type MachineLayout = {
  boxes: Map<string, Box>;
  /** To the next level: drawn as they are. The point is for the label */
  direct: Map<string, Point>;
  /** Back, to itself, or past a level: around the cards */
  around: Map<string, LoopRoute>;
  width: number;
  height: number;
};

/** Places states level by level and finds a way for every transition that crosses no card */
export function layoutMachine(states: { id: string }[], links: { id: string; from: string; to: string }[], { height, label }: { height: (id: string) => number; label: { width: number; height: number } }): MachineLayout {
  const { nodes, back, width, height: tall } = layoutLayers(states.map((s) => s.id), links, { size: (id) => ({ width: WIDTH, height: height(id) }), gapX: NODE_GAP, gapY: LEVEL, direction: "down" });
  const rank = new Map(nodes.map((n) => [n.id, n.rank]));
  const backs = new Set(back.map((b) => b.id));
  const right = links.filter((l) => backs.has(l.id));
  const next = links.filter((l) => !backs.has(l.id) && rank.get(l.to)! - rank.get(l.from)! === 1);
  const left = links.filter((l) => !backs.has(l.id) && !next.includes(l));
  // Side by side they begin at the same height, or the labels over them would stand at different ones
  const tops = nodes.reduce((m, n) => m.set(n.rank, Math.min(m.get(n.rank) ?? Infinity, n.y)), new Map<number, number>());
  const at = (x: number) => new Map<string, Box>(nodes.map((n) => [n.id, { x: n.x + x, y: tops.get(n.rank)!, width: n.width, height: n.height }]));
  const lanes = (boxes: Map<string, Box>, list: typeof links, side: 1 | -1) => loopRoutes(boxes, list, { axis: "down", side, label });
  const shift = lanes(at(0), left, -1).depth;
  const boxes = at(shift);
  const over = lanes(boxes, right, 1);

  const direct = new Map<string, Point>();
  for (const l of next) {
    const [a, b] = [boxes.get(l.from)!, boxes.get(l.to)!];
    const [from, to] = [a.x + a.width / 2, b.x + b.width / 2];
    const y = (a.y + a.height + b.y) / 2;
    // In the middle of the wire. If another label is there already, closer to one of the two cards
    const free = (x: number) => [...direct.values()].every((p) => Math.abs(p.y - y) >= label.height || Math.abs(p.x - x) >= label.width);
    const share = [0.5, 0.85, 0.15].find((s) => free(from + (to - from) * s)) ?? 0.5;
    direct.set(l.id, { x: from + (to - from) * share, y });
  }
  return { boxes, direct, around: new Map([...lanes(boxes, left, -1).routes, ...over.routes]), width: shift + width + over.depth, height: tall };
}

const ICONS = { normal: CircleIcon, waiting: UserIcon, error: Alert02Icon, final: Flag01Icon } as const;
const IS: Record<NonNullable<MachineState["kind"]>, RunStatus> = { normal: "running", waiting: "waiting", error: "failed", final: "done" };
const BONES: MachineState[] = ["a", "b", "c", "d"].map((id) => ({ id: `bone-${id}`, name: "" }));
const BONE_LINKS: MachineTransition[] = [["a", "b"], ["b", "c"], ["b", "d"]].map(([a, b]) => ({ from: `bone-${a}`, to: `bone-${b}`, label: "" }));

export function AgentStateMachine({ states: given, transitions, current, previous, title = "States", renderDetails, limit = 16, loading, className }: AgentStateMachineProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  // The last move: noted while rendering, so the light starts in the same frame as the card lights up
  const [move, setMove] = useState({ from: previous, to: current, count: 0 });
  if (move.to !== current) setMove({ from: move.to, to: current, count: move.count + 1 });

  const bones = !!loading && !given.length;
  const states = bones ? BONES : given;
  const links = useMemo(() => mergeTransitions(states, bones ? BONE_LINKS : transitions), [states, transitions, bones]);
  const nameOf = (id?: string) => states.find((s) => s.id === id)?.name ?? id ?? "";
  const here = states.find((s) => s.id === current);
  const moved = move.from !== undefined && move.to !== undefined && move.from !== move.to;
  const taken = moved ? links.find((l) => l.from === move.from && l.to === move.to) : undefined;
  const lost = moved && !taken && !!here;

  /* ---- Places ---- */
  const [measured] = useNodeBoxes(canvas, `${bones}|${states.map((s) => s.id).join()}`);
  const fits = useMemo(() => {
    if (width < DIAGRAM_FROM || states.length > limit) return null;
    const height = (id: string) => measured.get(id)?.height || 64;
    // With words on the wires if there is room, with counts alone if there isn't
    for (const [label, words] of [[WORDS, true], [COUNTS, false]] as const) {
      const made = layoutMachine(states, links, { height, label });
      if (made.width <= width) return { ...made, words };
    }
    return null;
  }, [width, states, links, measured, limit]);
  const wide = !!fits;
  const boxes = fits?.boxes ?? new Map<string, Box>();

  /* ---- Wires ---- */
  const touches = (l: Merged) => over === l.id || over === l.from || over === l.to;
  const lit = (l: Merged) => (over ? touches(l) : l === taken);
  const straight: WireLink[] = links.filter((l) => fits?.direct.has(l.id)).map((l) => ({ id: l.id, from: l.from, to: l.to, status: l.count || bones ? "done" : "queued", active: lit(l), muted: !!over && !touches(l) }));
  const loops = links.filter((l) => fits?.around.has(l.id)).map((l) => ({
    ...fits!.around.get(l.id)!, id: l.id, active: lit(l), muted: !!over && !touches(l), dashed: !l.count,
    // Trying the same state again moves nothing, so there the count is the event
    event: l.from === l.to ? l.count : l === taken && move.count ? move.count : undefined,
  }));
  const lights = taken && move.count ? [{ id: String(move.count), through: fits?.direct.has(taken.id) ? [taken.from, taken.to] : [] }] : [];

  /* ---- Keyboard: states are one stop, transitions another ---- */
  const cut = !wide && !all && states.length > limit + 1;
  const shown = cut ? states.filter((s, i) => i < limit || s === here) : states;
  const order = [...shown].sort((a, b) => (boxes.get(a.id)?.y ?? 0) - (boxes.get(b.id)?.y ?? 0) || (boxes.get(a.id)?.x ?? 0) - (boxes.get(b.id)?.x ?? 0)).map((s) => s.id);
  const stop = focused && order.includes(focused) ? focused : here && order.includes(here.id) ? here.id : order[0];
  const labels = !fits || bones ? [] : links.filter((l) => fits.words || l.count > 0).map((l) => ({ l, at: fits.direct.get(l.id) ?? fits.around.get(l.id)!.label })).sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x);
  const labelKeys = useRoving(labels.length, { orientation: "both" });
  const find = (name: string, id: string) => canvas.current?.querySelector<HTMLElement>(`[data-${name}="${CSS.escape(id)}"]`) ?? null;
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    const to = wide ? boxStep(e.key, id, order, boxes) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    if (to) find("node", to)?.focus();
  }
  const toggle = (id: string) => setOpen(open === id ? null : id);
  const point = (id: string) => ({ onPointerEnter: () => setOver(id), onPointerLeave: () => setOver(null), onBlur: () => setOver(null) });

  const words = (l: Merged) => l.labels.join(", ");
  const often = (n: number) => (n ? (n === 1 ? "once" : plural(n, "time")) : "never");
  const facts = (s: MachineState): Fact[] => [
    ...(Number.isFinite(s.visits) ? [{ label: "Visited", value: often(s.visits!) }] : []),
    ...(Number.isFinite(s.time) ? [{ label: "Time", value: formatDuration(s.time!) }] : []),
    ...links.filter((l) => l.from === s.id).map((l, i) => ({ label: i ? "" : "Leads to", value: `${l.from === l.to ? "Itself" : nameOf(l.to)}, ${words(l)}` })),
  ];
  const transition = (l: Merged) => (
    <NodeDetails title={words(l)} note={`${l.from === l.to ? `${nameOf(l.from)} again` : `${nameOf(l.from)} to ${nameOf(l.to)}`}, taken ${often(l.count)}`} open={open === l.id} onClose={() => setOpen(null)} anchor={wide ? { get current() { return find("wire", l.id); } } : undefined}>
      {l.details.map((d) => <p key={d} className="ds-machine__detail">{d}</p>)}
    </NodeDetails>
  );

  const moves = links.reduce((sum, l) => sum + l.count, 0);
  const time = given.reduce((sum, s) => sum + (Number.isFinite(s.time) ? s.time! : 0), 0);
  const jump = lost ? `It went from ${nameOf(move.from)} to ${nameOf(move.to)}. There is no such transition.` : "";

  return (
    <section className={cx("ds-machine", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-state-machine">{css}</Style>
      <DiagramHead title={title} summary={given.length ? `${plural(given.length, "state")}, ${plural(moves, "move")} so far` : ""}>{time > 0 && <span>{formatDuration(time)}</span>}</DiagramHead>
      {jump && <p className="ds-machine__jump">{jump}</p>}
      {!states.length ? <p className="ds-diagram__none">No states yet. Every state the agent can be in gets a card here, and the one it is in lights up.</p> : (
        <div className="ds-machine__canvas" ref={canvas} data-wide={wide || undefined} style={fits ? { width: fits.width, height: fits.height } : undefined}>
          {wide && <Wires boxes={boxes} links={straight} lights={lights} />}
          {wide && <LoopWires wires={loops} />}
          <ol aria-label="States">
            {order.map((id) => {
              const s = states.find((x) => x.id === id)!;
              const p = boxes.get(id);
              const place = p && { left: p.x, top: p.y, width: p.width };
              if (bones) return <li key={id} style={place}><NodeCard node={id} lead={<Skeleton width={16} height={16} radius={8} />} name={<Skeleton line="20px" width={88} height={10} />} line={<Skeleton line="16px" width={140} height={8} />} /></li>;
              const kind = s.kind ?? "normal";
              const now = s === here;
              return (
                <li key={id} style={place}>
                  <NodeCard
                    {...point(id)} as="button" node={id} open={open === id} className={now ? "ds-machine__now" : undefined} near={!now && !!over && over !== id && links.some((l) => touches(l) && (l.from === id || l.to === id))} data-kind={kind}
                    tabIndex={id === stop ? 0 : -1} aria-current={now ? "step" : undefined} aria-haspopup="dialog" aria-expanded={open === id}
                    onClick={() => toggle(id)} onKeyDown={(e) => onKeyDown(e, id)} onFocus={() => { setFocused(id); setOver(id); }}
                    lead={<HugeiconsIcon icon={ICONS[kind]} size={16} strokeWidth={1.8} />} name={s.name} end={now ? <StatusTag status={IS[kind]} /> : undefined} line={s.description}
                  >
                    {(!!s.visits || !!s.time) && <NodeMeta>{!!s.visits && <span>{`${formatCount(s.visits)}×`}</span>}{!!s.time && <span>{formatDuration(s.time)}</span>}</NodeMeta>}
                  </NodeCard>
                  <NodeDetails title={s.name} note={s.description} open={open === id} onClose={() => setOpen(null)} rows={facts(s)}>{renderDetails?.(s)}</NodeDetails>
                  {!wide && links.filter((l) => l.from === id).map((l) => (
                    <div key={l.id} className="ds-machine__way">
                      <button type="button" data-never={!l.count || undefined} aria-haspopup="dialog" aria-expanded={open === l.id} onClick={() => toggle(l.id)}>
                        {l.count > 0 && <b>{`${formatCount(l.count)}×`}</b>}<em>{l.from === l.to ? "Again" : `To ${nameOf(l.to)}`}</em><span>{words(l)}</span>
                      </button>
                      {transition(l)}
                    </div>
                  ))}
                </li>
              );
            })}
          </ol>
          {labels.length > 0 && (
            <ul aria-label="Transitions">
              {labels.map(({ l, at }, i) => {
                const keys = labelKeys.item(i);
                return (
                  <li key={l.id}>
                    <WireLabel at={at} data-wire={l.id} {...keys} {...point(l.id)} onFocus={() => { keys.onFocus(); setOver(l.id); }} tone={lit(l) && !over ? "active" : undefined} open={open === l.id} muted={!l.count || (!!over && !touches(l))}
                      aria-haspopup="dialog" aria-expanded={open === l.id} aria-label={`${words(l)}: ${nameOf(l.from)} to ${l.from === l.to ? "itself" : nameOf(l.to)}, ${often(l.count)}`} onClick={() => toggle(l.id)}>
                      {fits!.words && <span>{words(l)}</span>}{l.count > 0 && <b>{`${formatCount(l.count)}×`}</b>}
                    </WireLabel>
                    {transition(l)}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {cut && <NodeMore onClick={() => setAll(true)}>{`${states.length - shown.length} more`}</NodeMore>}
      <Announce>{here ? [`${here.kind === "waiting" ? "Needs you" : "Now"}: ${here.name}`, jump].filter(Boolean).join(". ") : ""}</Announce>
    </section>
  );
}

const css = `
.ds-machine { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-machine__jump { margin: -4px 0 12px; color: var(--ds-danger); font-size: 12px; line-height: 16px; }
.ds-machine__canvas { position: relative; max-width: 480px; }
.ds-machine__canvas[data-wide] { max-width: none; margin-inline: auto; }
.ds-machine__canvas > ol, .ds-machine__canvas > ul { list-style: none; margin: 0; padding: 0; }
.ds-machine__canvas:not([data-wide]) > ol { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-machine__canvas > ol > li { min-width: 0; }
.ds-machine__canvas[data-wide] > ol > li { position: absolute; }
.ds-machine .ds-node { transition: box-shadow var(--ds-dur-2) ease; }
/* Where it is now: a ring and a soft glow in the color of its tag */
.ds-machine .ds-machine__now { --now: var(--ds-accent); box-shadow: 0 0 0 1px var(--now), 0 0 0 4px color-mix(in srgb, var(--now) 16%, transparent); }
.ds-machine .ds-machine__now[data-kind="waiting"] { --now: var(--ds-orange); }
.ds-machine .ds-machine__now[data-kind="error"] { --now: var(--ds-red); }
.ds-machine .ds-machine__now[data-kind="final"] { --now: var(--ds-green); }
.ds-machine .ds-wirelabel { display: flex; gap: 5px; max-width: ${WORDS.width}px; }
.ds-machine .ds-wirelabel span { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 400; }
.ds-machine .ds-wirelabel b { font-weight: 500; margin-inline: auto; }
.ds-machine__detail { margin: 0; overflow-wrap: anywhere; }
.ds-machine__way { margin: 4px 0 0 ${NODE_INDENT}px; }
.ds-machine__way > button { all: unset; box-sizing: border-box; display: flex; align-items: baseline; gap: 8px; width: 100%; min-height: 28px; padding: 4px 12px; border-radius: var(--ds-radius); font-size: 12px; line-height: 20px; white-space: nowrap; cursor: pointer; }
.ds-machine__way > button[data-never] { color: var(--ds-muted); }
.ds-machine__way > button:hover { background: var(--ds-subtle); }
.ds-machine__way > button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-machine__way b { font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-machine__way em, .ds-machine__way > button > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-machine__way em { flex: none; max-width: 70%; font-style: normal; }
.ds-machine__way > button > span { color: var(--ds-muted); }
@media (prefers-reduced-motion: reduce) { .ds-machine .ds-node { transition: none; } }
`;
