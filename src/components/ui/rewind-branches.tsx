"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { Announce, axisSpan, cx, formatClock, formatCost, formatCount, formatDuration, Hidden, isLive, isOver, lanePlaces, linear, pickLanes, plural, spansAt, STATUS, StatusTag, stretch, Style, TimeBar, TimeCard, TimeLanes, TimeMore, TimeNow, TimeSpot, TimeTicks, timeTicks, TimeWait, useControllable, useNow, usePlayhead, useReducedMotion, useRoving, useSize, type RunStatus, type Span, type TimeLane } from "@/kernel";
import { pathTo } from "./agent-checkpoints";
import { IconButton } from "./icon-button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Rewind Branches – a run that went back to a checkpoint and tried again, one row per attempt.
 * Built for this kit from specs/components/rewind-branches.md, on the lanes shared with blocked-on-you.
 *
 * Attempts happen one after the other, but a retry has to stand under the checkpoint it came from. So the axis isn't
 * the time of day. It is how far along the work was: each retry is moved back to its checkpoint, and everything that
 * hangs on it moves along. The caller gives the times as they happened. What counts is the way from the first attempt
 * to the last one. Whatever lies off it was thrown away, and stays as a dashed outline.
 */

export type RewindAttempt = {
  id: string;
  name: string;
  /** The attempt it went back into. An earlier one in the list. Left out: it began from nothing */
  parentId?: string;
  /** The checkpoint it went back to, in that attempt or one before it. Left out: it started that attempt over */
  checkpointId?: string;
  /** Ms since the run started, as it really happened. So a retry begins later than what it replaces ended */
  steps: Omit<Span, "agentId">[];
  /** Where the run was saved, on the same clock */
  checkpoints?: { id: string; title: string; at: number }[];
  /** How it ended, in a few words: "12 tests fail" */
  result?: { ok: boolean; label: string };
};

export type RewindBranchesProps = {
  title: string;
  /** In the order they ran. The last one that began is the one that counts */
  attempts: RewindAttempt[];
  /** Epoch ms. Needed while a step runs and there is no `now` */
  startedAt?: number;
  /** Ms since the run started. What comes later isn't drawn, also in a finished run. Left out: the clock, or the end */
  now?: number;
  /** The step whose card is open */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Shows Open in the card of a step */
  onOpen?: (step: RewindAttempt["steps"][number], attempt: RewindAttempt) => void;
  /** Attempts before the rest folds away. The first, the last with the one it came from, and one that worked are always there */
  limit?: number;
  loading?: boolean;
  /** Stands under the lanes */
  controls?: ReactNode;
  className?: string;
};

type Step = { span: Span; /** Ms along the work */ start: number; end: number; goesOn: boolean; /** Thrown away */ lost: boolean };
export type RewindRow = {
  attempt: RewindAttempt;
  /** Ms to add to a real time to get its place on the axis */
  shift: number;
  /** Where its line comes from. `row` is the attempt that has the checkpoint */
  from?: { row: string; at: number; title?: string };
  start: number;
  end: number;
  steps: Step[];
  saves: { id: string; title: string; at: number; lost: boolean }[];
  /** From here on it was thrown away. -Infinity: all of it */
  cut: number;
  verdict?: { status: RunStatus; label: string };
  begun: boolean;
};

