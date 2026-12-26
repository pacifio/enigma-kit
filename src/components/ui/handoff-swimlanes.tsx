"use client";

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { agentColor, AgentMark, Announce, bent, cx, formatDuration, layoutLayers, NodeCard, NodeDetails, plural, STATUS, StatusGlyph, StatusTag, Style, useAction, useSize, Wire, WireLayer, type Agent, type Box, type Fact, type Point, type RunStatus, type Span } from "@/kernel";
import { Button } from "./button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Handoff Swimlanes – who does what in a run, and where work changes hands.
 * Built for this kit from specs/components/handoff-swimlanes.md.
 *
 * The column of a step is its place in the order of things, not its time, which is why there is no clock on top. What
 * was hard are the arrows. Every line keeps to the streets between the boxes: down in the gap between two columns,
 * across in a row that is empty on that stretch, or in the alley between two rows when none is. Lines that have
 * nothing to do with each other get tracks of their own there, so a turn never looks like a crossing.
 */

export type SwimLane = Agent & {
  /** An agent unless you say so. A person gets the full mark in ink */
  kind?: "agent" | "person" | "tool";
};

/** Spans of a run fit in as they are. A step whose `agentId` has no lane is left out */
export type SwimStep = Pick<Span, "id" | "agentId" | "name" | "status"> & Partial<Pick<Span, "start" | "end" | "detail" | "error">> & {
  /** "human" is an approval, drawn as a diamond. "start" and "end" are circles */
  kind?: Span["kind"] | "start" | "end";
  /** The steps that hand over to this one. Left out: the one before it in the list. [] begins a branch of its own */
  dependsOn?: string[];
};

