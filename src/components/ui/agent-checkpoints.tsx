"use client";

import { ArrowTurnBackwardIcon } from "@hugeicons/core-free-icons";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Announce, assignLanes, curve, cx, Fold, formatClock, formatCost, plural, StatusGlyph, Style, useNodeBoxes, useRoving, useSize, Wire, WireLayer, type Checkpoint } from "@/kernel";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";

/*
 * Agent Checkpoints – a run as a line of saved points you can go back to.
 * Built for this kit from specs/components/agent-checkpoints.md; the worked example for the "Rails and trails" family.
 *
 * Going back never deletes anything: the caller adds a checkpoint with an older parent, and it gets a lane of its own.
 * The rail is one SVG behind the list, drawn from where the rows really are, so wrapped titles and an open question
 * between two rows can't break the line.
 */

export type AgentCheckpointsProps = {
  /** In the order they were taken. One whose parent already has a later checkpoint starts a new lane */
  checkpoints: Checkpoint[];
  /** The one the agent stands on. Left out: the last in the list */
  head?: string;
  /**
   * The person wants to go back to this one. Add a checkpoint with it as the parent and move `head` there. Return a
   * promise and the row waits for it; if it rejects, the reason is shown and nothing has changed.
   */
  onRewind?: (checkpoint: Checkpoint) => void | Promise<unknown>;
  /** What the run is for, next to the title */
  task?: string;
  title?: string;
  className?: string;
};

const LANE = 16;

/** The ids from the root to `head`: the path that counts */
export function pathTo(checkpoints: Checkpoint[], head: string | undefined): string[] {
  const byId = new Map(checkpoints.map((c) => [c.id, c]));
  const out: string[] = [];
  for (let c = head === undefined ? undefined : byId.get(head); c && !out.includes(c.id); c = c.parentId ? byId.get(c.parentId) : undefined) out.unshift(c.id);
  return out;
}

/** The files that change when the agent goes from `head` back to `id`: everything touched on the way since both share a past */
export function filesTouched(checkpoints: Checkpoint[], id: string, head: string | undefined): string[] {
  const here = pathTo(checkpoints, head);
  const there = pathTo(checkpoints, id);
  const apart = [...here.filter((c) => !there.includes(c)), ...there.filter((c) => !here.includes(c))];
  const byId = new Map(checkpoints.map((c) => [c.id, c]));
  return [...new Set(apart.flatMap((c) => byId.get(c)!.files ?? []))];
}

export function AgentCheckpoints({ checkpoints, head: headProp, onRewind, task, title = "Checkpoints", className }: AgentCheckpointsProps) {
  const head = headProp ?? checkpoints[checkpoints.length - 1]?.id;
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);
  // The question that was open last keeps its content while it folds shut
  const last = useRef<string | null>(null);
  if (asking) last.current = asking;
  const list = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(list);
  const [rows] = useNodeBoxes(list, `${checkpoints.map((c) => c.id).join()}|${asking}`);
  const { lane, lanes } = useMemo(() => assignLanes(checkpoints), [checkpoints]);
  const path = useMemo(() => new Set(pathTo(checkpoints, head)), [checkpoints, head]);
  const keys = useRoving(checkpoints.length);

  const x = (id: string) => 12 + (lane.get(id) ?? 0) * LANE;
  const center = (id: string) => {
    const r = rows.get(id);
    return r && { x: x(id), y: r.y + 16 };
  };
  const total = checkpoints.reduce((s, c) => s + (Number.isFinite(c.cost) ? c.cost! : 0), 0);
  const current = checkpoints.find((c) => c.id === head);

  async function rewind(c: Checkpoint) {
    if (locked.current) return;
    locked.current = true;
    setError(null);
    try {
      const result = onRewind?.(c);
      if (result instanceof Promise) {
        setBusy(c.id);
        await result;
      }
      setAsking(null);
    } catch (e) {
      setAsking(c.id);
      setError(e instanceof Error && e.message ? e.message : "That didn't work. Nothing was changed.");
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }
  // Files on disk are about to change: show which before it happens. Without files there is nothing to ask
  function start(c: Checkpoint) {
    if (!onRewind || c.id === head || locked.current) return;
    setError(null);
    if (filesTouched(checkpoints, c.id, head).length) setAsking(asking === c.id ? null : c.id);
    else void rewind(c);
  }
  function onKeyDown(e: KeyboardEvent<HTMLElement>, c: Checkpoint, move: (e: KeyboardEvent) => void) {
    if (e.key === "Escape" && asking === c.id) {
      e.stopPropagation();
      setAsking(null);
      e.currentTarget.focus();
    } else if (e.target !== e.currentTarget) return;
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      start(c);
    } else move(e);
  }

  return (
    <section className={cx("ds-ckpt", className)} aria-label={title}>
      <Style name="agent-checkpoints">{css}</Style>
      <header>
        <h3>{title}</h3>
        {task && <span className="ds-ckpt__task">{task}</span>}
        <span className="ds-ckpt__sum">{[lanes > 1 && plural(lanes, "attempt"), total > 0 && formatCost(total)].filter(Boolean).join(", ")}</span>
      </header>
      <div className="ds-ckpt__list" ref={list}>
        <WireLayer width={width} height={height}>
          {/* The path that counts comes last, so it is never covered by a lane that was left */}
          {[...checkpoints].sort((a, b) => Number(path.has(a.id)) - Number(path.has(b.id))).map((c) => {
            const to = center(c.id);
            const from = c.parentId ? center(c.parentId) : undefined;
            if (!to || !from) return null;
            const turn = Math.min(to.y, from.y + 26);
            const d = from.x === to.x ? `M${from.x} ${from.y}V${to.y}` : `${curve(from, { x: to.x, y: turn }, "down")}V${to.y}`;
            return <Wire key={c.id} d={d} active={path.has(c.id)} width={1.5} />;
          })}
        </WireLayer>
        <ol>
          {checkpoints.map((c, i) => {
            const on = path.has(c.id);
            const files = last.current === c.id ? filesTouched(checkpoints, c.id, head) : [];
            const { onKeyDown: move, ...item } = keys.item(i);
            return (
              <li
                key={c.id} data-node={c.id} data-off={!on || undefined} data-head={c.id === head || undefined} aria-current={c.id === head ? "step" : undefined}
                aria-label={`${c.title}, ${formatClock(c.at)}, ${c.id === head ? "current" : on ? "on the current path" : "left behind"}${c.status === "failed" ? ", failed" : ""}`}
                {...item} onKeyDown={(e) => onKeyDown(e, c, move)}
              >
                <span className="ds-ckpt__dot" style={{ insetInlineStart: x(c.id) - 8 }}><StatusGlyph status={c.status ?? "done"} /></span>
                <div className="ds-ckpt__row" style={{ paddingInlineStart: 28 + (lanes - 1) * LANE }}>
                  <span className="ds-ckpt__title">{c.title}</span>
                  <span className="ds-ckpt__meta">
                    {!!c.files?.length && <span>{plural(c.files.length, "file")}</span>}
                    <span>{formatClock(c.at)}</span>
                  </span>
                  <span className="ds-ckpt__act">
                    {c.id === head ? <b>Now</b> : onRewind && <IconButton size="sm" tabIndex={-1} icon={ArrowTurnBackwardIcon} label={`Go back to “${c.title}”`} disabled={busy !== null} onClick={() => start(c)} />}
                  </span>
                </div>
                <Fold open={asking === c.id}>
                  {last.current === c.id && <div className="ds-ckpt__ask" style={{ marginInlineStart: 28 + (lanes - 1) * LANE }}>
                    <p>{plural(files.length, "file")} will be as {files.length === 1 ? "it was" : "they were"} at {formatClock(c.at)}. What came after stays in the list.</p>
                    <ul>{files.map((f) => <li key={f}>{f}</li>)}</ul>
                    {error && <p className="ds-ckpt__error" role="alert">{error}</p>}
                    <div><Button size="sm" loading={busy === c.id} onClick={() => rewind(c)}>Go back</Button><Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setAsking(null)}>Cancel</Button></div>
                  </div>}
                </Fold>
              </li>
            );
          })}
        </ol>
        {!checkpoints.length && <p className="ds-ckpt__empty">No checkpoints yet. The agent saves one after each step that worked.</p>}
      </div>
      <Announce>{current ? `Now at ${current.title}` : ""}</Announce>
    </section>
  );
}