const NEVER = Infinity;
/** One row per attempt, with every retry moved under its checkpoint. The rows and the places don't depend on `now` */
export function rewindRows(attempts: RewindAttempt[], now: number): RewindRow[] {
  const firstOf = (a: RewindAttempt) => a.steps.reduce((m, s) => Math.min(m, s.start), NEVER);
  const rows = new Map<string, RewindRow>();
  attempts.forEach((attempt, i) => {
    if (rows.has(attempt.id)) return;
    const first = firstOf(attempt);
    // The checkpoint may be from before its parent forked off. Only earlier attempts are looked at, so no circle can form
    const parent = attempt.parentId === undefined ? undefined : rows.get(attempt.parentId);
    let from: RewindRow["from"];
    for (let r = parent; r && attempt.checkpointId !== undefined && !from; r = r.from && rows.get(r.from.row)) {
      const save = r.attempt.checkpoints?.find((c) => c.id === attempt.checkpointId);
      if (save) from = { row: r.attempt.id, at: save.at + r.shift, title: save.title };
    }
    if (parent && !from) from = { row: parent.attempt.id, at: parent.start };
    const start = from?.at ?? 0;
    const shift = first === NEVER ? 0 : i === 0 && !from ? 0 : start - first;
    const steps = spansAt(attempt.steps.map((s) => ({ ...s, agentId: "" })), now).sort((a, b) => a.start - b.start).map((span): Step => {
      const goesOn = span.end === undefined && !isOver(span.status);
      return { span, start: span.start + shift, end: Math.max(span.start, goesOn ? now : span.end ?? span.start) + shift, goesOn, lost: false };
    });
    rows.set(attempt.id, {
      attempt, shift, from, start: first === NEVER ? start : first + shift, end: steps.reduce((m, s) => Math.max(m, s.end), first === NEVER ? start : first + shift), steps, cut: NEVER, begun: first <= now,
      saves: (attempt.checkpoints ?? []).filter((c) => c.at <= now).map((c) => ({ ...c, at: c.at + shift, lost: false })),
    });
  });
  const out = [...rows.values()];

  // What counts: from the last attempt that began back to the first, each up to the checkpoint the next one left it at
  const head = out.reduce<RewindRow | undefined>((m, r) => (r.begun ? r : m), undefined);
  const way = pathTo(out.map((r) => ({ id: r.attempt.id, parentId: r.from?.row, title: "", at: 0 })), head?.attempt.id);
  for (const r of out) r.cut = way.includes(r.attempt.id) ? NEVER : -NEVER;
  for (const id of way) {
    const from = rows.get(id)!.from;
    if (from) rows.get(from.row)!.cut = from.at;
  }
  for (const r of out) {
    r.steps.forEach((s) => (s.lost = s.start >= r.cut));
    // The one it went back to counts. Those after it are gone
    r.saves.forEach((s) => (s.lost = s.at > r.cut));
    const all = r.attempt.steps;
    const over = r.begun && r.steps.length === all.filter((s) => s.status !== "queued" && s.status !== "skipped").length && !r.steps.some((s) => s.goesOn);
    if (!over) continue;
    const bad = r.steps.some((s) => s === r.steps[r.steps.length - 1] && s.span.status === "failed");
    const { result } = r.attempt;
    r.verdict = result ? { status: result.ok ? "done" : "failed", label: result.label } : bad ? { status: "failed", label: STATUS.failed.label } : r === head ? { status: "done", label: STATUS.done.label } : { status: "stopped", label: STATUS.stopped.label };
  }
  return out;
}

const COLOR: Partial<Record<RunStatus, string>> = { running: "var(--ds-accent)", waiting: "var(--ds-orange)", failed: "var(--ds-red)" };
/** Px a verdict takes. It is cut off at 45% of the field */
const roomOf = (label: string, px: number) => Math.min(label.length * 6.4 + 34, px * 0.45);

