"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Announce, cx, formatClock, formatCount, Hidden, isOver, plural, prefersReducedMotion, STATUS, StatusGlyph, Style, useAction, useNodeBoxes, useNow, useRoving, useSize, DIAGRAM_FROM, DiagramHead, NodeCard, NodeDetails, NodeMeta, Wires, type Box, type RunStatus, type Fact, type WireLink } from "@/kernel";
import { Button } from "./button-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Deep Research Progress – what an agent reads on the left, the report it writes on the right, and which source
 * feeds which section.
 * Built for this kit from specs/components/deep-research-progress.md.
 *
 * Both lists scroll by themselves. The wires are drawn on the box around them, moved by how far each list is
 * scrolled and cut off at the edge, so a wire that leaves the picture still says that there is something above or
 * below. Stopping early loses nothing: what is written stays, and a sentence names what is missing.
 */

export type ResearchSource = {
  id: string;
  title: string;
  /** Where it is from: "northwind.example" */
  site?: string;
  /** queued · running is being read · done is read · skipped wasn't useful · failed couldn't be opened */
  status: RunStatus;
  /** Ids of the sections it feeds */
  sections?: string[];
  /** The passage that counts, shown in its details */
  quote?: string;
  error?: string;
};
export type ResearchSection = {
  id: string;
  title: string;
  /** queued · running is being written · done is written */
  status: RunStatus;
  words?: number;
  /** One or two lines of what it says, once there is something */
  summary?: string;
  /** The agent was asked to dig deeper here. Replaces the button */
  deeper?: boolean;
};

export type DeepResearchProgressProps = {
  /** What the agent was asked. The heading */
  question: string;
  /** In the order they were found */
  sources: ResearchSource[];
  /** In the order of the report */
  sections: ResearchSection[];
  status?: "running" | "done" | "stopped";
  /** Epoch ms */
  startedAt?: number;
  endedAt?: number;
  /** Ms since it started. Without it the clock runs by itself from `startedAt` */
  now?: number;
  /** Shows Stop while it runs. Return a promise and the button waits for it */
  onStop?: () => void | Promise<unknown>;
  /** Shows Dig deeper on every section that isn't written yet */
  onDeeper?: (sectionId: string) => void | Promise<unknown>;
  /** Shows Open report when it is done, and Open draft when it was stopped with something written */
  onOpen?: () => void;
  loading?: boolean;
  className?: string;
};

/** What a stopped report lacks, as a sentence. Empty if nothing does */
export function missingWords(sections: ResearchSection[]): string {
  const half = sections.filter((s) => s.status !== "done" && (s.words ?? 0) > 0);
  const none = sections.filter((s) => s.status !== "done" && !s.words);
  const names = (list: ResearchSection[]) => list.map((s) => `“${s.title}”`).join(", ");
  return [
    none.length && `${none.length} of ${plural(sections.length, "section")} ${none.length === 1 ? "is" : "are"} missing: ${names(none)}.`,
    half.length && `${half.length === 1 ? "One is" : `${half.length} are`} only half written: ${names(half)}.`,
  ].filter(Boolean).join(" ");
}

/** Both lists scroll from this height on, px. In the narrow layout only the sources do, and earlier */
const TALL = 480;
const TALL_NARROW = 264;
const READS: Record<RunStatus, string> = { ...(Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v.label])) as Record<RunStatus, string>), queued: "Not read yet", running: "Reading", done: "Read", skipped: "Not useful", failed: "Couldn't be opened" };
const BONES = [150, 118, 166, 132];

