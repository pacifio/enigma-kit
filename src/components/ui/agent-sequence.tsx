"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { agentColor, AgentMark, Announce, cx, formatClock, formatDuration, isLive, NodeDetails, plural, StatusGlyph, StatusTag, Style, unionLength, useAction, useFollow, useSize, Wire, WireLayer, useRowWindow, type Agent, type AgentMessage, type Fact, type RunStatus } from "@/kernel";
import { Button } from "./button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Agent Sequence – who said what to whom in a run, message by message, with a line for everybody who takes part.
 * Built for this kit from specs/components/agent-sequence.md.
 *
 * Order counts here, not time: every message is one row, and the clock stands in the gutter. What was hard is to know
 * who is at work. A question opens a bar on the line of whoever got it, and only its own answer closes that bar, no
 * matter how many others come in between. Who hands work over passes the open question on with it. All of that is
 * worked out once for the whole run, so a row knows how it looks without the rows that aren't drawn.
 */

export type SeqParticipant = Agent & {
  /** An agent unless you say so. A person gets the full mark in ink */
  kind?: "agent" | "person" | "tool";
  /** Instead of the mark, 16px */
  logo?: ReactNode;
};

/** Messages of a run fit in as they are. `kind` left out is a call that waits for an answer; "share" doesn't wait for one */
export type SeqMessage = Pick<AgentMessage, "id" | "from" | "to" | "text"> & Partial<Pick<AgentMessage, "kind" | "at" | "replyTo">> & {
  /** "waiting" needs a person, until its answer is there */
  status?: "failed" | "waiting";
  /** Messages next to each other with the same one stand in a box with this name, such as "par" or "retry" */
  frame?: string;
  /** For the card: the arguments of a call, a result, an error */
  detail?: string;
};

export type AgentSequenceProps = {
  /** Left to right */
  participants: SeqParticipant[];
  /** In the order they were sent. Those from or to somebody who isn't a participant are left out */
  messages: SeqMessage[];
  /** What `at` is counted from. With 0 it is already the time since the run began */
  startedAt?: number;
  /** Of the run. While it goes on, open bars run to the end and the view follows the newest message */
  status?: RunStatus;
  /** Px. Longer runs scroll inside */
  maxHeight?: number;
  /** The answer to a message that waits. Return a promise and the card waits for it; if it rejects, the reason is shown */
  onApprove?: (message: SeqMessage) => void | Promise<unknown>;
  onReject?: (message: SeqMessage) => void | Promise<unknown>;
  /** Shows Open in the card of a message */
  onOpen?: (message: SeqMessage) => void;
  loading?: boolean;
  title?: string;
  className?: string;
};

/* ---------- Who waits for whom ---------- */

/** Somebody at work on one question. `to` is open while the answer is missing. Bars of one line that overlap have different depths */
export type SeqBar = { id: string; who: string; from: number; to?: number; depth: number };
export type SeqFrame = { id: string; name: string; from: number; to: number; who: string[] };
export type Sequence = {
  rows: SeqMessage[];
  bars: SeqBar[];
  frames: SeqFrame[];
  /** Both ways between a question and its answer */
  answerOf: Map<string, SeqMessage>;
  callOf: Map<string, SeqMessage>;
  /** Questions somebody works on right now, without having asked anybody else in turn */
  active: Set<string>;
};

