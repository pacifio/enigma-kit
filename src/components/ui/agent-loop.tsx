"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Announce, cx, DIAGRAM_FROM, DiagramHead, formatNumber, formatCount, formatDuration, Hidden, isOver, NODE_INDENT, NodeCard, NodeDetails, NodeMeta, plural, prefersReducedMotion, STATUS, StatusGlyph, Style, useNodeBoxes, useRoving, useSize, Wires, loopRoutes, LoopWires, WireLabel, type Fact, type RunStatus } from "@/kernel";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Loop – agents that work in fixed steps, and every time the run went back to an earlier one.
 * Built for this kit from specs/components/agent-loop.md.
 *
 * Going back is the interesting part, so it gets the picture: one arc under the row per pair of steps, with how often,
 * and the reasons one click away. Short arcs lie inside long ones, and each leaves its card at a place of its own, so
 * no two of them share a line. Cards and arcs are in one box that scrolls, which keeps them attached.
 *
 * `loopRoutes`, `WireLabel` and `LoopWires` are for every diagram with a way back. They wait for a place in the kernel.
 */

export type LoopStep = {
  id: string;
  /** One word if it can be: "Build" */
  name: string;
  status: RunStatus;
  /** Who does it, or with which model */
  agent?: string;
  /** What it does or did, in one short sentence */
  summary?: string;
  /** Ms spent in this step so far, over all rounds */
  time?: number;
  tokens?: number;
  tools?: string[];
  error?: string;
};

/** The run went back from a step to an earlier one, or did the same one again. Several with the same two steps add up */
export type LoopBack = {
  id?: string;
  from: string;
  to: string;
  /** How often. By default as often as there are reasons, at least once */
  count?: number;
  /** What sends it back: "Checks failed" */
  label?: string;
  /** Oldest first, one for each time */
  reasons?: string[];
};

export type AgentLoopProps = {
  /** In order */
  steps: LoopStep[];
  /** Oldest first */
  loops?: LoopBack[];
  title?: string;
  /** Below the facts in a step's details, e.g. what it made */
  renderDetails?: (step: LoopStep) => ReactNode;
  loading?: boolean;
  className?: string;
};

/* ---------- The component ---------- */

/** Loops between the same two steps become one, in the order they first came. Forward ones and unknown steps are left out */
export function mergeLoops(steps: { id: string }[], loops: LoopBack[]): (Required<Omit<LoopBack, "label">> & { label?: string })[] {
  const at = new Map(steps.map((s, i) => [s.id, i]));
  const out = new Map<string, ReturnType<typeof mergeLoops>[number]>();
  for (const l of loops) {
    const [from, to] = [at.get(l.from), at.get(l.to)];
    if (from === undefined || to === undefined || to > from) continue;
    const id = `${l.from} ${l.to}`;
    const reasons = l.reasons ?? [];
    const count = Number.isFinite(l.count) ? Math.max(0, Math.round(l.count!)) : Math.max(1, reasons.length);
    const was = out.get(id);
    if (was) out.set(id, { ...was, count: was.count + count, reasons: [...was.reasons, ...reasons], label: was.label ?? l.label });
    else out.set(id, { id, from: l.from, to: l.to, count, reasons, label: l.label });
  }
  return [...out.values()].filter((l) => l.count > 0);
}

const SAYS: Record<RunStatus, string> = { queued: "Not started", running: "Working", waiting: "Needs you", paused: "Paused", done: "Done", failed: "Failed", stopped: "Stopped", skipped: "Not needed" };
const BONES = [92, 118, 76, 104];