export function DeepResearchProgress({ question, sources, sections, status = "running", startedAt, endedAt, now: nowProp, onStop, onDeeper, onOpen, loading, className }: DeepResearchProgressProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const { busy, error, run } = useAction<string>(root, heading);
  const [asked, setAsked] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const live = status === "running" && !loading;
  const wall = useNow(live && startedAt !== undefined, 1000, nowProp === undefined ? undefined : 0);
  const elapsed = startedAt !== undefined && endedAt !== undefined ? endedAt - startedAt : (nowProp ?? (startedAt === undefined ? NaN : wall - startedAt));
  const readCount = sources.filter((s) => s.status === "done").length;
  const written = sections.filter((s) => s.status === "done").length;
  const writing = sections.find((s) => s.status === "running");
  const reading = live ? sources.find((s) => s.status === "running")?.id : undefined;
  const titleOf = (id: string) => sections.find((s) => s.id === id)?.title;

  /* ---- Wires ---- */
  const [boxes, read] = useNodeBoxes(canvas, `${wide}|${!!loading}|${sources.map((s) => s.id).join()}|${sections.map((s) => s.id).join()}`, { scrolled: true });
  // One that was no use feeds nothing, and one that waits nothing yet: a wire stands for something that was read
  const pairs = useMemo(() => sources.filter((s) => s.status === "done" || s.status === "running").flatMap((s) => (s.sections ?? []).map((to) => ({ from: `from ${s.id}`, to: `to ${to}`, source: s }))), [sources]);
  // The card under the pointer or with the focus, its wires and the cards at their other ends
  const near = useMemo(() => new Set(over ? pairs.filter((p) => p.from === over || p.to === over).flatMap((p) => [p.from, p.to]) : []), [over, pairs]);
  const links: WireLink[] = pairs.map(({ from, to, source }) => {
    const mine = from === over || to === over;
    return { id: `${from} ${to}`, from, to, status: live ? source.status : "done", active: mine, muted: near.size > 0 && !mine };
  });
  const lights = pairs.filter((p) => p.source.status === "done").map((p) => ({ id: `${p.from} ${p.to}`, through: [p.from, p.to] }));

  // The source being read stays in sight, unless someone is looking through the list
  useEffect(() => {
    const el = list.current;
    const card = reading && el?.querySelector<HTMLElement>(`[data-node="${CSS.escape(`from ${reading}`)}"]`);
    if (!el || !card || el.matches(":hover") || el.contains(document.activeElement)) return;
    const [box, own] = [el.getBoundingClientRect(), card.getBoundingClientRect()];
    if (own.top >= box.top && own.bottom <= box.bottom) return;
    el.scrollTo?.({ top: el.scrollTop + own.top - box.top - (box.height - own.height) / 2, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [reading]);

  const roving = useRoving(sources.length);
  const shown = sources.find((s) => s.id === open);
  const facts = (s: ResearchSource): Fact[] => [
    ...(s.site ? [{ label: "Site", value: s.site }] : []),
    ...(s.sections?.length ? [{ label: "Feeds", value: s.sections.map(titleOf).filter(Boolean).join(", ") }] : []),
    ...(s.error ? [{ label: "Why", value: s.error }] : []),
  ];
  const point = (id: string) => ({ onPointerEnter: () => setOver(id), onPointerLeave: () => setOver(null), onFocus: () => setOver(id), onBlur: () => setOver(null) });

  const found = sources.length > 0 || sections.length > 0;
  const said = loading ? "" : status === "done" ? "The report is ready" : status === "stopped" ? `Stopped, ${written} of ${plural(sections.length, "section")} written` : writing ? `Writing ${writing.title}` : reading ? "Reading sources" : "";
  const missing = status === "stopped" ? missingWords(sections) : "";
  const canOpen = onOpen && !loading && (status === "done" || (status === "stopped" && sections.some((s) => s.status === "done" || s.words)));

  return (
    <section className={cx("ds-research", className)} ref={root} aria-label={`Research: ${question}`} aria-busy={loading || undefined}>
      <Style name="deep-research-progress">{css}</Style>
      <DiagramHead title={question} summary={status === "stopped" && !loading ? "Stopped early" : undefined} headingRef={heading}>
        {!loading && Number.isFinite(elapsed) && <span>{formatClock(elapsed)}</span>}
        {live && onStop && <Button size="sm" variant="secondary" loading={busy === "stop"} onClick={() => run("stop", onStop, { fallback: "It couldn't be stopped. It still runs." })}>Stop</Button>}
        {canOpen && <Button size="sm" onClick={onOpen}>{status === "done" ? "Open report" : "Open draft"}</Button>}
      </DiagramHead>
      {error?.action === "stop" && <p className="ds-research__note" data-wrong role="alert">{error.text}</p>}
      {missing && <p className="ds-research__note">{missing}</p>}
      <div className="ds-research__canvas" ref={canvas} data-wide={wide || undefined}>
        {wide && <Wires boxes={boxes} links={links} lights={live ? lights : []} axis="right" shape="curve" clip />}
        <div className="ds-research__column">
          <h4>Sources{sources.length > 0 && <span>{`${readCount} of ${sources.length} read`}</span>}</h4>
          <ScrollArea maxHeight={wide ? TALL : TALL_NARROW} fade viewportRef={list} onScroll={read}>
            <ul>
              {loading && !found && BONES.map((w) => <li key={w}><NodeCard node={`bone-${w}`} lead={<Skeleton width={16} height={16} radius={8} />} name={<Skeleton line="20px" width={w} height={10} />} line={<Skeleton line="16px" width={88} height={8} />} /></li>)}
              {sources.map((s, i) => {
                const state: RunStatus = s.status === "running" && !live ? "stopped" : s.status;
                return (<li key={s.id}>
                  <NodeCard
                    {...roving.item(i)} {...point(`from ${s.id}`)} onFocus={() => { roving.item(i).onFocus(); setOver(`from ${s.id}`); }} as="button" node={`from ${s.id}`} status={state} open={open === s.id} near={near.has(`from ${s.id}`)}
                    aria-haspopup="dialog" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}
                    lead={<StatusGlyph status={state} title={READS[state]} />} name={s.title} line={s.site ?? READS[state]}
                  >
                    {!!s.sections?.length && <Hidden>{`, feeds ${s.sections.map(titleOf).filter(Boolean).join(", ")}`}</Hidden>}
                  </NodeCard>
                  <NodeDetails title={s.title} note={READS[state]} open={open === s.id && shown === s} onClose={() => setOpen(null)} rows={facts(s)}>{s.quote && <blockquote className="ds-research__quote">{s.quote}</blockquote>}</NodeDetails>
                </li>);
              })}
            </ul>
          </ScrollArea>
          {!loading && !sources.length && <p className="ds-research__none">{live ? "No sources yet. Each one shows up here as soon as it is found." : "It ended before a source was found."}</p>}
        </div>
        <div className="ds-research__column">
          <h4>Report{sections.length > 0 && <span>{`${written} of ${sections.length} written`}</span>}</h4>
          <ScrollArea maxHeight={wide ? TALL : undefined} fade onScroll={read}>
            <ol>
              {loading && !found && BONES.slice(1).map((w) => <li key={w}><NodeCard node={`section-${w}`} lead={<Skeleton width={16} height={16} radius={8} />} name={<Skeleton line="20px" width={w + 40} height={10} />} line={<Skeleton line="16px" width={w + 80} height={8} />}><NodeMeta><Skeleton line="16px" width={64} height={8} /></NodeMeta></NodeCard></li>)}
              {sections.map((s) => {
                const state: RunStatus = live || isOver(s.status) ? s.status : "stopped";
                const uses = pairs.filter((p) => p.to === `to ${s.id}` && p.source.status === "done").length;
                const going = s.deeper || asked.includes(s.id);
                return (
                  <li key={s.id}>
                    <NodeCard
                      {...point(`to ${s.id}`)} node={`to ${s.id}`} status={state} near={near.has(`to ${s.id}`)}
                      lead={<StatusGlyph status={state} title={STATUS[state].label} />} name={s.title}
                      line={s.summary ?? (state === "running" ? "Writing" : state === "done" ? "Written" : state === "stopped" ? (s.words ? "Stopped halfway" : "Not written") : state === "queued" ? "Queued" : STATUS[state].label)}
                    >
                      <NodeMeta>
                        {!!s.words && <span>{`${formatCount(s.words)} ${s.words === 1 ? "word" : "words"}`}</span>}
                        <span>{uses ? plural(uses, "source") : live ? "No source yet" : "No source"}</span>
                        {live && s.status !== "done" && (going ? <span className="ds-research__deeper">Going deeper</span>
                          : onDeeper && <Button className="ds-research__deeper" size="sm" variant="secondary" loading={busy === s.id} aria-label={`Dig deeper: ${s.title}`} onClick={() => run(s.id, () => onDeeper(s.id), { done: () => setAsked((a) => [...a, s.id]), fallback: "The agent didn't get that. Try again." })}>Dig deeper</Button>)}
                      </NodeMeta>
                      {error?.action === s.id && <span className="ds-node__error" role="alert">{error.text}</span>}
                    </NodeCard>
                  </li>
                );
              })}
            </ol>
          </ScrollArea>
          {!loading && !sections.length && <p className="ds-research__none">{live ? "No outline yet. The sections show up here once the agent has a plan." : "It ended before anything was written."}</p>}
        </div>
      </div>
      <Announce>{said}</Announce>
    </section>
  );
}

const css = `
.ds-research { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-research__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; }
/* 72px at least, so a curve has room to bend */
.ds-research__canvas[data-wide] { grid-template-columns: minmax(200px, 280px) minmax(260px, 380px); justify-content: space-between; align-items: start; column-gap: 72px; }
/* The lists begin under their names, and so do the wires */
.ds-research .ds-wires { clip-path: inset(20px 0 0); }
.ds-research__column { min-width: 0; }
.ds-research h4 { display: flex; gap: 8px; margin: 0 0 8px; font-size: 12px; line-height: 16px; font-weight: 500; }
.ds-research h4 span { font-weight: 400; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
/* The scroller is 4px larger than what it holds, or it would cut off shadows and focus rings */
.ds-research__column > .ui-sac { margin: -4px; }
.ds-research ul, .ds-research ol { list-style: none; margin: 0; padding: 4px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-research li { min-width: 0; }
.ds-research .ds-node { transition: box-shadow var(--ds-dur-1) ease; }
.ds-research .ds-node:focus-visible { outline-offset: 1px; }
/* As high as the button, so a card keeps its height when the button goes */
.ds-research .ds-node__meta { min-height: 24px; }
.ds-research .ds-research__deeper { margin-inline-start: auto; }
.ds-research__note { margin: -4px 0 12px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-research__note[data-wrong] { color: var(--ds-danger); }
.ds-research__none { margin: 0; padding: 12px 0; color: var(--ds-muted); text-wrap: balance; }
.ds-research__quote { margin-inline: 0; margin-block-end: 0; padding-inline-start: 10px; border-inline-start: 2px solid var(--ds-border-strong); overflow-wrap: anywhere; }
@media (prefers-reduced-motion: reduce) { .ds-research .ds-node { transition: none; } }
`;
