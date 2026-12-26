"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { boxStep } from "./diagram";
import { treemap, type Rect } from "./layout/treemap";
import { Style } from "./ui";

/* Tiles whose size is an amount, in the order people already know */

export type Sized = { id: string; value: number };
export type PlacedTile = { /** Of its item, or SMALL_TILES */ id: string; rect: Rect; /** More than one: the small ones share this tile */ ids: string[]; value: number };
// Not \u0000: CSS.escape can't write that, and the tile couldn't be found to give it the focus
export const SMALL_TILES = "\u0001rest";
const known = (v: number) => Number.isFinite(v) && v > 0;

/**
 * The order tiles are laid out in: largest first, because a small tile between large ones becomes a sliver. After
 * that everything stays where it was while it grows, until it is twice as large as the one before it
 */
export function holdOrder(before: string[], items: Sized[]): string[] {
  const size = new Map(items.map((i) => [i.id, known(i.value) ? i.value : 0]));
  const order = before.filter((id) => size.has(id));
  const here = new Set(order);
  for (const { id } of items.filter((i) => !here.has(i.id)).sort((a, b) => size.get(b.id)! - size.get(a.id)!)) {
    const at = order.findIndex((o) => size.get(o)! < size.get(id)!);
    order.splice(at < 0 ? order.length : at, 0, id);
  }
  for (let i = 1; i < order.length; i++) {
    for (let k = i; k > 0 && size.get(order[k])! > 2 * size.get(order[k - 1])!; k--) [order[k - 1], order[k]] = [order[k], order[k - 1]];
  }
  return order;
}

/**
 * The kernel's treemap with the rules a screen needs. A zero gets no tile. Tiles too small to point at are one tile
 * together, and so is everything past the `most` largest. No tile is thinner than `thin`; what that costs is taken
 * from all others, so the area is exact for large ones and only says "little" for the smallest. Give `held` to keep
 * the order of the last time: it is changed in place
 */
export function placeTiles(items: Sized[], area: Rect, { gap = 2, fold = 14, thin = 8, most = 80, held = [] }: { gap?: number; /** Px, the side of a square */ fold?: number; thin?: number; most?: number; held?: string[] } = {}): PlacedTile[] {
  const live = items.filter((i) => known(i.value));
  const total = live.reduce((s, i) => s + i.value, 0);
  if (!live.length || area.width <= gap || area.height <= gap) return [];
  const least = (total * fold * fold) / (area.width * area.height);
  const ranked = [...live].sort((a, b) => b.value - a.value);
  const small = ranked.filter((i, at) => i.value < least || at >= most);
  const folded = new Set(small.length > 1 ? small.map((i) => i.id) : []);
  const tiles = [
    ...live.filter((i) => !folded.has(i.id)).map((i) => ({ id: i.id, ids: [i.id], value: i.value })),
    ...(folded.size ? [{ id: SMALL_TILES, ids: small.map((i) => i.id), value: small.reduce((s, i) => s + i.value, 0) }] : []),
  ];
  const order = holdOrder(held, tiles);
  held.splice(0, held.length, ...order);
  const by = new Map(tiles.map((t) => [t.id, t]));
  const queue = order.map((id) => ({ ...by.get(id)!, drawn: by.get(id)!.value }));
  let rects = treemap(queue, area, (t) => t.drawn, { gap, keepOrder: true });
  for (let i = 0; i < 12; i++) {
    const thinner = queue.filter((t) => { const r = rects.get(t)!; return Math.min(r.width, r.height) < thin; });
    if (!thinner.length) break;
    for (const t of thinner) { const r = rects.get(t)!; t.drawn *= Math.min(4, (thin + gap) / (Math.min(r.width, r.height) + gap)) * 1.02; }
    rects = treemap(queue, area, (t) => t.drawn, { gap, keepOrder: true });
  }
  return queue.map((t) => ({ id: t.id, ids: t.ids, value: t.value, rect: rects.get(t)! }));
}

/** The first of these words that fits into a tile at 12px, or nothing: a tile never shows half a name */
export const fitLabel = (words: string[], { width, height }: { width: number; height: number }): string | undefined => (height < 24 ? undefined : words.find((w) => w && w.length * 6.6 + 16 <= width));