export function AgentLoop({ steps, loops: given = [], title = "Agent loop", renderDetails, loading, className }: AgentLoopProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const bones = !!loading && !steps.length;
  const loops = mergeLoops(steps, given);
  const nameOf = (id: string) => steps.find((s) => s.id === id)?.name ?? id;
  const current = steps.find((s) => s.status === "running" || s.status === "waiting" || s.status === "paused" || s.status === "failed");
  const times = loops.reduce((sum, l) => sum + l.count, 0);

  /* ---- Wires ---- */
  const [boxes] = useNodeBoxes(canvas, `${wide}|${bones}|${steps.map((s) => s.id).join()}`);
  const { routes, depth } = useMemo(() => loopRoutes(boxes, loops), [boxes, JSON.stringify(loops.map((l) => l.id))]); // eslint-disable-line react-hooks/exhaustive-deps
  const touches = (l: { id: string; from: string; to: string }) => over === l.id || over === l.from || over === l.to;
  const row = bones ? BONES.map((_, i) => `bone-${i}`) : steps.map((s) => s.id);

  // The step at work stays in sight, unless someone is looking around
  useEffect(() => {
    const el = view.current;
    const card = current && canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(current.id)}"]`);
    if (!wide || !el || !card || el.matches(":hover") || el.contains(document.activeElement)) return;
    const box = card.parentElement!;
    if (box.offsetLeft >= el.scrollLeft && box.offsetLeft + box.offsetWidth <= el.scrollLeft + el.clientWidth) return;
    el.scrollTo?.({ left: box.offsetLeft - (el.clientWidth - box.offsetWidth) / 2, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [current?.id, wide]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- Keyboard: the steps are one stop, the arcs another ---- */
  const stepKeys = useRoving(steps.length, { orientation: "both" });
  // From left to right as they lie there, not as they came
  const arcs = [...loops].sort((a, b) => (routes.get(a.id)?.label.x ?? 0) - (routes.get(b.id)?.label.x ?? 0));
  const loopKeys = useRoving(arcs.length, { orientation: "both" });
  const point = (id: string) => ({ onPointerEnter: () => setOver(id), onPointerLeave: () => setOver(null), onBlur: () => setOver(null) });
  const toggle = (id: string) => setOpen(open === id ? null : id);

  const facts = (s: LoopStep): Fact[] => [
    ...(s.agent ? [{ label: "By", value: s.agent }] : []),
    ...(Number.isFinite(s.time) ? [{ label: "Time", value: formatDuration(s.time!) }] : []),
    ...(Number.isFinite(s.tokens) ? [{ label: "Tokens", value: formatNumber(s.tokens!) }] : []),
    ...(s.tools?.length ? [{ label: "Tools", value: s.tools.join(", ") }] : []),
    ...loops.filter((l) => l.from === s.id || l.to === s.id).map((l) => ({ label: l.from === l.to ? "Again" : l.from === s.id ? "Went back" : "Came back", value: `${l.from === l.to ? "" : l.from === s.id ? `to ${nameOf(l.to)}, ` : `from ${nameOf(l.from)}, `}${plural(l.count, "time")}` })),
  ];
  const routeWords = (l: { from: string; to: string }) => (l.from === l.to ? `${nameOf(l.from)} again` : `${nameOf(l.from)} back to ${nameOf(l.to)}`);
  const reasons = (l: (typeof loops)[number]) => (
    <NodeDetails title={routeWords(l)} note={[l.label, plural(l.count, "time")].filter(Boolean).join(", ")} open={open === l.id} onClose={() => setOpen(null)} anchor={wide ? { get current() { return canvas.current?.querySelector<HTMLElement>(`[data-loop="${CSS.escape(l.id)}"]`) ?? null; } } : undefined}>
      {l.reasons.length > 0 && <ol className="ds-loop__reasons">{l.reasons.map((r, i) => <li key={i}>{r}</li>)}</ol>}
      {l.count > l.reasons.length && <p className="ds-loop__unknown">{l.reasons.length ? `No reason is known for ${l.count - l.reasons.length} more.` : "No reason is known."}</p>}
    </NodeDetails>
  );

  const total = { time: steps.reduce((sum, s) => sum + (Number.isFinite(s.time) ? s.time! : 0), 0), tokens: steps.reduce((sum, s) => sum + (Number.isFinite(s.tokens) ? s.tokens! : 0), 0) };
  const went = times ? `went back ${times === 1 ? "once" : plural(times, "time")}` : "";
  const place = current ? `${current.status === "failed" ? "Failed at" : current.status === "waiting" ? "Needs you at" : "At"} step ${steps.indexOf(current) + 1} of ${steps.length}` : steps.length && steps.every((s) => isOver(s.status)) ? `All ${plural(steps.length, "step")} done` : plural(steps.length, "step");
  const said = !steps.length ? "" : current ? `${current.name}: ${STATUS[current.status].label}${went && `, ${went}`}` : steps.every((s) => isOver(s.status)) ? "Done" : "";

  return (
    <section className={cx("ds-loop", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-loop">{css}</Style>
      <DiagramHead title={title} summary={steps.length ? [place, went].filter(Boolean).join(", ") : ""}>
        {total.time > 0 && <span>{formatDuration(total.time)}</span>}
        {total.tokens > 0 && <span>{`${formatCount(total.tokens)} tokens`}</span>}
      </DiagramHead>
      {!row.length ? <p className="ds-diagram__none">No steps yet. They show up here in order, and each time the run goes back, an arc under them says how often.</p> : (
        <ScrollArea orientation="horizontal" fade viewportRef={view} className="ds-loop__view">
          <div className="ds-loop__canvas" ref={canvas} data-wide={wide || undefined} style={wide ? { paddingBottom: depth + 12 } : undefined}>
            {wide && <Wires boxes={boxes} axis="right" links={row.slice(1).map((id, i) => ({ id, from: row[i], to: id, status: "done", muted: !!over }))} />}
            {wide && <LoopWires wires={loops.filter((l) => routes.has(l.id)).map((l) => ({ ...routes.get(l.id)!, id: l.id, event: l.count, active: !!over && touches(l), muted: !!over && !touches(l) }))} />}
            <ol className="ds-loop__steps" aria-label="Steps">
              {bones && BONES.map((w, i) => <li key={w}><NodeCard node={`bone-${i}`} lead={<Skeleton width={16} height={16} radius={8} />} name={<Skeleton line="20px" width={w - 40} height={10} />} line={<Skeleton line="16px" width={w} height={8} />}><NodeMeta><Skeleton line="16px" width={48} height={8} /></NodeMeta></NodeCard></li>)}
              {steps.map((s, i) => {
                const keys = stepKeys.item(i);
                const back = wide ? [] : loops.filter((l) => l.from === s.id);
                return (
                  <li key={s.id}>
                    <NodeCard
                      {...keys} {...point(s.id)} onFocus={() => { keys.onFocus(); setOver(s.id); }}
                      as="button" node={s.id} status={s.status} open={open === s.id} near={!!over && over !== s.id && loops.some((l) => touches(l) && (l.from === s.id || l.to === s.id))}
                      aria-current={s === current ? "step" : undefined} aria-haspopup="dialog" aria-expanded={open === s.id} onClick={() => toggle(s.id)}
                      lead={<StatusGlyph status={s.status} title={STATUS[s.status].label} />} name={s.name} line={s.status === "failed" && s.error ? s.error : s.summary ?? SAYS[s.status]} wrong={s.status === "failed"}
                    >
                      {(Number.isFinite(s.time) || Number.isFinite(s.tokens)) && <NodeMeta>{Number.isFinite(s.time) && <span>{formatDuration(s.time!)}</span>}{Number.isFinite(s.tokens) && <span className="ds-loop__tokens" >{formatCount(s.tokens!)}{wide ? <Hidden> tokens</Hidden> : " tokens"}</span>}</NodeMeta>}
                    </NodeCard>
                    <NodeDetails title={s.name} note={s.error ?? s.summary} open={open === s.id} onClose={() => setOpen(null)} rows={facts(s)}>{renderDetails?.(s)}</NodeDetails>
                    {back.map((l) => (
                      <div key={l.id} className="ds-loop__back">
                        <button type="button" aria-haspopup="dialog" aria-expanded={open === l.id} onClick={() => toggle(l.id)}>
                          <b>{`${formatCount(l.count)}×`}</b>{l.from === l.to ? "Tried again" : `Back to ${nameOf(l.to)}`}{l.label && <span>{l.label}</span>}
                        </button>
                        {reasons(l)}
                      </div>
                    ))}
                  </li>
                );
              })}
            </ol>
            {wide && arcs.length > 0 && (
              <ul className="ds-loop__counts" aria-label="Times it went back">
                {arcs.map((l, i) => {
                  const r = routes.get(l.id);
                  if (!r) return null;
                  const keys = loopKeys.item(i);
                  return (
                    <li key={l.id}>
                      <WireLabel at={r.label} data-loop={l.id} {...keys} {...point(l.id)} onFocus={() => { keys.onFocus(); setOver(l.id); }} open={open === l.id} muted={!!over && !touches(l)} aria-haspopup="dialog" aria-expanded={open === l.id} aria-label={`${l.count}×, ${routeWords(l)}${l.label ? `: ${l.label}` : ""}`} onClick={() => toggle(l.id)}>{`${formatCount(l.count)}×`}</WireLabel>
                      {reasons(l)}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </ScrollArea>
      )}
      <Announce>{said}</Announce>
    </section>
  );
}

const css = `
.ds-loop { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
/* 4px larger than what it holds, or it would cut off shadows and focus rings */
.ds-loop__view { margin: -4px; }
.ds-loop__canvas { position: relative; padding: 4px; }
.ds-loop__steps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-width: 480px; }
.ds-loop__canvas[data-wide] > .ds-loop__steps { display: flex; gap: 24px; max-width: none; }
.ds-loop__steps > li { min-width: 0; }
.ds-loop__canvas[data-wide] > .ds-loop__steps > li { flex: 1 0 132px; max-width: 212px; display: grid; grid-template-columns: minmax(0, 1fr); }
/* All as high as the highest, and what they say begins at the top */
.ds-loop__canvas[data-wide] .ds-node { display: flex; flex-direction: column; justify-content: flex-start; }
.ds-loop .ds-node { transition: box-shadow var(--ds-dur-1) ease; }
/* Only the step at work has a color, and one that failed. What is done stays gray */
.ds-loop .ds-node:not([aria-current]) .ds-glyph { color: var(--ds-muted) !important; }
.ds-loop__tokens { margin-inline-start: auto; }
.ds-loop__counts { list-style: none; margin: 0; padding: 0; }
.ds-loop__reasons { margin: 0; padding-inline-start: 18px; display: grid; gap: 6px; overflow-wrap: anywhere; }
.ds-loop__reasons li::marker { color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-loop__unknown { margin: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-loop__reasons + .ds-loop__unknown { margin-top: 8px; }
.ds-loop__back { margin: 4px 0 0 ${NODE_INDENT}px; }
.ds-loop__back > button { all: unset; box-sizing: border-box; display: flex; align-items: baseline; gap: 8px; max-width: 100%; min-height: 28px; padding: 4px 12px; border-radius: var(--ds-radius); font-size: 12px; line-height: 20px; cursor: pointer; }
.ds-loop__back > button:hover { background: var(--ds-subtle); }
.ds-loop__back > button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-loop__back b { font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-loop__back span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); }
@media (prefers-reduced-motion: reduce) { .ds-loop .ds-node { transition: none; } }
`;