const css = `
.ds-ckpt { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-ckpt header { display: flex; align-items: baseline; gap: 8px; padding: 12px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-ckpt h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-ckpt__task { flex: 1; min-width: 0; color: var(--ds-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-ckpt__sum { margin-inline-start: auto; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-ckpt__list { position: relative; margin: 6px 8px; }
.ds-ckpt ol { list-style: none; margin: 0; padding: 0; }
.ds-ckpt ol > li { position: relative; border-radius: var(--ds-radius); outline: none; }
.ds-ckpt ol > li:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-ckpt__row { display: flex; align-items: flex-start; gap: 12px; padding: 6px 4px 6px 0; border-radius: var(--ds-radius); }
.ds-ckpt ol > li:hover > .ds-ckpt__row { background: var(--ds-subtle); }
/* The dot has the card's color behind it, so the line ends at its edge */
.ds-ckpt__dot { position: absolute; z-index: 1; top: 8px; border-radius: 50%; background: var(--ds-surface); }
.ds-ckpt__title { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-ckpt li[data-off] > .ds-ckpt__row { color: var(--ds-muted); }
.ds-ckpt li[data-head] .ds-ckpt__title { font-weight: 500; }
.ds-ckpt__meta { display: flex; gap: 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
/* Always there, only faint: a button that takes its place on hover would push the row around */
.ds-ckpt__act { flex: none; width: 32px; height: 20px; display: grid; place-items: center; }
.ds-ckpt__act button { opacity: 0; transition: opacity var(--ds-dur-1) ease; }
.ds-ckpt li:is(:hover, :focus, :focus-within) > .ds-ckpt__row .ds-ckpt__act button { opacity: 1; }
.ds-ckpt__act b { font-size: 11px; line-height: 16px; font-weight: 500; color: var(--ds-accent-ink); }
.ds-ckpt__ask { padding: 4px 8px 12px 0; }
.ds-ckpt__ask p { margin: 0; color: var(--ds-muted); }
.ds-ckpt__ask ul { list-style: none; margin: 8px 0; padding: 6px 10px; max-height: 120px; overflow: auto; border-radius: var(--ds-radius); background: var(--ds-subtle); font: 400 12px/20px var(--ds-font-mono); overflow-wrap: anywhere; }
.ds-ckpt__ask > div { display: flex; gap: 6px; }
.ds-ckpt__ask .ds-ckpt__error { margin-bottom: 8px; color: var(--ds-danger); }
.ds-ckpt__empty { margin: 0; padding: 24px 16px; text-align: center; color: var(--ds-muted); }
@media (pointer: coarse) { .ds-ckpt__act button { opacity: 1; } }
@container (max-width: 380px) { .ds-ckpt__meta > :first-child:not(:last-child) { display: none; } .ds-ckpt__row { gap: 8px; } }
`;
