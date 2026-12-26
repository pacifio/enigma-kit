"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Announce, ChartError, cx, formatNumber, formatCount, formatPercent, listed, NodeDetails, plural, RichText, Rolling, Style, useControllable, useGlide, useRoving, useSize, SMALL_TILES, placeTiles, fitLabel, TileMap, type Rect, type PlacedTile, type MapTile } from "@/kernel";
import { Badge } from "./badge-clean";
import type { ContextEntry } from "./context-compaction";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Context Map – what fills the model's memory, as tiles as large as the room they take.
 * Built for this kit from specs/components/context-map.md.
 *
 * Free space is cut off first, along the long side, so how full it is can be read like a gauge and the rest never
 * trades places with it. Tiles keep their order while they grow; only one that has become twice as large as the one
 * before it moves up. A summary carries what it replaced, so "before" is worked out and can't disagree with "after",
 * and the old tiles stay mounted under it: that is why they can glide into it and back out.
 */

export type ContextMapView = "before" | "after";

export type ContextMapProps = {
  /** What is in the window now. An entry of kind "summary" with `replaces` adds the switch between before and after */
  entries: (ContextEntry & { /** One more line in its card: "Read at 0:09" */ detail?: string })[];
  /** Tokens */
  limit: number;
  title?: string;
  /** The model whose window this is */
  model?: string;
  /** Which side of the compaction shows */
  view?: ContextMapView;
  defaultView?: ContextMapView;
  onViewChange?: (view: ContextMapView) => void;
  /** Ids that are being summarized right now. Their tiles shimmer */
  compacting?: string[];
  /** The part whose card is open */
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Of the map, in px. Below 480px there is no map: every row of the list gets a bar instead */
  height?: number;
  /** Rows listed before "12 more" */
  rows?: number;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/* ---------- The map ---------- */

type Entry = ContextMapProps["entries"][number];
type Kind = Entry["kind"];
// kernel? – the third copy of these colors, after context-window and context-compaction
const KINDS: Record<Kind, { label: string; color: string }> = {
  system: { label: "System", color: "var(--ds-slate)" },
  tools: { label: "Tools", color: "var(--ds-teal)" },
  memory: { label: "Memory", color: "var(--ds-purple)" },
  files: { label: "File", color: "var(--ds-blue)" },
  results: { label: "Result", color: "var(--ds-cyan)" },
  chat: { label: "Chat", color: "var(--ds-pink)" },
  summary: { label: "Summary", color: "var(--ds-indigo)" },
};
const known = (v: number) => Number.isFinite(v) && v > 0;
const size = (e: { tokens: number }) => (known(e.tokens) ? e.tokens : 0);
const total = (list: { tokens: number }[]) => list.reduce((s, e) => s + size(e), 0);
const MAP_FROM = 448;
const GAP = 2;

/** What was in the window before anything was summarized: every summary gives way to what it replaced */
export const beforeOf = (entries: Entry[]): Entry[] => entries.flatMap((e): Entry[] => (e.replaces?.length ? e.replaces : [e]));

/** Cuts off the free space along the long side. It is there until the window is full, however little is left */
export function splitFree(used: number, limit: number, width: number, height: number): { used: Rect; free: Rect | null } {
  const left = Math.max(0, limit - used);
  const wide = width >= height;
  const long = wide ? width : height;
  const share = left > 0 ? left / limit : 0;
  const cut = !left ? 0 : used <= 0 ? long : Math.min(long - 24, Math.max(12, long * share));
  const inner = { x: GAP / 2, y: GAP / 2, width: Math.max(0, width - GAP), height: Math.max(0, height - GAP) };
  const [a, b] = wide
    ? [{ x: 0, y: 0, width: width - cut, height }, { ...inner, x: width - cut + GAP / 2, width: Math.max(0, cut - GAP) }]
    : [{ x: 0, y: 0, width, height: height - cut }, { ...inner, y: height - cut + GAP / 2, height: Math.max(0, cut - GAP) }];
  return { used: a, free: left ? b : null };
}

export function ContextMap({
  entries, limit, title = "Context", model, view: viewProp, defaultView = "after", onViewChange, compacting = [], openId: openProp, defaultOpenId = null, onOpenChange, height = 280, rows = 8, loading, error, onRetry, className,
}: ContextMapProps) {
  const uid = useId();
  const space = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const root = useRef<HTMLElement>(null);
  const clicked = useRef<{ id: string; el: HTMLElement } | null>(null);
  const { width } = useSize(space);
  const [view, setView] = useControllable<ContextMapView>(viewProp, defaultView, onViewChange);
  const [openId, setOpenId] = useControllable<string | null>(openProp, defaultOpenId, onOpenChange);
  // What was clicked, or the tile when it was opened from outside
  const opened = useRef(openId);
  if (openId !== null) opened.current = openId;
  const anchor = useMemo(() => ({ get current() { return clicked.current?.id === opened.current && clicked.current?.el.isConnected ? clicked.current.el : root.current?.querySelector<HTMLElement>(`[data-tile="${CSS.escape(opened.current ?? "")}"]`) ?? null; } }), []);
  const [at, setAt] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const [held, setHeld] = useState(false);
  // What was there when the map opened doesn't fade in
  const [first] = useState(() => new Set(entries.map((e) => e.id)));
  const holds = useRef({ before: [] as string[], after: [] as string[] });

  const summaries = entries.filter((e) => e.replaces?.length);
  const side = summaries.length ? view : "after";
  const full = useMemo(() => beforeOf(entries), [entries]);
  const now = side === "before" ? full : entries;
  const used = total(now);
  const share = limit > 0 ? used / limit : 0;
  const waiting = loading && !entries.length;
  const nothing = !!error && !entries.length;
  const narrow = width > 0 && width < MAP_FROM;

  const plans = useMemo(() => {
    const plan = (list: Entry[], hold: string[]) => {
      const { used: area, free } = splitFree(total(list), limit, width + GAP, height);
      return { free, tiles: placeTiles(list.map((e) => ({ id: e.id, value: e.tokens })), area, { gap: GAP, held: hold }) };
    };
    return { before: plan(full, holds.current.before), after: plan(entries, holds.current.after) };
  }, [entries, full, limit, width, height]);
  const { free, tiles } = plans[side];
  const byId = new Map([...full, ...entries].map((e) => [e.id, e]));

  const say = (e: Entry) => `${KINDS[e.kind].label}: ${e.label}, ${known(e.tokens) ? `${formatCount(e.tokens)} tokens` : e.tokens === 0 ? "empty, not in the map" : "size unknown, not in the map"}`;
  const tileOf = (p: PlacedTile, gone?: boolean): MapTile => {
    const e = byId.get(p.id);
    if (!e) return { id: p.id, rect: p.rect, words: [`${p.ids.length} small parts`, `${p.ids.length} small`], note: formatCount(p.value), name: `${p.ids.length} small parts, ${formatCount(p.value)} tokens`, color: "var(--ds-slate)", gone };
    return {
      id: e.id, rect: p.rect, words: [e.label, e.label.split(": ")[0], e.label.slice(e.label.lastIndexOf("/") + 1), ...(p.rect.height >= 44 ? [KINDS[e.kind].label] : [])], note: formatCount(e.tokens), name: say(e), color: KINDS[e.kind].color, gone,
      busy: !gone && compacting.includes(e.id), fresh: !first.has(e.id) && (!gone || undefined),
    };
  };
  // What a summary swallowed lies under it, and the summary lies where they were as long as they are back
  const into = new Map(summaries.map((s) => [s.id, plans.after.tiles.find((t) => t.ids.includes(s.id))?.rect]));
  const shownIds = new Set(tiles.map((t) => t.id));
  const hidden = side === "after"
    ? plans.before.tiles.filter((t) => t.id !== SMALL_TILES && !shownIds.has(t.id)).flatMap((t) => { const s = summaries.find((x) => x.replaces!.some((r) => r.id === t.id)); const rect = s && into.get(s.id); return rect ? [tileOf({ ...t, rect }, true)] : []; })
    : plans.after.tiles.filter((t) => t.id !== SMALL_TILES && !shownIds.has(t.id)).map((t) => tileOf(t, true));
  // By id, so that a tile is the same element on both sides
  const drawn = [...tiles.map((t) => tileOf(t)), ...hidden];

  // Rows are ranked, but not under somebody's pointer
  const ranks = useRef<string[]>([]);
  const ranked = [...now].sort((a, b) => size(b) - size(a));
  if (!held) ranks.current = ranked.map((e) => e.id);
  const place = new Map(ranks.current.map((id, i) => [id, i]));
  const listedRows = ranked.sort((a, b) => (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity));
  const some = whole || listedRows.length <= rows + 1 ? listedRows : listedRows.slice(0, rows);
  const keys = useRoving(some.length);
  useGlide(list);

  const open = (id: string, el: HTMLElement) => {
    clicked.current = { id, el };
    setOpenId(openId === id ? null : id);
  };
  const rest = openId === SMALL_TILES ? tiles.find((t) => t.id === SMALL_TILES) : undefined;
  const picked = openId === null ? undefined : now.find((e) => e.id === openId);
  // Keeps its words while it fades out
  const last = useRef<{ entry?: Entry; rest?: PlacedTile }>({});
  if (picked || rest) last.current = { entry: picked, rest };
  const { entry, rest: small } = last.current;
  const gone = entry?.replaces ?? [];
  const room = used > limit ? `${formatCount(used - limit)} over` : `${formatCount(limit - used)} left`;
  const swallowed = summaries.flatMap((s) => s.replaces!);

  return (
    <section ref={root} className={cx("ds-cmap", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="context-map">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {model && <span className="ds-cmap__model">{model}</span>}
        {summaries.length > 0 && <SegmentedControl size="sm" aria-label="Compaction" options={[{ value: "before", label: "Before" }, { value: "after", label: "After" }]} value={side} onChange={(v) => { setOpenId(null); setView(v); }} />}
      </header>
      <p className="ds-cmap__sum">
        {waiting ? <Skeleton line={24} height={18} width={150} /> : nothing ? <strong>–</strong> : <><strong><Rolling value={used} duration={420} format={formatCount} /></strong> of {formatCount(limit)} tokens</>}
        {compacting.length ? <Badge tone="info" live>Compacting</Badge> : !waiting && !nothing && <Badge tone={share >= 0.95 ? "danger" : share >= 0.8 ? "warning" : "neutral"}>{share >= 0.95 ? room : `${formatPercent(share)} full`}</Badge>}
      </p>
      <ChartError text={error} onRetry={onRetry} />
      <div ref={space} style={waiting && !narrow ? { height } : undefined}>
        {waiting ? !narrow && <Skeleton height={height - 2} /> : width > 0 && !narrow && !nothing && (
          <div className="ds-cmap__map">
            <TileMap tiles={drawn} label={`${title}, map`} height={height} at={at} onAt={setAt} openId={openId} onOpen={open} />
            {free && (
              <div className="ds-cmap__free" role="img" aria-label={`Free space, ${formatCount(limit - used)} tokens`} title={fitLabel([`${formatCount(limit - used)} free`], free) ? undefined : `${formatCount(limit - used)} free`} style={{ left: free.x, top: free.y, width: free.width, height: free.height }}>
                <span>{fitLabel([`${formatCount(limit - used)} free`], free)}</span>
              </div>
            )}
          </div>
        )}
      </div>
      {summaries.length > 0 && <p className="ds-cmap__line">{plural(swallowed.length, "part")} became {summaries.length === 1 ? "one summary" : `${summaries.length} summaries`}, {formatCount(total(swallowed))} → {formatCount(total(summaries))} tokens.</p>}
      {waiting ? <div className="ds-cmap__wait">{[46, 38, 60].map((w) => <Skeleton key={w} line={28} width={`${w}%`} />)}</div> : !entries.length ? !error && <p className="ds-cmap__empty">Nothing in here yet. Every message, file and result becomes a tile.</p> : (
        <>
          <ul
            ref={list} className="ds-cmap__list" data-bars={narrow || undefined} data-long={whole || undefined} aria-label={`${title}, parts by size`} onPointerEnter={() => setHeld(true)} onPointerLeave={() => { setHeld(false); setAt(null); }}
            onFocus={() => setHeld(true)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHeld(false)}
          >
            {some.map((e, i) => {
              const { onFocus, ...rove } = keys.item(i);
              const of = limit > 0 ? size(e) / Math.max(limit, used) : 0;
              return (
                <li key={e.id} data-glide={e.id}>
                  <button
                    type="button" {...rove} data-at={at === e.id || openId === e.id || undefined} data-busy={compacting.includes(e.id) || undefined} aria-label={`${say(e)}${known(e.tokens) ? `, ${formatPercent(of)}` : ""}`} aria-haspopup="dialog" aria-expanded={openId === e.id}
                    onFocus={() => { onFocus(); setAt(e.id); }} onBlur={() => setAt(null)} onPointerEnter={() => setAt(e.id)} onClick={(ev) => open(e.id, ev.currentTarget)}
                  >
                    <i style={{ background: KINDS[e.kind].color }} />
                    <span className="ds-cmap__name" title={e.label}>{e.label}</span>
                    <span className="ds-cmap__kind">{KINDS[e.kind].label}</span>
                    <span className="ds-cmap__count">{e.tokens === 0 ? "0" : formatCount(known(e.tokens) ? e.tokens : NaN)}</span>
                    <span className="ds-cmap__share">{known(e.tokens) ? formatPercent(of) : ""}</span>
                    {narrow && <b style={{ width: `calc((100% - 16px) * ${of})`, background: KINDS[e.kind].color }} data-none={!known(e.tokens) || undefined} />}
                  </button>
                </li>
              );
            })}
            {narrow && used < limit && (
              <li className="ds-cmap__room">
                <i />
                <span className="ds-cmap__name">Free space</span>
                <span className="ds-cmap__count">{formatCount(limit - used)}</span>
                <span className="ds-cmap__share">{formatPercent(1 - share)}</span>
                <b style={{ width: `calc((100% - 16px) * ${1 - share})` }} />
              </li>
            )}
          </ul>
          {some.length < listedRows.length && <button type="button" className="ds-cmap__more" onClick={() => setWhole(true)}>{listedRows.length - some.length} more, {formatCount(total(listedRows.slice(some.length)))} tokens</button>}
        </>
      )}
      <NodeDetails
        open={width > 0 && !!(picked || rest)} onClose={() => setOpenId(null)} anchor={anchor} title={entry?.label ?? `${small?.ids.length ?? 0} small parts`} note={entry && KINDS[entry.kind].label}
        rows={[{ label: "Tokens", value: formatNumber(Math.round(entry ? size(entry) : small?.value ?? 0)) }, { label: "Share", value: formatPercent((entry ? size(entry) : small?.value ?? 0) / Math.max(1, limit), 1) }, ...(gone.length ? [{ label: "Saved", value: `${formatCount(Math.max(0, total(gone) - size(entry!)))} tokens` }] : [])]}
      >
        {entry?.detail && <p className="ds-cmap__detail">{entry.detail}</p>}
        {entry?.kept && <RichText className="ds-cmap__kept" text={entry.kept} />}
        {gone.length > 0 && <p className="ds-cmap__detail">Took the place of {listed(gone.map((r) => r.label))}.</p>}
        {!entry && small && <p className="ds-cmap__detail">{listed(small.ids.map((id) => byId.get(id)?.label ?? id))}. Too small for tiles of their own.</p>}
      </NodeDetails>
      <Announce>{waiting ? "" : compacting.length ? `Summarizing ${plural(compacting.length, "part")}` : side === "before" ? `Before the compaction, ${formatCount(used)} tokens` : summaries.length ? `After the compaction, ${formatCount(total(summaries))} instead of ${formatCount(total(swallowed))} tokens` : share >= 1 ? "Context is full" : share >= 0.95 ? "Context is almost full" : share >= 0.8 ? "Context is over 80% full" : ""}</Announce>
    </section>
  );
}

const css = `
.ds-cmap { container-type: inline-size; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-cmap header { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.ds-cmap h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-cmap__model { flex: none; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-cmap header > :last-child:not(h3) { flex: none; margin-inline-start: auto; }
.ds-cmap p { margin: 0; }
.ds-cmap .ds-cmap__sum { display: flex; align-items: baseline; gap: 6px; margin-block: 4px 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-cmap__sum strong { font-size: 20px; line-height: 24px; font-weight: 500; color: var(--ds-ink); }
.ds-cmap__sum > .ui-bdgc { margin-inline-start: auto; align-self: center; }
/* The gap around the outer tiles hangs over, so the map lines up with the text */
.ds-cmap__map { position: relative; margin: -1px; }
.ds-cmap__free { position: absolute; box-sizing: border-box; border: 1px dashed var(--ds-border-strong); overflow: hidden; border-radius: 4px; font-size: 12px; line-height: 16px; color: var(--ds-muted); white-space: nowrap; font-variant-numeric: tabular-nums; transition: left var(--ds-dur-5) var(--ds-ease), top var(--ds-dur-5) var(--ds-ease), width var(--ds-dur-5) var(--ds-ease), height var(--ds-dur-5) var(--ds-ease); }
.ds-cmap__free span { display: block; padding: 4px 7px; }
.ds-cmap .ds-cmap__line { margin-top: 8px; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-cmap__list { list-style: none; margin: 8px -8px 0; padding: 0; }
.ds-cmap__list[data-long] { max-height: 336px; overflow-y: auto; }
.ds-cmap__list button { all: unset; }
.ds-cmap__list button, .ds-cmap__room { position: relative; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); }
.ds-cmap__list button { cursor: pointer; }
.ds-cmap__list button[data-at] { background: var(--ds-subtle); }
.ds-cmap__list button[data-busy] { animation: ds-cmap-busy 1.2s ease-in-out infinite; }
.ds-cmap__list button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-cmap__list i { flex: none; box-sizing: border-box; width: 8px; height: 8px; border-radius: 2px; }
.ds-cmap__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-cmap__kind { flex: none; color: var(--ds-muted); font-size: 12px; }
.ds-cmap__count { flex: none; min-width: 44px; text-align: end; font-variant-numeric: tabular-nums; }
.ds-cmap__share { flex: none; width: 32px; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
/* Narrow: the bar under the name says what the tile would */
.ds-cmap__list[data-bars] :is(button, .ds-cmap__room) { height: 40px; padding-bottom: 8px; }
.ds-cmap__list[data-bars] b { position: absolute; inset-inline-start: 8px; bottom: 5px; box-sizing: border-box; height: 4px; min-width: 3px; border-radius: 2px; transition: width var(--ds-dur-5) var(--ds-ease); }
.ds-cmap__list[data-bars] b[data-none] { visibility: hidden; }
.ds-cmap__room { color: var(--ds-muted); }
.ds-cmap__room :is(i, b) { border: 1px dashed var(--ds-border-strong); }
.ds-cmap__more { all: unset; margin-top: 4px; padding: 2px 4px; margin-inline-start: 12px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); font-variant-numeric: tabular-nums; cursor: pointer; }
.ds-cmap__more:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-cmap__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-cmap .ds-cmap__empty { padding: 16px 0 8px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-cmap__wait { margin-top: 8px; }
.ds-cmap .ds-cmap__detail { margin-top: 8px; font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-cmap__kept { margin-top: 8px; overflow-wrap: anywhere; }
@keyframes ds-cmap-busy { 50% { opacity: 0.35; } }
@container (max-width: 320px) { .ds-cmap__kind { display: none; } }
@media (pointer: coarse) { .ds-cmap__list button { height: 36px; } .ds-cmap__list[data-bars] :is(button, .ds-cmap__room) { height: 44px; } .ds-cmap__more { padding-block: 8px; } }
@media (prefers-reduced-motion: reduce) { .ds-cmap :is(.ds-cmap__free, .ds-cmap__list b) { transition: none; } .ds-cmap__list button[data-busy] { animation: none; opacity: 0.6; } }
`;