export type MapTile = {
  id: string;
  rect: Rect;
  /** From the whole name to the shortest one that still says something */
  words: string[];
  /** Under the name, where there is room for a second line */
  note?: string;
  /** Read out, and shown when pointed at: the name with its numbers */
  name: string;
  color: string;
  /** Gone into another tile: invisible, but still there to glide back */
  gone?: boolean;
  busy?: boolean;
  /** Came in while the map was open */
  fresh?: boolean;
};

/** Draws tiles. One tab stop, arrow keys go to the nearest tile in that direction, place and size glide together */
export function TileMap({ tiles, label, height, at, onAt, onOpen, openId }: { tiles: MapTile[]; label: string; height: number; /** The one that is pointed at, here or elsewhere */ at?: string | null; onAt?: (id: string | null) => void; openId?: string | null; onOpen?: (id: string, el: HTMLElement) => void }) {
  const [focus, setFocus] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const shown = tiles.filter((t) => !t.gone);
  const order = shown.map((t) => t.id);
  const stop = focus && order.includes(focus) ? focus : order[0];
  const onKeyDown = (e: KeyboardEvent, id: string) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const to = boxStep(e.key, id, order, new Map(shown.map((t) => [t.id, t.rect])));
    if (!to) return;
    e.preventDefault();
    root.current?.querySelector<HTMLElement>(`[data-tile="${CSS.escape(to)}"]`)?.focus();
  };
  return (
    <div className="ds-tiles" ref={root} role="group" aria-label={label} style={{ height }} onPointerLeave={() => onAt?.(null)}>
      <Style name="tiles">{tilesCss}</Style>
      {tiles.map((t) => {
        const word = fitLabel(t.words, t.rect);
        return (
          <button
            key={t.id} type="button" data-tile={t.id} data-at={at === t.id || openId === t.id || undefined} data-gone={t.gone || undefined} data-busy={t.busy || undefined} data-fresh={t.fresh || undefined}
            inert={t.gone} aria-hidden={t.gone} tabIndex={t.id === stop ? 0 : -1} aria-label={t.name} title={word === t.words[0] ? undefined : t.name} aria-haspopup={onOpen && "dialog"} aria-expanded={onOpen && openId === t.id}
            style={{ left: t.rect.x, top: t.rect.y, width: t.rect.width, height: t.rect.height, "--tile": t.color } as CSSProperties}
            onKeyDown={(e) => onKeyDown(e, t.id)} onPointerEnter={() => onAt?.(t.id)} onFocus={() => { setFocus(t.id); onAt?.(t.id); }} onBlur={() => onAt?.(null)} onClick={(e) => onOpen?.(t.id, e.currentTarget)}
          >
            {word && <span>{word}</span>}
            {word && t.note && t.rect.height >= 44 && t.note.length * 6.6 + 16 <= t.rect.width && <small>{t.note}</small>}
          </button>
        );
      })}
    </div>
  );
}
const tilesCss = `
.ds-tiles { position: relative; }
.ds-tiles button { all: unset; box-sizing: border-box; position: absolute; display: grid; align-content: start; overflow: hidden; border-radius: 4px; background: color-mix(in srgb, var(--tile) 24%, var(--ds-surface)); color: var(--ds-ink); cursor: pointer; outline: 1px solid transparent; outline-offset: -1px; transition: left var(--ds-dur-5) var(--ds-ease), top var(--ds-dur-5) var(--ds-ease), width var(--ds-dur-5) var(--ds-ease), height var(--ds-dur-5) var(--ds-ease), opacity var(--ds-dur-5) var(--ds-ease), background-color var(--ds-dur-2) ease; }
.ds-tiles button[data-at] { background: color-mix(in srgb, var(--tile) 42%, var(--ds-surface)); }
.ds-tiles button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-tiles button[data-gone] { opacity: 0; pointer-events: none; }
.ds-tiles button[data-busy] { animation: ds-tiles-busy 1.2s ease-in-out infinite; }
.ds-tiles button[data-fresh] { animation: ds-tiles-in var(--ds-dur-5) var(--ds-ease); }
.ds-tiles span, .ds-tiles small { padding-inline: 8px; white-space: nowrap; font: 400 12px/16px var(--ds-font); overflow: hidden; }
.ds-tiles span { padding-top: 5px; }
.ds-tiles small { font-size: 11px; font-variant-numeric: tabular-nums; }
@keyframes ds-tiles-busy { 50% { opacity: 0.4; } }
@keyframes ds-tiles-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .ds-tiles button { transition: none; } .ds-tiles button[data-fresh] { animation: none; } .ds-tiles button[data-busy] { animation: none; opacity: 0.6; } }
`;