export type HandoffSwimlanesProps = {
  lanes: SwimLane[];
  steps: SwimStep[];
  /** The answer to an approval that waits. Return a promise and the card waits for it; if it rejects, the reason is shown */
  onApprove?: (step: SwimStep) => void | Promise<unknown>;
  onReject?: (step: SwimStep) => void | Promise<unknown>;
  /** Shows Open in the card of a step */
  onOpen?: (step: SwimStep) => void;
  /** Px. With more lanes than that the diagram scrolls down as well */
  maxHeight?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

/* ---------- Where everything goes ---------- */

/** A row holds a box of 50px, 13px below its top, and the name of a diamond under it. Between two rows lies an alley with four tracks */
const ROW = 84;
const BOX = 50;
const MID = 38;
const WIDE = 164;
const DIAMOND = 34;
const CIRCLE = 22;
const ALLEY = [4, -4, 8, -8];
const GAP = 44;
const TRACK = 12;
const PAD = 16;

type Link = { id: string; from: string; to: string };
export type SwimPlace = { step: SwimStep; lane: number; row: number; column: number; box: Box };
export type SwimWire = Link & { points: Point[]; crosses: boolean };
export type SwimPlan = { places: Map<string, SwimPlace>; wires: SwimWire[]; /** Handovers that go back to an earlier step. They are only told, not drawn */ back: Link[]; /** Rows per lane */ rows: number[]; width: number; height: number };

const shapeOf = (s: SwimStep) => (s.kind === "human" ? DIAMOND : s.kind === "start" || s.kind === "end" ? CIRCLE : 0);

/** Places every step and finds a way for every line. `room` is the width it may spread over */
export function planSwim(lanes: Pick<SwimLane, "id">[], all: SwimStep[], room = 0): SwimPlan {
  const laneOf = new Map(lanes.map((l, i) => [l.id, i]));
  const known = new Map<string, SwimStep>();
  for (const s of all) if (laneOf.has(s.agentId) && !known.has(s.id)) known.set(s.id, s);
  const steps = [...known.values()];
  const links = steps.flatMap((s, i) => [...new Set(s.dependsOn ?? (i ? [steps[i - 1].id] : []))].filter((d) => known.has(d) && d !== s.id).map((d): Link => ({ id: `${d}>${s.id}`, from: d, to: s.id })));
  const layers = layoutLayers(steps.map((s) => s.id), links, { size: () => ({ width: WIDE, height: BOX }) });
  const column = new Map(layers.nodes.map((n) => [n.id, n.rank]));
  const back = links.filter((l) => layers.back.some((b) => b.from === l.from && b.to === l.to));
  const forth = links.filter((l) => !back.includes(l));
  const columns = steps.length ? Math.max(...column.values()) + 1 : 0;

  // Two steps of one lane at the same point stand on top of each other, and the lane grows
  const rows = lanes.map(() => 1);
  const taken = new Map<string, number>();
  const sub = new Map<string, number>();
  for (const s of steps) {
    const lane = laneOf.get(s.agentId)!;
    const cell = `${lane}/${column.get(s.id)}`;
    const n = taken.get(cell) ?? 0;
    taken.set(cell, n + 1);
    sub.set(s.id, n);
    rows[lane] = Math.max(rows[lane], n + 1);
  }
  const first = rows.map((_, i) => rows.slice(0, i).reduce((a, b) => a + b, 0));
  const rowOf = (id: string) => first[laneOf.get(known.get(id)!.agentId)!] + sub.get(id)!;
  const count = rows.reduce((a, b) => a + b, 0);
  const filled = new Set(steps.map((s) => `${rowOf(s.id)}/${column.get(s.id)}`));

  /* A way for each line: along which street does it go across? Two lines may share one only if they share an end */
  type Way = { link: Link; a: number; b: number; ca: number; cb: number; across: number; street: string };
  const used = new Map<string, { from: number; to: number; link: Link }[]>();
  const strangers = (x: Link, y: Link) => x.from !== y.from && x.to !== y.to;
  const free = (street: string, from: number, to: number, link: Link) => (used.get(street) ?? []).every((u) => u.to <= from || u.from >= to || !strangers(u.link, link));
  const mid = (row: number) => row * ROW + MID;
  const ways = [...forth].sort((p, q) => column.get(p.to)! - column.get(p.from)! - (column.get(q.to)! - column.get(q.from)!)).map((link): Way => {
    const [a, b, ca, cb] = [rowOf(link.from), rowOf(link.to), column.get(link.from)!, column.get(link.to)!];
    const way = (across: number, street: string): Way => {
      used.set(street, [...(used.get(street) ?? []), { from: ca, to: cb, link }]);
      return { link, a, b, ca, cb, across, street };
    };
    if (cb === ca + 1) return { link, a, b, ca, cb, across: mid(b), street: "" };
    const empty = (row: number) => Array.from({ length: cb - ca - 1 }, (_, i) => !filled.has(`${row}/${ca + 1 + i}`)).every(Boolean);
    for (const row of [a, b]) if (empty(row) && free(`row ${row}`, ca, cb, link)) return way(mid(row), `row ${row}`);
    const alleys = Array.from({ length: count + 1 }, (_, k) => k).sort((p, q) => Math.abs(p * ROW - mid(a)) + Math.abs(p * ROW - mid(b)) - Math.abs(q * ROW - mid(a)) - Math.abs(q * ROW - mid(b)));
    for (const k of alleys) for (const off of ALLEY) if (k * ROW + off > 0 && free(`alley ${k} ${off}`, ca, cb, link)) return way(k * ROW + off, `alley ${k} ${off}`);
    return way(alleys[0] * ROW + ALLEY[0], `alley ${alleys[0]} ${ALLEY[0]}`);
  });

  /* The turns: each gap gets as many tracks as it needs, so that no two strangers run down the same one */
  const turns: { from: number; to: number; link: Link; track: number }[][] = Array.from({ length: Math.max(0, columns - 1) }, () => []);
  const turn = (gap: number, y1: number, y2: number, link: Link) => {
    if (y1 === y2) return;
    const [from, to] = [Math.min(y1, y2), Math.max(y1, y2)];
    let track = 0;
    while (turns[gap].some((t) => t.track === track && t.from < to && t.to > from && strangers(t.link, link))) track++;
    turns[gap].push({ from, to, link, track });
  };
  for (const w of ways) {
    turn(w.ca, mid(w.a), w.across, w.link);
    if (w.cb > w.ca + 1) turn(w.cb - 1, w.across, mid(w.b), w.link);
  }
  const tracks = turns.map((t) => t.reduce((m, x) => Math.max(m, x.track + 1), 1));
  const gaps = tracks.map((n) => Math.max(GAP, (n + 1) * TRACK));
  const natural = columns * WIDE + gaps.reduce((a, b) => a + b, 0) + PAD * 2;
  const spare = gaps.length ? Math.max(0, Math.min(56, (room - natural) / gaps.length)) : 0;
  const left = (c: number) => PAD + c * WIDE + gaps.slice(0, c).reduce((a, g) => a + g + spare, 0);

  const places = new Map(steps.map((step): [string, SwimPlace] => {
    const c = column.get(step.id)!;
    const row = rowOf(step.id);
    return [step.id, { step, lane: laneOf.get(step.agentId)!, row, column: c, box: { x: left(c), y: mid(row) - BOX / 2, width: WIDE, height: BOX } }];
  }));
  const port = (id: string, out: boolean): Point => {
    const { box, step, row } = places.get(id)!;
    const half = (shapeOf(step) || WIDE) / 2;
    return { x: box.x + WIDE / 2 + (out ? half : -half), y: mid(row) };
  };
  const wires = ways.map((w): SwimWire => {
    const at = (gap: number, y1: number, y2: number) => {
      const t = turns[gap].find((x) => x.link === w.link && x.from === Math.min(y1, y2) && x.to === Math.max(y1, y2));
      return left(gap) + WIDE + ((gaps[gap] + spare) * ((t?.track ?? 0) + 1)) / (tracks[gap] + 1);
    };
    const [a, b] = [port(w.link.from, true), port(w.link.to, false)];
    const x1 = at(w.ca, mid(w.a), w.across);
    const x2 = w.cb > w.ca + 1 ? at(w.cb - 1, w.across, mid(w.b)) : x1;
    const points = [a, { x: x1, y: a.y }, { x: x1, y: w.across }, { x: x2, y: w.across }, { x: x2, y: b.y }, b];
    // Corners that aren't any
    const kept = points.filter((p, i) => !i || p.x !== points[i - 1].x || p.y !== points[i - 1].y).filter((p, i, l) => !i || i === l.length - 1 || !((l[i - 1].x === p.x && p.x === l[i + 1].x) || (l[i - 1].y === p.y && p.y === l[i + 1].y)));
    return { ...w.link, points: kept, crosses: known.get(w.link.from)!.agentId !== known.get(w.link.to)!.agentId };
  });
  return { places, wires, back, rows, width: Math.max(room, natural + spare * gaps.length), height: count * ROW };
}

/** Arrow keys on the diagram: across to the nearest step in the next column that has any, up and down to the nearest lane */
export function swimStep(key: string, id: string, places: Map<string, SwimPlace>): string | undefined {
  const all = [...places.values()].sort((a, b) => a.column - b.column || a.row - b.row);
  const here = places.get(id);
  if (!here) return all[0]?.step.id;
  if (key === "Home" || key === "End") return all[key === "Home" ? 0 : all.length - 1].step.id;
  const across = key === "ArrowRight" || key === "ArrowLeft";
  const sign = key === "ArrowRight" || key === "ArrowDown" ? 1 : key === "ArrowLeft" || key === "ArrowUp" ? -1 : 0;
  if (!sign) return undefined;
  const far = (p: SwimPlace) => Math.abs(p.column - here.column) * 1000 + Math.abs(p.row - here.row);
  const there = all.filter((p) => (across ? p.column - here.column : p.row - here.row) * sign > 0);
  return there.reduce<SwimPlace | undefined>((m, p) => (!m || far(p) < far(m) ? p : m), undefined)?.step.id;
}

/* ---------- What it says ---------- */

const RANK: Partial<Record<RunStatus, number>> = { running: 4, waiting: 3, failed: 2, done: 1, paused: 1 };
/** Somebody took over what failed: a step behind it has begun */
const wentOn = (s: SwimStep, wires: SwimWire[], places: Map<string, SwimPlace>) => wires.filter((w) => w.from === s.id).map((w) => places.get(w.to)!.step).find((n) => n.status !== "queued" && n.status !== "skipped" && n.status !== "stopped");

export function HandoffSwimlanes({ lanes, steps, onApprove, onReject, onOpen, maxHeight = 560, loading, title = "Handoffs", className }: HandoffSwimlanesProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(root);
  const names = width > 0 && width < 520 ? 72 : 140;
  const [openId, setOpenId] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const { busy, error, run: act, clearError } = useAction<"approve" | "reject">(root, heading);

  const plan = useMemo(() => planSwim(lanes, steps, Math.max(0, width - names)), [lanes, steps, width, names]);
  const { places, wires, back } = plan;
  const drawn = [...places.values()].sort((a, b) => a.column - b.column || a.row - b.row);
  const colorOf = (l: SwimLane) => l.color ?? agentColor(Math.max(0, lanes.filter((x) => (x.kind ?? "agent") === "agent").indexOf(l)));
  const mark = (l: SwimLane, working?: boolean) => <AgentMark id={l.id} person={l.kind === "person"} color={l.kind === "tool" ? "var(--ds-muted)" : colorOf(l)} working={working} />;

  // Starts where something is going on. After that the view belongs to the reader
  const ready = width > 0 && drawn.length > 0;
  useLayoutEffect(() => {
    const el = scroll.current;
    const live = drawn.find((p) => p.step.status === "waiting") ?? drawn.find((p) => p.step.status === "running");
    if (!ready || !el || !live) return;
    el.scrollLeft = (getComputedStyle(el).direction === "rtl" ? -1 : 1) * Math.max(0, live.box.x + WIDE + PAD - (width - names) * 0.8);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const waiting = drawn.filter((p) => p.step.status === "waiting").length;
  const lost = drawn.some((p) => p.step.status === "failed" && !wentOn(p.step, wires, places));
  const has = (s: RunStatus) => drawn.some((p) => p.step.status === s);
  const status: RunStatus = waiting ? "waiting" : has("running") ? "running" : lost ? "failed" : has("queued") ? (has("done") ? "running" : "queued") : "done";

  const stop = at && places.has(at) ? at : drawn[0]?.step.id;
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const mirrored = getComputedStyle(e.currentTarget).direction === "rtl" && (e.key === "ArrowLeft" || e.key === "ArrowRight");
    const to = swimStep(mirrored ? (e.key === "ArrowLeft" ? "ArrowRight" : "ArrowLeft") : e.key, id, places);
    if (!to) return;
    e.preventDefault();
    setAt(to);
    canvas.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(to)}"]`)?.focus();
  }
  const props = (p: SwimPlace, name: string) => ({
    "data-step": p.step.id, "data-status": p.step.status, tabIndex: p.step.id === stop ? 0 : -1, "aria-label": name, "aria-haspopup": "dialog" as const, "aria-expanded": openId === p.step.id,
    onFocus: () => setAt(p.step.id), onKeyDown: (e: KeyboardEvent) => onKeyDown(e, p.step.id),
    onClick: (e: { currentTarget: HTMLElement }) => { anchor.current = e.currentTarget; clearError(); setOpenId(openId === p.step.id ? null : p.step.id); },
  });

  const picked = openId ? places.get(openId) : undefined;
  const who = (id: string) => { const p = places.get(id)!; return `${p.step.name} (${lanes[p.lane].name})`; };
  const heir = picked?.step.status === "failed" ? wentOn(picked.step, wires, places) : undefined;
  const facts = picked && ([
    ["Took", picked.step.end !== undefined && picked.step.start !== undefined && formatDuration(picked.step.end - picked.step.start)],
    ["From", wires.filter((w) => w.to === openId).map((w) => who(w.from)).join(", ")],
    ["To", wires.filter((w) => w.from === openId).map((w) => who(w.to)).join(", ")],
    ["Back to", back.filter((w) => w.from === openId).map((w) => who(w.to)).join(", ")],
  ] as [string, ReactNode][]).filter(([, v]) => v).map(([label, value]): Fact => ({ label, value }));
  const asks = picked?.step.status === "waiting";
  const answer = (kind: "approve" | "reject", step: SwimStep) => void act(kind, () => (kind === "approve" ? onApprove : onReject)?.(step), { done: () => setOpenId(null), fallback: "Your answer didn't arrive. The run still waits." });

  return (
    <section ref={root} className={cx("ds-hand", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="handoff-swimlanes">{css}</Style>
      <header>
        <h3 ref={heading} tabIndex={-1}>{title}</h3>
        {drawn.length > 0 && <StatusTag status={status} label={waiting > 1 ? `${waiting} need you` : undefined} />}
      </header>
      {loading && !drawn.length ? <Wait names={names} /> : !drawn.length ? (
        <p className="ds-hand__empty">Nothing to hand over yet. Steps show up here in the order in which they pass the work on.</p>
      ) : (
        <div className="ds-hand__scroll" ref={scroll} style={{ maxHeight, scrollPaddingInlineStart: names + 12 }}>
          <div className="ds-hand__in" style={{ width: names + plan.width, height: plan.height }}>
            {lanes.map((l, i) => (
              <div key={l.id} className="ds-hand__lane" style={{ height: plan.rows[i] * ROW }}>
                <div className="ds-hand__name" data-small={names < 100 || undefined} style={{ width: names }} title={[l.name, l.role].filter(Boolean).join(", ")}>
                  {mark(l, drawn.some((p) => p.lane === i && p.step.status === "running"))}
                  <span><b>{l.name}</b>{l.role && names > 100 && <small>{l.role}</small>}</span>
                </div>
              </div>
            ))}
            <div className="ds-hand__canvas" ref={canvas} style={{ insetInlineStart: names, width: plan.width }}>
              <div className="ds-hand__wires" aria-hidden="true">
                <WireLayer width={plan.width} height={plan.height}>
                  {[...wires].sort((a, b) => (RANK[places.get(a.to)!.step.status] ?? 0) - (RANK[places.get(b.to)!.step.status] ?? 0)).map((w) => {
                    const to = places.get(w.to)!.step.status;
                    const end = w.points[w.points.length - 1];
                    const look = { active: to === "running", color: to === "waiting" ? "var(--ds-orange)" : to === "failed" ? "var(--ds-red)" : undefined, muted: to === "skipped" || to === "stopped" };
                    return (
                      <g key={w.id}>
                        <Wire d={bent(w.points)} dashed={to === "queued" || look.muted} {...look} />
                        {/* An arrow only where work changes hands. Within a lane it just goes on */}
                        {w.crosses && <Wire d={`M${end.x - 5} ${end.y - 4}L${end.x - 0.5} ${end.y}L${end.x - 5} ${end.y + 4}`} {...look} width={1.5} />}
                      </g>
                    );
                  })}
                </WireLayer>
              </div>
              {drawn.map((p) => {
                const { step, box } = p;
                const lane = lanes[p.lane];
                const passed = step.status === "failed" && !!wentOn(step, wires, places);
                const says = passed ? "Failed, handed on" : step.status === "done" && step.end !== undefined && step.start !== undefined ? formatDuration(step.end - step.start) : STATUS[step.status].label;
                const name = `${step.name}, ${lane.name}, ${passed ? says : STATUS[step.status].label}`;
                const place = { insetInlineStart: box.x, top: box.y, width: box.width, height: box.height };
                const size = shapeOf(step);
                return size ? (
                  <button key={step.id} type="button" className="ds-hand__mark" data-shape={step.kind === "human" ? "diamond" : "circle"} title={step.name} style={place} {...props(p, name)}>
                    <i style={{ width: size, height: size }} />
                    {step.kind === "human" && <StatusGlyph status={step.status} />}
                    <span>{step.name}</span>
                  </button>
                ) : (
                  <div key={step.id} className="ds-hand__box" style={place}>
                    <NodeCard as="button" node={step.id} status={step.status} lead={<StatusGlyph status={step.status} />} name={step.name} line={says} wrong={step.status === "failed"} open={openId === step.id} {...props(p, name)} />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <NodeDetails
        title={picked?.step.name ?? ""} open={!!picked} onClose={() => setOpenId(null)} anchor={anchor} rows={facts}
        note={picked && <span className="ds-hand__who">{mark(lanes[picked.lane])}{lanes[picked.lane].name}<StatusTag status={picked.step.status} /></span>}
      >
        {heir && <p className="ds-hand__text">It failed, and {lanes[places.get(heir.id)!.lane].name} went on with “{heir.name}”.</p>}
        {picked?.step.error && <p className="ds-hand__text" data-wrong="">{picked.step.error}</p>}
        {picked?.step.detail && <p className="ds-hand__text">{picked.step.detail}</p>}
        {error && <p className="ds-hand__text" data-wrong="" role="alert">{error.text}</p>}
        {picked && ((asks && (onApprove || onReject)) || onOpen) && (
          <div className="ds-hand__acts">
            {asks && onApprove && <Button size="sm" loading={busy === "approve"} disabled={busy === "reject"} onClick={() => answer("approve", picked.step)}>Approve</Button>}
            {asks && onReject && <Button size="sm" variant="secondary" loading={busy === "reject"} disabled={busy === "approve"} onClick={() => answer("reject", picked.step)}>Reject</Button>}
            {onOpen && <Button size="sm" variant={asks ? "ghost" : "secondary"} onClick={() => onOpen(picked.step)}>Open</Button>}
          </div>
        )}
      </NodeDetails>
      <Announce>{loading || !drawn.length ? "" : waiting ? `${plural(waiting, "approval")} ${waiting === 1 ? "needs" : "need"} you` : STATUS[status].label}</Announce>
    </section>
  );
}

const Wait = ({ names }: { names: number }) => (
  <Loading label="Loading the handoffs" style={{ display: "block" }}>
    {[[0], [1, 2], [3]].map((columns, i) => (
      <div key={i} className="ds-hand__lane" style={{ height: ROW }}>
        <div className="ds-hand__name" style={{ width: names }}><Skeleton width={16} height={16} radius={4} /><Skeleton line="20px" width={names > 100 ? 64 : 24} height={10} /></div>
        {columns.map((c) => <Skeleton key={c} width={WIDE} height={BOX} radius={10} style={{ position: "absolute", top: MID - BOX / 2, insetInlineStart: names + PAD + c * (WIDE + GAP) }} />)}
      </div>
    ))}
  </Loading>
);

const css = `
.ds-hand { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-hand header { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-hand h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-hand h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-hand__scroll { overflow: auto; overscroll-behavior-x: contain; scrollbar-width: thin; scrollbar-color: var(--ds-border-strong) transparent; }
.ds-hand__in { position: relative; }
.ds-hand__lane { position: relative; box-sizing: border-box; overflow: clip; }
.ds-hand__in > .ds-hand__lane { overflow: visible; }
/* The name draws its own piece of the line, or the wires would shine through there */
.ds-hand__lane + .ds-hand__lane::before { content: ""; position: absolute; inset: 0 0 auto; border-top: 0.5px solid var(--ds-border); }
.ds-hand__lane + .ds-hand__lane .ds-hand__name { border-top: 0.5px solid var(--ds-border); }
/* Stays while the steps scroll by under it */
.ds-hand__name { position: sticky; z-index: 3; inset-inline-start: 0; box-sizing: border-box; display: flex; align-items: flex-start; gap: 6px; height: 100%; padding: 16px 10px 0 16px; background: var(--ds-surface); border-inline-end: 0.5px solid var(--ds-border); }
.ds-hand__name > .ds-mark { margin-top: 2px; }
.ds-hand__name > span { display: grid; min-width: 0; }
.ds-hand__name :is(b, small) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-hand__name b { font-weight: 500; }
.ds-hand__name small { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-hand__name[data-small] { flex-direction: column; gap: 2px; padding: 18px 6px 0 12px; }
.ds-hand__name[data-small] > span { width: 100%; font-size: 11px; line-height: 16px; }
.ds-hand__canvas { position: absolute; inset-block: 0; }
.ds-hand__wires { position: absolute; inset: 0; }
.ds-hand__wires:dir(rtl) { transform: scaleX(-1); }
.ds-hand__wires .ds-wire > path:first-child { transition: none; }
.ds-hand__box { position: absolute; }
.ds-hand__box > .ds-node { height: 100%; padding: 6px 10px; }
.ds-hand__box > .ds-node[data-status="waiting"] .ds-node__line { color: var(--ds-warning); }
.ds-hand__mark { all: unset; position: absolute; display: grid; place-items: center; color: var(--ds-muted); cursor: pointer; }
.ds-hand__mark > * { grid-area: 1 / 1; }
.ds-hand__mark > i { box-sizing: border-box; border-radius: 50%; background: var(--ds-surface); border: 1.5px solid var(--ds-border-strong); }
.ds-hand__mark[data-shape="diamond"] > i { width: 26px !important; height: 26px !important; border-radius: 5px; transform: rotate(45deg); border-width: 1px; box-shadow: 0 1px 2px var(--ds-subtle-strong); }
.ds-hand__mark[data-status="done"][data-shape="circle"] > i { border-color: var(--ds-muted); }
.ds-hand__mark[data-status="waiting"] > i { border-color: var(--ds-orange); background: color-mix(in srgb, var(--ds-orange) 14%, var(--ds-surface)); }
.ds-hand__mark[data-status="failed"] > i { border-color: var(--ds-red); }
.ds-hand__mark > .ds-glyph { position: relative; }
.ds-hand__mark > span { position: absolute; top: 45px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; }
.ds-hand__mark:not([data-status="queued"], [data-status="skipped"], [data-status="stopped"]) > span { color: var(--ds-ink); }
.ds-hand__mark:is(:hover, [aria-expanded="true"]) > i { background: linear-gradient(var(--ds-subtle-strong), var(--ds-subtle-strong)), var(--ds-surface); }
.ds-hand__mark:focus-visible > i { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-hand__who { display: flex; align-items: center; gap: 6px; }
.ds-hand__text { margin: 0; overflow-wrap: anywhere; }
.ds-hand__text[data-wrong] { color: var(--ds-danger); }
.ds-hand__text + .ds-hand__text { margin-top: 6px; }
.ds-hand__acts { display: flex; gap: 6px; margin-top: 12px; }
.ds-hand__empty { margin: 0; padding: 20px 16px 24px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
`;