/** Reads the messages once. `live` leaves bars without an answer open; otherwise they end where that participant was last seen */
export function readSequence(participants: Pick<SeqParticipant, "id">[], all: SeqMessage[], live = false): Sequence {
  const known = new Set(participants.map((p) => p.id));
  const seen = new Set<string>();
  const rows = all.filter((m) => known.has(m.from) && known.has(m.to) && !seen.has(m.id) && seen.add(m.id));
  type Open = { bar: SeqBar; by: string; calls: string[] };
  const stacks = new Map<string, Open[]>(participants.map((p) => [p.id, []]));
  const calls = new Map<string, SeqMessage>();
  const last = new Map<string, number>();
  const [answerOf, callOf] = [new Map<string, SeqMessage>(), new Map<string, SeqMessage>()];
  const bars: SeqBar[] = [];
  const frames: SeqFrame[] = [];

  const shut = (open: Open, row: number) => {
    open.bar.to = row;
    const stack = stacks.get(open.bar.who)!;
    stack.splice(stack.indexOf(open), 1);
  };
  rows.forEach((m, row) => {
    last.set(m.from, row);
    last.set(m.to, row);
    const mine = stacks.get(m.from)!;
    if (m.kind === "reply") {
      // Without a replyTo it is the latest question from the one it goes to
      const open = m.replyTo !== undefined ? [...stacks.values()].flat().find((o) => o.calls.includes(m.replyTo!)) : mine.findLast((o) => o.by === m.to);
      const call = calls.get(m.replyTo ?? open?.calls[0] ?? "");
      if (call && !answerOf.has(call.id)) {
        answerOf.set(call.id, m);
        callOf.set(m.id, call);
      }
      if (open) shut(open, row);
    } else if (m.kind !== "share" && m.from !== m.to) {
      calls.set(m.id, m);
      // One that failed never got there, so nobody works on it
      if (m.status !== "failed") {
        const passed = m.kind === "handoff" ? mine[mine.length - 1] : undefined;
        if (passed) shut(passed, row);
        const theirs = stacks.get(m.to)!;
        let depth = 0;
        while (theirs.some((o) => o.bar.depth === depth)) depth++;
        const bar: SeqBar = { id: m.id, who: m.to, from: row, depth };
        bars.push(bar);
        theirs.push({ bar, by: passed?.by ?? m.from, calls: [...(passed?.calls ?? []), m.id] });
      }
    }
    const frame = frames[frames.length - 1];
    if (!m.frame) return;
    if (frame?.name === m.frame && frame.to === row - 1) {
      frame.to = row;
      frame.who = [...new Set([...frame.who, m.from, m.to])];
    } else frames.push({ id: m.id, name: m.frame, from: row, to: row, who: [...new Set([m.from, m.to])] });
  });

  const open = [...stacks.values()].flat();
  // Somebody who asked in turn waits; the one at the end of the chain works
  const active = new Set(live ? open.filter((o) => !open.some((x) => x.by === o.bar.who)).map((o) => o.bar.id) : []);
  if (!live) for (const o of open) o.bar.to = Math.max(o.bar.from, last.get(o.bar.who)!);
  return { rows, bars, frames, answerOf, callOf, active };
}

/* ---------- Where it goes ---------- */

const ROW = 40;
/** The line of a message, below its text */
const LINE = 28;
const HEAD = 40;
/** The first message keeps off the head, and open bars run on a little below the last one */
const PAD = 8;
const FOOT = 16;
const BAR = 6;
const STEP = 4;
const LOOP = 16;
/** A text may be this wide, also where the lines are closer together */
const TEXT = 148;
/** Up to here every row is drawn, so the browser's own search finds all of them */
const DRAW_ALL = 60;

/**
 * Which rows of a long list to draw, for rows that are placed absolutely. Like the kernel's useRowWindow, but with a
 * head of any height and drawing a part from `all` rows on
 */
const name = (m: SeqMessage, who: (id: string) => SeqParticipant, at: string, waits: boolean) =>
  [m.from === m.to ? `${who(m.from).name} to itself: ${m.text}` : `${who(m.from).name} to ${who(m.to).name}: ${m.text}`, m.kind === "reply" && "reply", m.status === "failed" ? "failed" : waits && "needs you", m.frame, at].filter(Boolean).join(", ");