export function RewindBranches({ title, attempts, startedAt = 0, now: nowProp, openId: openProp, defaultOpenId = null, onOpenChange, onOpen, limit = 8, loading, controls, className }: RewindBranchesProps) {
  const field = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const { width } = useSize(field);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  const [near, setNear] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);

  const live = attempts.some((a) => a.steps.some((s) => s.end === undefined && isLive(s.status)));
  const wall = useNow(live, 1000, nowProp === undefined ? undefined : 0);
  const full = lengthOf(attempts);
  const now = Math.max(0, nowProp ?? (live ? wall - startedAt : full));

  const all = rewindRows(attempts, now);
  const byId = new Map(all.map((r) => [r.attempt.id, r]));
  const head = all.reduce<RewindRow | undefined>((m, r) => (r.begun ? r : m), undefined);
  // The axis is measured on the whole run, or it would move while it is played
  const px = width || 500;
  const ends = rewindRows(attempts, Math.max(full, now));
  const need = ends.reduce((m, r) => Math.max(m, r.end * (px / Math.max(px / 2, px - (r.verdict ? roomOf(r.verdict.label, px) + 10 : 0)))), 0);
  const axis = live ? axisSpan(need) : Math.max(1, need);
  const x = linear([0, axis], [0, 100]);

  const shown = whole ? all : pickLanes(all, limit, (r) => r === all[0] || r === head || r.attempt.id === head?.from?.row || r.attempt.result?.ok === true || r.steps.some((s) => s.goesOn));
  const names = shown.map((r): TimeLane => ({
    id: r.attempt.id,
    label: (
      <div className="ds-rewind__who" data-off={!r.begun || r.cut === -Infinity || undefined}>
        <span title={r.attempt.name}>{r.attempt.name}</span>
        <small title={r.from?.title}>{r.from ? r.from.title ? `from ${r.from.title}` : "from the start" : ""}</small>
        <Hidden>{[!r.begun && "not begun", r.verdict?.label, r.begun && r.cut !== Infinity && (r.cut === -Infinity ? "thrown away" : "partly thrown away"), r.saves.length > 0 && `saved: ${r.saves.map((s) => s.title).join(", ")}`].filter(Boolean).map((t) => `, ${t}`)}</Hidden>
      </div>
    ),
  }));
  const places = lanePlaces(names);
  const items = shown.flatMap((r) => r.steps.map((s) => ({ ...s, row: r })));
  const keys = useRoving(items.length, { orientation: "both" });
  const picked = all.flatMap((r) => r.steps.map((s) => ({ ...s, row: r }))).find((s) => s.span.id === openId);

  /* The way that counts is blue. Pointing at an attempt shows the way that led to that one instead */
  const lit = near ?? picked?.row.attempt.id;
  const way = new Set<string>();
  for (let r = lit === undefined ? undefined : byId.get(lit); r && !way.has(r.attempt.id); r = r.from && byId.get(r.from.row)) way.add(r.attempt.id);

  const onWay = (r: RewindRow) => (lit === undefined ? r.cut !== -Infinity : way.has(r.attempt.id));

  const doing = head?.steps.find((s) => s.goesOn);
  const over = !!head?.verdict && now >= full && !live;
  const status: RunStatus = doing ? (doing.span.status === "waiting" ? "waiting" : "running") : over ? head.verdict!.status : "running";
  const lost = all.flatMap((r) => r.steps.filter((s) => s.lost));
  const wasted = lost.reduce((sum, s) => sum + s.end - s.start, 0);
  const tokens = lost.reduce((sum, s) => sum + (s.span.tokensIn || 0) + (s.span.tokensOut || 0), 0);
  const begun = all.filter((r) => r.begun).length;
  const step = picked?.span;

  return (
    <section className={cx("ds-rewind", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="rewind-branches">{css}</Style>
      <header>
        <h3 title={title}>{title}</h3>
        {!loading && head && <StatusTag status={status} />}
      </header>
      {loading && !all.length ? <><p className="ds-rewind__sum"><Skeleton line="20px" width={210} height={10} /></p><TimeWait label="Loading the attempts" head="Attempt" /></> : !head ? (
        <p className="ds-rewind__empty">Nothing has run yet. When the agent goes back to a checkpoint and tries again, the new attempt starts right under it.</p>
      ) : (
        <>
          <p className="ds-rewind__sum">
            {!over ? <><strong>{head.attempt.name}</strong>{head.from && (head.from.title ? <>, from <strong>{head.from.title}</strong></> : ", from the start")}</> : head.verdict!.status === "done" ? <>{begun > 1 ? "Worked on attempt" : "Worked the first time"}{begun > 1 && <strong> {begun}</strong>}</> : begun > 1 ? <><strong>{plural(begun, "attempt")}</strong>, and the last one didn’t work either</> : "The only attempt didn’t work"}
            {wasted > 0 && <>. <strong>{stretch(wasted)}</strong>{tokens > 0 && <> and <strong>{formatCount(tokens)} tokens</strong></>} thrown away</>}
          </p>
          <TimeLanes lanes={names} head="Attempt" field={field}>
            <TimeTicks ticks={timeTicks(axis, px)} place={x} label={axis < 5000 ? formatDuration : formatClock} />
            {!over && <TimeNow at={`${x(head.end)}%`} />}
            <div aria-hidden="true">
              {shown.map((r) => {
                const a = r.from && places.get(r.from.row);
                const b = places.get(r.attempt.id)!;
                return a && r.begun && <TimeSpot key={r.attempt.id} place={a} className="ds-rewind__fork" style={{ insetInlineStart: `${x(r.from!.at)}%`, "--d-lanes": b.lanes - a.lanes, "--d-rows": b.rows - a.rows } as CSSProperties}><i data-fork={r.attempt.id} data-on={onWay(r) || undefined} data-lost={r.cut === -Infinity || undefined} /></TimeSpot>;
              })}
            </div>
            {shown.map((r) => (
              <div key={r.attempt.id}>
                {r.begun && <TimeSpot place={places.get(r.attempt.id)!} className="ds-rewind__line" style={{ insetInlineStart: `${x(r.start)}%`, width: `${x(r.end) - x(r.start)}%` }}><i aria-hidden="true" data-lost={r.cut === -Infinity || undefined} /></TimeSpot>}
                <ul aria-label={r.attempt.name}>
                  {items.map((s, i) => {
                    if (s.row !== r) return null;
                    const { ref, ...item } = keys.item(i);
                    const { span } = s;
                    const wide = ((s.end - s.start) / axis) * px;
                    return (
                      <li key={span.id} data-lost={s.lost || undefined}>
                        <TimeBar
                          id={span.id} place={places.get(r.attempt.id)!} start={x(s.start)} end={x(s.end)} open={s.goesOn} hatched={span.status === "waiting"} color={s.lost && span.status !== "failed" ? "var(--ds-muted)" : COLOR[span.status] ?? "var(--ds-kind-agent)"} title={span.name}
                          name={[span.name, r.attempt.name, STATUS[span.status].label, stretch(s.end - s.start), s.lost && "thrown away"].filter(Boolean).join(", ")}
                          expanded={openId === span.id} onOpen={(el) => { anchor.current = el; setOpenId(openId === span.id ? null : span.id); }}
                          keys={{ ...item, ref, onFocus: () => { item.onFocus(); setNear(r.attempt.id); }, onBlur: () => setNear(null), onPointerEnter: () => setNear(r.attempt.id), onPointerLeave: () => setNear(null) }}
                        />
                        {wide >= 32 && <TimeSpot place={places.get(r.attempt.id)!} className="ds-rewind__what" style={{ insetInlineStart: `${x(s.start)}%`, width: `${x(s.end) - x(s.start)}%` }}><span aria-hidden="true" data-lost={s.lost || undefined}>{span.name}</span></TimeSpot>}
                      </li>
                    );
                  })}
                </ul>
                {r.saves.map((s) => <TimeSpot key={s.id} place={places.get(r.attempt.id)!} className="ds-rewind__save" style={{ insetInlineStart: `${x(s.at)}%` }}><i aria-hidden="true" data-save={s.id} data-lost={s.lost || undefined} data-on={all.some((o) => o.begun && onWay(o) && o.from?.row === r.attempt.id && o.from.at === s.at) || undefined} /></TimeSpot>)}
                {r.verdict && <TimeSpot place={places.get(r.attempt.id)!} className="ds-rewind__end" style={{ insetInlineStart: `${x(r.end)}%` }}><span title={r.verdict.label} data-verdict={r.verdict.status} style={{ maxWidth: roomOf(r.verdict.label, px) }} aria-hidden="true"><StatusTag status={r.verdict.status} label={r.verdict.label} /></span></TimeSpot>}
              </div>
            ))}
          </TimeLanes>
          {(shown.length < all.length || whole) && <TimeMore hidden={all.length - shown.length} what="attempt" onToggle={() => setWhole(!whole)} />}
          {controls}
        </>
      )}
      <TimeCard
        open={!!picked} anchor={anchor} onClose={() => setOpenId(null)} title={step?.name ?? ""} text={step?.detail} wrong={step?.error}
        who={picked && <>{picked.row.attempt.name}<StatusTag status={picked.span.status} /></>}
        facts={picked && step && [
          ["Started", formatClock(step.start)],
          [picked.goesOn ? "So far" : "Took", stretch(picked.end - picked.start)],
          ...(step.tokensIn || step.tokensOut ? [["Tokens", formatCount((step.tokensIn ?? 0) + (step.tokensOut ?? 0))] as [string, ReactNode]] : []),
          ...(step.cost ? [["Cost", formatCost(step.cost)] as [string, ReactNode]] : []),
          ...(picked.lost ? [["Thrown away", "The run went back to before it"] as [string, ReactNode]] : []),
        ]}
        onOpen={picked && onOpen ? () => onOpen(picked.row.attempt.steps.find((s) => s.id === picked.span.id)!, picked.row.attempt) : undefined}
      />
      <Announce>{loading || !head ? "" : over ? `${head.attempt.name}: ${head.verdict!.label}` : `${head.attempt.name}${head.from ? ` started from ${head.from.title ?? "the start"}` : " started"}`}</Announce>
    </section>
  );
}

/** Ms from the start of the run to the end of its last step */
const lengthOf = (attempts: RewindAttempt[]) => attempts.reduce((m, a) => a.steps.reduce((n, s) => (s.status === "queued" || s.status === "skipped" ? n : Math.max(n, s.start, s.end ?? 0)), m), 0);

/* ---------- Going through it again ---------- */

export type RewindBranchesReplayProps = Omit<RewindBranchesProps, "now" | "controls" | "startedAt"> & {
  /** Where the replay stands, ms since the run started */
  at?: number;
  /** Left out: the end, so that every result is there before anybody plays */
  defaultAt?: number;
  onAtChange?: (at: number) => void;
  /** How much faster than it really was */
  speed?: number;
  /** Starts by itself. Never with reduced motion */
  autoPlay?: boolean;
};

/** A finished run with a clock of its own. With reduced motion it doesn't play, and the slider is still there */
export function RewindBranchesReplay({ at, defaultAt, onAtChange, speed = 4, autoPlay, ...rest }: RewindBranchesReplayProps) {
  const still = useReducedMotion();
  const length = lengthOf(rest.attempts);
  const head = usePlayhead(length, { at, defaultAt: defaultAt ?? (autoPlay && !still ? 0 : length), onChange: onAtChange, speed, autoPlay: autoPlay && !still });
  return (
    <RewindBranches
      {...rest} now={head.at}
      controls={length > 0 && (
        <div className="ds-rewind__play">
          {!still && <><IconButton size="sm" icon={head.playing ? PauseIcon : PlayIcon} label={head.playing ? "Pause" : "Play"} onClick={head.toggle} /><span>{speed}× speed</span></>}
          <input type="range" aria-label="Time in the run" aria-valuetext={`${formatClock(head.at)} of ${formatClock(length)}`} min={0} max={length} step={Math.max(1, Math.round(length / 200))} value={head.at} style={{ "--played": head.at / length } as CSSProperties} onChange={(e) => head.seek(Number(e.target.value))} />
          <span>{formatClock(head.at)} of {formatClock(length)}</span>
        </div>
      )}
    />
  );
}

const css = `
.ds-rewind { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-rewind header { display: flex; align-items: center; gap: 8px; padding: 12px 16px 0; }
.ds-rewind h3 { min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-rewind header > :not(h3) { flex: none; }
.ds-rewind__sum { margin: 0; min-height: 20px; padding: 2px 16px 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-rewind__sum strong { font-weight: 500; color: var(--ds-ink); }
.ds-rewind__empty { margin: 0; padding: 18px 16px 24px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-rewind ul { list-style: none; margin: 0; padding: 0; }
.ds-rewind .ds-time__in.ds-time__in { --row: 48px; --bar: 10px; }
.ds-rewind .ds-time__names > li > .ds-rewind__who { flex: 1; min-width: 0; display: grid; padding-top: 2px; }
.ds-rewind__who > :is(span:first-child, small) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-rewind__who > small { font-size: 11px; line-height: 16px; }
.ds-rewind__who[data-off] > span:first-child { color: var(--ds-muted); }
/* Straight down from the checkpoint to the first step of the retry: both take their place from the same number */
.ds-rewind__fork, .ds-rewind__line, .ds-rewind__what, .ds-rewind__save, .ds-rewind__end { pointer-events: none; }
.ds-rewind__fork > i { position: absolute; top: calc(var(--bar, 8px) + 6px); inset-inline-start: -0.625px; height: calc(var(--d-lanes) * var(--lead, 0px) + var(--d-rows) * var(--row, 28px)); border-inline-start: 1.25px solid var(--ds-wire); }
.ds-rewind__fork > i[data-on] { border-color: var(--ds-wire-active); }
.ds-rewind__line > i { position: absolute; inset-inline: 0; top: calc(var(--bar, 8px) + 5.375px); border-top: 1.25px solid var(--ds-wire); }
.ds-rewind__fork > i[data-lost]:not([data-on]) { border-inline-start-style: dashed; }
.ds-rewind__line > i[data-lost] { border-top-style: dashed; }
/* Thrown away: only the outline is left */
.ds-rewind li[data-lost] .ds-time__bar::before { box-sizing: border-box; border: 1px dashed color-mix(in srgb, currentColor 70%, transparent); background: var(--ds-surface); box-shadow: none; }
.ds-rewind .ds-time li[data-lost] button.ds-time__bar:is(:hover, [aria-expanded="true"])::before { border-style: solid; box-shadow: none; }
.ds-rewind__what > span { position: absolute; top: calc(var(--bar, 8px) + 14px); inset-inline: 2px 4px; font-size: 11px; line-height: 16px; color: var(--ds-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-rewind__save > i { position: absolute; top: calc(var(--bar, 8px) + 2px); inset-inline-start: -4px; box-sizing: border-box; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--ds-muted); background: var(--ds-surface); }
.ds-rewind__save > i[data-lost] { border-color: var(--ds-placeholder); }
.ds-rewind__save > i[data-on] { border-color: var(--ds-accent); }
.ds-rewind__end > span { position: absolute; top: calc(var(--bar, 8px) - 3px); inset-inline-start: 8px; display: flex; background: var(--ds-surface); }
.ds-rewind__end > span > * { min-width: 0; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-rewind .ds-time__more { margin-top: 4px; }
.ds-rewind .ds-time__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-rewind__play { display: flex; align-items: center; gap: 8px; height: 36px; padding-inline: 10px 16px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-rewind__play > input { appearance: none; flex: 1; min-width: 0; height: 24px; margin: 0; padding: 0; cursor: pointer; background: linear-gradient(to right, var(--ds-accent) calc(var(--played) * 100%), var(--ds-subtle-strong-solid) 0) center / 100% 4px no-repeat; }
.ds-rewind__play > input:dir(rtl) { background-image: linear-gradient(to left, var(--ds-accent) calc(var(--played) * 100%), var(--ds-subtle-strong-solid) 0); }
.ds-rewind__play > input::-webkit-slider-runnable-track { height: 4px; background: none; }
.ds-rewind__play > input::-moz-range-track { height: 4px; background: none; }
.ds-rewind__play > input::-webkit-slider-thumb { appearance: none; box-sizing: border-box; width: 12px; height: 12px; margin-top: -4px; border-radius: 50%; border: 3px solid var(--ds-accent); background: var(--ds-surface); }
.ds-rewind__play > input::-moz-range-thumb { box-sizing: border-box; width: 12px; height: 12px; border: 3px solid var(--ds-accent); border-radius: 50%; background: var(--ds-surface); }
.ds-rewind__play > input:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; border-radius: 4px; }
@container (max-width: 520px) {
  .ds-rewind .ds-time__in.ds-time__in { --row: 24px; --lead: 28px; --bar: 4px; }
  .ds-rewind .ds-time__names > li > .ds-rewind__who { display: flex; align-items: baseline; gap: 6px; padding: 0; }
  .ds-rewind__who > span:first-child { flex: 0 1 auto; background: var(--ds-surface); }
  .ds-rewind__who > small { flex: 0 1 auto; min-width: 0; background: var(--ds-surface); }
  .ds-rewind__what { display: none; }
}
`;