export function AgentSequence({ participants, messages, startedAt = 0, status = "done", maxHeight = 520, onApprove, onReject, onOpen, loading, title = "Messages", className }: AgentSequenceProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const nowhere = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(box);
  const live = isLive(status);
  const [open, setOpen] = useState<{ message?: string; who?: string } | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [moves, setMoves] = useState(0);
  const { busy, error, run, clearError } = useAction<"approve" | "reject">(root, heading);

  const seq = useMemo(() => readSequence(participants, messages, live), [participants, messages, live]);
  const { rows, bars, frames, answerOf, callOf, active } = seq;
  const rowOf = useMemo(() => new Map(rows.map((m, i) => [m.id, i])), [rows]);
  const barsOf = useMemo(() => {
    const by = new Map<string, SeqBar[]>(participants.map((p) => [p.id, []]));
    for (const b of bars) by.get(b.who)!.push(b);
    return by;
  }, [bars, participants]);
  // The ones there from the start don't run in
  const [old] = useState(() => new Set(messages.map((m) => m.id)));

  const column = new Map(participants.map((p, i) => [p.id, i]));
  const agents = participants.filter((p) => (p.kind ?? "agent") === "agent");
  const who = (id: string) => participants[column.get(id)!];
  const working = new Set(bars.filter((b) => active.has(b.id) && rows[rowOf.get(b.id)!].status !== "waiting").map((b) => b.who));
  const waits = (m: SeqMessage) => m.status === "waiting" && live && !answerOf.has(m.id);
  const mark = (p: SeqParticipant) => p.logo ?? <AgentMark id={p.id} person={p.kind === "person"} color={p.kind === "tool" ? "var(--ds-muted)" : p.color ?? agentColor(Math.max(0, agents.indexOf(p)))} working={working.has(p.id)} />;
  const clock = (m: SeqMessage) => (typeof m.at === "number" && Number.isFinite(m.at) ? formatClock(m.at - startedAt) : "");

  const narrow = width > 0 && width < 520;
  const times = rows.map(clock);
  const gutter = !rows.length || times.some(Boolean) ? (times.some((t) => t.length > 5) ? 68 : narrow ? 48 : 56) : 0;
  const col = Math.max(narrow ? 84 : 100, ((width || 720) - gutter) / Math.max(1, participants.length));
  const wide = gutter + col * participants.length;
  const tall = PAD + rows.length * ROW + FOOT;
  const xOf = (id: string) => gutter + (column.get(id)! + 0.5) * col;
  /** Where a line meets the line of a participant: on the edge of the bars there */
  const edge = (id: string, row: number, after: boolean) => {
    const here = barsOf.get(id)!.filter((b) => b.from <= row && (b.to ?? Infinity) >= row);
    if (!here.length) return xOf(id);
    return xOf(id) + (after ? BAR / 2 + Math.max(...here.map((b) => b.depth)) * STEP : -BAR / 2);
  };

  const stop = at !== null && rowOf.has(at) ? at : (live ? rows[rows.length - 1] : rows[0])?.id;
  const view = useRowWindow(box, rows.length, ROW, [stop, open?.message].flatMap((id) => rowOf.get(id ?? "") ?? []), { top: HEAD, all: DRAW_ALL, spare: 4 });
  const drawn = view.slots.filter((s): s is number => typeof s === "number");
  const [from, to] = [drawn[0] ?? 0, drawn[drawn.length - 1] ?? 0];
  const { following, unseen, jump } = useFollow(live ? box : nowhere, rows.length);

  // After the row is there: it may have been outside of the window. The browser scrolls it into sight, clear of the head
  useEffect(() => { if (moves) box.current?.querySelector<HTMLElement>(`[data-message="${CSS.escape(at!)}"]`)?.focus(); }, [moves]); // eslint-disable-line react-hooks/exhaustive-deps
  function onKeyDown(e: KeyboardEvent, row: number) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const next = { ArrowDown: row + 1, ArrowUp: row - 1, Home: 0, End: rows.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    if (!rows[next]) return;
    setAt(rows[next].id);
    setMoves((n) => n + 1);
  }
  function onScroll() {
    view.onScroll();
    // A card whose message has left the view would point at nothing
    const [row, el] = [rowOf.get(open?.message ?? ""), box.current];
    if (row === undefined || !el) return;
    const y = PAD + row * ROW + LINE;
    if (y < el.scrollTop || y > el.scrollTop + el.clientHeight - HEAD) setOpen(null);
  }
  const toggle = (next: { message?: string; who?: string }, el: HTMLElement) => {
    anchor.current = el;
    clearError();
    setOpen(open?.message === next.message && open?.who === next.who ? null : next);
  };

  const place = (m: SeqMessage, row: number) => {
    const [a, b] = [xOf(m.from), xOf(m.to)];
    if (m.from === m.to) {
      // On the last line there is no room to the right
      const back = column.get(m.from) === participants.length - 1 && participants.length > 1;
      const x = edge(m.from, row, !back);
      const way = back ? -1 : 1;
      const top = LINE - 16;
      const turn = x + LOOP * way;
      return { back, d: `M${x} ${top}H${turn - 6 * way}Q${turn} ${top} ${turn} ${top + 6}V${LINE - 6}Q${turn} ${LINE} ${turn - 6 * way} ${LINE}H${x}`, end: x, way: -way, left: back ? turn - 6 - TEXT : turn + 6, width: TEXT, loop: [Math.min(x, turn), Math.max(x, turn)] };
    }
    const way = b > a ? 1 : -1;
    const [start, end] = [edge(m.from, row, way > 0), edge(m.to, row, way < 0)];
    const stops = m.status === "failed" ? end - 10 * way : end;
    const w = Math.max(Math.abs(end - start) - 16, TEXT);
    // Off the name of its frame
    const frame = m.frame ? frames.find((f) => f.from <= row && f.to >= row) : undefined;
    const low = frame ? Math.min(...frame.who.map(xOf)) - 8 : gutter + 4;
    return { back: false, d: `M${start} ${LINE}H${stops}`, end: stops, way, left: Math.max(low, Math.min((start + end) / 2 - w / 2, wide - w - 4)), width: w, loop: [Math.min(start, end), Math.max(start, end)] };
  };

  const picked = open?.message !== undefined ? rows[rowOf.get(open.message) ?? -1] : undefined;
  const person = open?.who !== undefined ? who(open.who) : undefined;
  const focus = near ?? open?.message ?? null;
  const lit = new Set([focus, focus && answerOf.get(focus)?.id, focus && callOf.get(focus)?.id]);
  const waiting = rows.filter(waits).length;
  const failed = rows.filter((m) => m.status === "failed").length;
  const facts: [string, ReactNode][] = [];
  if (picked) {
    const [answer, call] = [answerOf.get(picked.id), callOf.get(picked.id)];
    const between = (a: SeqMessage, b: SeqMessage) => (clock(a) && clock(b) ? formatDuration(b.at! - a.at!) : "");
    facts.push(["Sent at", clock(picked)], ["Answer", answer?.text], ["After", answer && between(picked, answer)], ["Answers", call?.text], ["Took", call && between(call, picked)], ["Part of", picked.frame]);
  } else if (person) {
    const count = (f: (m: SeqMessage) => boolean) => rows.filter(f).length;
    const time = (row: number) => (typeof rows[row]?.at === "number" ? rows[row].at! : NaN);
    const busyFor = unionLength(barsOf.get(person.id)!.map((b): [number, number] => [time(b.from), time(b.to ?? rows.length - 1)]).filter(([a, b]) => b >= a));
    facts.push(["Model", person.model], ["Sent", plural(count((m) => m.from === person.id), "message")], ["Received", plural(count((m) => m.to === person.id && m.from !== person.id), "message")], ["Busy for", busyFor > 0 && formatDuration(busyFor)]);
  }
  const asks = picked && waits(picked);
  const answer = (kind: "approve" | "reject") => void run(kind, () => (kind === "approve" ? onApprove : onReject)?.(picked!), { done: () => setOpen(null), fallback: "Your answer didn't arrive. The run still waits." });
  const newest = rows[rows.length - 1];

  return (
    <section ref={root} className={cx("ds-seq", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-sequence">{css}</Style>
      <header>
        <h3 ref={heading} tabIndex={-1}>{title}</h3>
        {rows.length > 0 && <StatusTag status={waiting ? "waiting" : status} label={waiting > 1 ? `${waiting} need you` : undefined} />}
        {rows.length > 0 && <span><i>{plural(rows.length, "message")}{failed > 0 && ", "}</i>{failed > 0 && `${failed} failed`}</span>}
      </header>
      {loading && !rows.length ? <Wait /> : !rows.length ? (
        <p className="ds-seq__empty">No messages yet. They show up here in the order in which they are sent.</p>
      ) : (
        <div className="ds-seq__view">
          <div ref={box} className="ds-seq__scroll" onScroll={onScroll} style={{ maxHeight, scrollPadding: `${HEAD + 8}px 12px 8px ${gutter + 12}px` }}>
            <div className="ds-seq__in" style={{ width: wide }}>
              <div className="ds-seq__head" style={{ height: HEAD }} role="group" aria-label="Participants">
                <i style={{ width: gutter }} />
                {participants.map((p) => (
                  <span key={p.id} style={{ width: col }}>
                    <button type="button" className="ds-seq__who" title={p.name} aria-label={[p.name, p.role, working.has(p.id) && "working"].filter(Boolean).join(", ")} aria-haspopup="dialog" aria-expanded={open?.who === p.id} onClick={(e) => toggle({ who: p.id }, e.currentTarget)}>{mark(p)}<b>{p.name}</b></button>
                  </span>
                ))}
              </div>
              <div className="ds-seq__body" style={{ height: tall }}>
                <div className="ds-seq__under" aria-hidden="true">
                  {participants.map((p) => <i key={p.id} className="ds-seq__life" style={{ insetInlineStart: xOf(p.id) }} />)}
                  {frames.filter((f) => f.to >= from && f.from <= to).map((f) => {
                    const side = Math.min(48, col / 2 - 4);
                    const [a, b] = [Math.min(...f.who.map(xOf)) - side, Math.max(...f.who.map(xOf)) + side];
                    return <div key={f.id} className="ds-seq__frame" style={{ insetInlineStart: a, width: b - a, top: PAD + f.from * ROW - 1, height: (f.to - f.from + 1) * ROW }}><span style={{ maxWidth: side - 6 }} title={f.name}>{f.name}</span></div>;
                  })}
                  {bars.filter((b) => (b.to ?? Infinity) >= from && b.from <= to).map((b) => {
                    const top = PAD + b.from * ROW + LINE - 4;
                    const p = who(b.who);
                    const color = p.kind === "tool" ? "var(--ds-muted)" : p.kind === "person" ? "var(--ds-ink)" : p.color ?? agentColor(Math.max(0, agents.indexOf(p)));
                    return <i key={b.id} className="ds-seq__bar" data-bar={b.id} data-open={b.to === undefined || undefined} style={{ color, insetInlineStart: xOf(b.who) - BAR / 2 + b.depth * STEP, top, height: b.to === undefined ? tall - top : (b.to - b.from) * ROW + 8 }} />;
                  })}
                  <div className="ds-seq__wires">
                    <WireLayer width={wide} height={tall}>
                      {drawn.map((row) => {
                        const m = rows[row];
                        const p = place(m, row);
                        const look = { color: m.status === "failed" ? "var(--ds-red)" : waits(m) ? "var(--ds-orange)" : active.has(m.id) ? "var(--ds-wire-active)" : lit.has(m.id) ? "var(--ds-ink)" : "var(--ds-placeholder)" };
                        const tip = m.status === "failed" ? `M${p.end - 3} ${LINE - 3}l6 6m0 -6l-6 6` : `M${p.end - 5 * p.way} ${LINE - 4}L${p.end - 0.5 * p.way} ${LINE}L${p.end - 5 * p.way} ${LINE + 4}`;
                        return (
                          <g key={m.id} transform={`translate(0 ${PAD + row * ROW})`}>
                            <Wire d={p.d} dashed={m.kind === "reply"} light={!old.has(m.id) && row >= rows.length - 3} lightKey={m.id} {...look} />
                            <Wire d={tip} {...look} width={1.5} />
                          </g>
                        );
                      })}
                    </WireLayer>
                  </div>
                </div>
                <ol aria-label="Messages">
                  {drawn.map((row) => {
                    const m = rows[row];
                    const p = place(m, row);
                    const left = Math.min(p.left, p.loop[0]) - 4;
                    const right = Math.max(p.left + p.width, p.loop[1]) + 4;
                    return (
                      <li key={m.id} style={{ top: PAD + row * ROW, height: ROW }} aria-posinset={row + 1} aria-setsize={rows.length} data-new={(!old.has(m.id) && row >= rows.length - 3) || undefined}>
                        {gutter > 0 && <span className="ds-seq__time" style={{ width: gutter }} aria-hidden="true">{times[row]}</span>}
                        <button
                          type="button" className="ds-seq__message" data-message={m.id} data-status={m.status === "failed" ? "failed" : waits(m) ? "waiting" : undefined} data-reply={m.kind === "reply" || undefined} data-self={m.from === m.to ? (p.back ? "back" : "") : undefined}
                          style={{ insetInlineStart: left, width: right - left }} title={m.text} tabIndex={m.id === stop ? 0 : -1} aria-label={name(m, who, times[row], waits(m))} aria-haspopup="dialog" aria-expanded={open?.message === m.id}
                          onFocus={() => setAt(m.id)} onKeyDown={(e) => onKeyDown(e, row)} onPointerEnter={() => setNear(m.id)} onPointerLeave={() => setNear(null)} onClick={(e) => toggle({ message: m.id }, e.currentTarget)}
                        >
                          <span style={{ marginInlineStart: p.left - left, width: p.width }}>{m.text && <span>{(m.status === "failed" || waits(m)) && <StatusGlyph status={m.status!} size={12} />}<b>{m.text}</b></span>}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          </div>
          {live && !following && <Button size="sm" variant="secondary" className="ds-seq__jump" onClick={() => { jump(); setAt(newest.id); setMoves((n) => n + 1); }}>{unseen ? `${unseen} new` : "Newest"}</Button>}
        </div>
      )}
      <NodeDetails
        title={picked?.text || person?.name || "Message"} open={!!(picked || person)} onClose={() => setOpen(null)} anchor={anchor}
        rows={facts.filter(([, v]) => v).map(([label, value]): Fact => ({ label, value }))}
        note={picked ? <span className="ds-seq__note">{mark(who(picked.from))}{who(picked.from).name}{picked.from !== picked.to && <> to {mark(who(picked.to))}{who(picked.to).name}</>}{(picked.status === "failed" || asks) && <StatusTag status={picked.status!} />}</span> : person?.role}
      >
        {picked?.detail && <p className="ds-seq__detail" data-wrong={picked.status === "failed" || undefined}>{picked.detail}</p>}
        {error && <p className="ds-seq__detail" data-wrong="" role="alert">{error.text}</p>}
        {picked && ((asks && (onApprove || onReject)) || onOpen) && (
          <div className="ds-seq__acts">
            {asks && onApprove && <Button size="sm" loading={busy === "approve"} disabled={busy === "reject"} onClick={() => answer("approve")}>Approve</Button>}
            {asks && onReject && <Button size="sm" variant="secondary" loading={busy === "reject"} disabled={busy === "approve"} onClick={() => answer("reject")}>Reject</Button>}
            {onOpen && <Button size="sm" variant={asks ? "ghost" : "secondary"} onClick={() => onOpen(picked)}>Open</Button>}
          </div>
        )}
      </NodeDetails>
      <Announce>{newest && !loading ? name(newest, who, "", waits(newest)) : ""}</Announce>
    </section>
  );
}

const Wait = () => (
  <Loading label="Loading the messages" style={{ display: "block" }}>
    <div className="ds-seq__wait">
      {[56, 72, 48].map((w) => <span key={w}><Skeleton width={16} height={16} radius={4} /><Skeleton line="20px" width={w} height={10} /></span>)}
      {[[17, 33], [50, 33], [50, 33], [17, 33]].map(([x, w], i) => <Skeleton key={i} width={`${w}%`} height={10} radius={5} style={{ position: "absolute", insetInlineStart: `${x}%`, top: HEAD + PAD + i * ROW + 15 }} />)}
    </div>
  </Loading>
);

const css = `
.ds-seq { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-seq header { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-seq h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-seq h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-seq header > :not(h3) { flex: none; }
.ds-seq header > :last-child:not(h3) { margin-inline-start: auto; font-size: 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-seq__view { position: relative; }
.ds-seq__scroll { overflow: auto; overscroll-behavior-x: contain; scrollbar-width: thin; scrollbar-color: var(--ds-border-strong) transparent; }
.ds-seq__in { position: relative; }
/* Stays while the messages scroll by under it */
.ds-seq__head { position: sticky; z-index: 3; top: 0; box-sizing: border-box; display: flex; background: var(--ds-surface); border-bottom: 0.5px solid var(--ds-border); }
.ds-seq__head > i { position: sticky; z-index: 1; inset-inline-start: 0; flex: none; background: var(--ds-surface); }
.ds-seq__head > span { box-sizing: border-box; flex: none; display: flex; align-items: center; justify-content: center; min-width: 0; padding-inline: 4px; }
.ds-seq__who { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 6px; max-width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); font-size: 12px; line-height: 16px; cursor: pointer; }
.ds-seq__who b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.ds-seq__who:is(:hover, [aria-expanded="true"]) { background: var(--ds-subtle-strong); }
.ds-seq :is(.ds-seq__who, .ds-seq__message):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-seq__body { position: relative; }
.ds-seq__under, .ds-seq__wires { position: absolute; inset: 0; pointer-events: none; }
/* The bars jump when the columns get wider, so the arrows have to as well */
.ds-seq__wires .ds-wire > path:first-child { transition: none; }
.ds-seq__wires:dir(rtl) { transform: scaleX(-1); }
.ds-seq__life { position: absolute; inset-block: 0; width: 1px; margin-inline-start: -0.5px; background: var(--ds-border); }
.ds-seq__bar { position: absolute; box-sizing: border-box; width: ${BAR}px; border: 1px solid color-mix(in srgb, currentColor 50%, var(--ds-surface)); border-radius: 3px; background: color-mix(in srgb, currentColor 20%, var(--ds-surface)); }
/* Still going on: it has no end yet */
.ds-seq__bar[data-open] { mask-image: linear-gradient(to top, transparent, var(--ds-surface) 24px); }
.ds-seq__frame { position: absolute; box-sizing: border-box; border: 1px solid var(--ds-border-strong); border-radius: var(--ds-radius); }
.ds-seq__frame > span { position: absolute; top: 0; inset-inline-start: 0; box-sizing: border-box; padding: 0 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-start-start-radius: 7px; border-end-end-radius: 6px; background: var(--ds-subtle-strong-solid); font-size: 11px; line-height: 16px; color: var(--ds-muted); }
.ds-seq ol { position: absolute; inset: 0; margin: 0; padding: 0; list-style: none; }
.ds-seq li { position: absolute; inset-inline: 0; pointer-events: none; }
.ds-seq li[data-new] { animation: ds-seq-in var(--ds-dur-4) var(--ds-ease); }
@keyframes ds-seq-in { from { opacity: 0; } }
.ds-seq__time { position: sticky; z-index: 1; inset-inline-start: 0; box-sizing: border-box; display: block; height: 100%; padding: ${LINE - 8}px 8px 0 0; padding-inline: 0 8px; background: var(--ds-surface); font-size: 11px; line-height: 16px; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-seq__message { all: unset; position: absolute; top: 2px; box-sizing: border-box; display: flex; align-items: flex-start; height: 36px; border-radius: var(--ds-radius); cursor: pointer; pointer-events: auto; --tint: transparent; background: var(--tint); }
.ds-seq__message:is(:hover, [aria-expanded="true"]) { --tint: var(--ds-subtle-strong); }
.ds-seq__message > span { flex: none; display: flex; justify-content: center; padding-top: 4px; }
.ds-seq__message[data-self] > span { justify-content: flex-start; padding-top: 10px; }
.ds-seq__message[data-self="back"] > span { justify-content: flex-end; }
/* Solid, so that the lines it crosses don't run through the words */
.ds-seq__message > span > span { display: flex; align-items: center; gap: 4px; min-width: 0; padding: 0 4px; border-radius: 4px; background: var(--ds-surface); font-size: 12px; line-height: 16px; }
.ds-seq__message:is(:hover, [aria-expanded="true"]) > span > span { background: var(--ds-subtle-strong-solid); }
.ds-seq__message b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 400; }
.ds-seq__message[data-reply] b { color: var(--ds-muted); }
.ds-seq__message[data-status="failed"] b { color: var(--ds-danger); }
.ds-seq__message[data-status="waiting"] b { color: var(--ds-warning); }
.ds-seq .ds-seq__jump { position: absolute; bottom: 8px; left: 50%; z-index: 4; transform: translateX(-50%); background: var(--ds-overlay); font-variant-numeric: tabular-nums; }
.ds-seq__note { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
.ds-seq__detail { margin: 0; overflow-wrap: anywhere; }
.ds-seq__detail[data-wrong] { color: var(--ds-danger); }
.ds-seq__detail + .ds-seq__detail { margin-top: 6px; }
.ds-seq__acts { display: flex; gap: 6px; margin-top: 12px; }
.ds-seq__empty { margin: 0; padding: 20px 16px 24px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-seq__wait { position: relative; height: ${HEAD + PAD + 4 * ROW + FOOT}px; }
.ds-seq__wait > span { position: relative; float: inline-start; display: flex; align-items: center; justify-content: center; gap: 6px; width: 33.3%; height: ${HEAD}px; }
.ds-seq header i { font-style: normal; }
@container (max-width: 519px) { .ds-seq header i { display: none; } }
@media (prefers-reduced-motion: reduce) { .ds-seq li[data-new] { animation: none; } }
`;
