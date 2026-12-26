"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type FocusEvent } from "react";
import { usePassed } from "./clock";
import { stackPlaces } from "./layout/stack";
import { useReducedMotion } from "./motion";
import { cx, Style } from "./ui";

/* A deck of cards that are dealt with one by one: who is in front, and the cards themselves */

/** Two decisions closer together than this are one double click, or one key held down */
const APART = 400;

/** Who comes to the front when `at` is gone: the one that stood behind it, and after the last one the first */
export function nextInLine(before: readonly string[], at: string | null, now: readonly string[]): string | null {
  if (at !== null && now.includes(at)) return at;
  const from = at === null ? -1 : before.indexOf(at);
  return before.slice(from + 1).find((id) => now.includes(id)) ?? now[0] ?? null;
}

/**
 * Which card of a deck is in front. It is held by its id, so cards that arrive, leave or change places never take it
 * away; once it leaves `ids` itself, the one behind it comes up.
 */
export function useDeck(ids: readonly string[]) {
  const [at, setAt] = useState<string | null>(null);
  const last = useRef<{ ids: readonly string[]; front: string | null }>({ ids: [], front: null });
  const front = at !== null && ids.includes(at) ? at : nextInLine(last.current.ids, last.current.front, ids);
  last.current = { ids, front };
  // Forgotten once it is gone: if it comes back later (undone, or a gap in the data), it queues like any other
  if (at !== null && !ids.includes(at)) setAt(null);
  const place = front === null ? -1 : ids.indexOf(front);
  const pressed = useRef(-Infinity);
  return {
    front,
    /** Counted from 0, -1 for an empty deck */
    place,
    go: setAt,
    /** 1 for the next, -1 for the one before. Goes round at the ends */
    step: (by: number) => ids.length > 0 && setAt(ids[(((place + by) % ids.length) + ids.length) % ids.length]),
    /** Ask this before every decision, with the event's timeStamp: true means the finger still meant the last card */
    tooSoon: (time: number) => {
      const soon = time - pressed.current < APART;
      pressed.current = time;
      return soon;
    },
  };
}

type Ghost<T> = { card: T; height: number; way: "out" | "back" };

/**
 * The cards themselves: `front` in full, the two behind it peeking out, everything else only counted. Give it `cards`
 * in their order and let useDeck say who is in front. A card that left the list drops out, one that was only stepped
 * past goes to the back. Everything but the front is inert.
 */
export function Deck<T extends { id: string }>({ cards, front, visible = 3, peek = 8, label, children, className }: { cards: readonly T[]; front: string | null; visible?: number; peek?: number; label?: string; children: (card: T, inFront: boolean) => ReactNode; className?: string }) {
  const start = Math.max(0, cards.findIndex((c) => c.id === front));
  const shown = [...cards.slice(start), ...cards.slice(0, start)].slice(0, visible);
  const [heights, setHeights] = useState<Readonly<Record<string, number>>>({});
  const measured = useCallback((id: string, height: number) => setHeights((h) => (h[id] === height ? h : { ...h, [id]: height })), []);

  // Whoever was in front stays as a picture of itself until it is out of sight
  const [seen, setSeen] = useState(shown);
  const [ghosts, setGhosts] = useState<readonly Ghost<T>[]>([]);
  if (seen.length !== shown.length || seen.some((c, i) => c !== shown[i])) {
    setSeen(shown);
    const left = seen[0];
    const still = (id: string) => shown.some((c) => c.id === id);
    const stay = ghosts.filter((g) => !still(g.card.id));
    if (left && !still(left.id)) stay.push({ card: left, height: heights[left.id] ?? 0, way: cards.some((c) => c.id === left.id) ? "back" : "out" });
    if (stay.length || ghosts.length) setGhosts(stay.slice(-2));
  }

  const { places, height } = stackPlaces(shown.map((c) => heights[c.id] ?? 0), { visible, peek, shrink: 0.03 });
  // In the order they came, whatever their place: a node that is moved in the page starts its animations over
  const order = useRef(new Map<string, number>());
  const all = [...ghosts.map((g) => ({ card: g.card, depth: 0, ghost: g })), ...shown.map((card, depth) => ({ card, depth, ghost: undefined }))];
  for (const { card } of all) if (!order.current.has(card.id)) order.current.set(card.id, order.current.size);
  all.sort((a, b) => order.current.get(a.card.id)! - order.current.get(b.card.id)!);
  // Nothing moves when the page loads
  const ready = useRef(false);
  useEffect(() => void (ready.current = true), []);

  return (
    <div className={cx("ds-deck", className)} role="group" aria-label={label} data-measured={!!height || undefined} style={{ height: height || undefined }}>
      <Style name="deck">{deckCss}</Style>
      {all.map(({ card, depth, ghost }) => (
        <DeckCard
          key={card.id} id={card.id} front={!ghost && depth === 0} way={ghost?.way} enter={ready.current} onHeight={measured}
          onGone={() => setGhosts((g) => g.filter((x) => x.card.id !== card.id))}
          style={{ zIndex: ghost ? (ghost.way === "out" ? 5 : 1) : 4 - depth, height: ghost?.height || (height ? places[depth].height : undefined), transform: ghost ? undefined : `translateY(${-places[depth].y}px) scale(${places[depth].scale})` }}
        >
          {children(card, !ghost && depth === 0)}
        </DeckCard>
      ))}
    </div>
  );
}

function DeckCard({ id, front, way, enter: moves, style, onHeight, onGone, children }: { id: string; front: boolean; way?: "out" | "back"; enter: boolean; style: CSSProperties; onHeight: (id: string, height: number) => void; onGone: () => void; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [enter] = useState(moves ? (front ? "front" : "behind") : undefined);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => onHeight(id, el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [id, onHeight]);
  return (
    <div
      className="ds-deck__card" data-front={front || undefined} data-way={way} data-enter={enter} inert={!front} aria-hidden={!front || undefined} style={style}
      onAnimationEnd={(e) => way && e.target === e.currentTarget && onGone()}
    >
      <div ref={inner} className="ds-deck__in">{children}</div>
    </div>
  );
}

const deckCss = `
.ds-deck { position: relative; transition: height var(--ds-dur-4) var(--ds-ease); }
/* From the bottom, so the edges that peek out are on top and what lies below the deck only moves with its height */
.ds-deck__card {
  position: absolute; inset-inline: 0; bottom: 0; overflow: hidden; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; transform-origin: 50% 0;
  transition: transform var(--ds-dur-4) var(--ds-ease), height var(--ds-dur-4) var(--ds-ease);
}
/* Until it is measured (on the server, say) the front card holds the room */
.ds-deck:not([data-measured]) > .ds-deck__card[data-front] { position: relative; }
.ds-deck__in { transition: opacity var(--ds-dur-3) ease; }
.ds-deck__card:not([data-front], [data-way]) > .ds-deck__in { opacity: 0; }
.ds-deck__card[data-enter="front"] { animation: ds-deck-rise var(--ds-dur-4) var(--ds-ease); }
.ds-deck__card[data-enter="behind"] { animation: ds-deck-fade var(--ds-dur-3) ease; }
.ds-deck__card[data-way] { pointer-events: none; transition: none; }
.ds-deck__card[data-way="out"] { animation: ds-deck-out var(--ds-dur-3) ease forwards; }
.ds-deck__card[data-way="back"] { animation: ds-deck-back var(--ds-dur-3) ease forwards; }
@keyframes ds-deck-rise { from { opacity: 0; translate: 0 4px; } }
@keyframes ds-deck-fade { from { opacity: 0; } }
@keyframes ds-deck-out { to { opacity: 0; translate: 0 32px; } }
@keyframes ds-deck-back { to { opacity: 0; translate: 0 -16px; scale: 0.94; } }
@media (prefers-reduced-motion: reduce) {
  .ds-deck, .ds-deck__card { transition: none; }
  .ds-deck__card[data-enter] { animation: none; }
  /* Not none: its end is what takes the card away */
  .ds-deck__card[data-way] { animation: ds-deck-fade 1ms forwards; }
}
`;

/* ---------- Going on by itself, for any deck ---------- */

/** Whether a deck may go on by itself right now. Spread `hold` on its root, and offer Pause while it `moves` */
export function useAutoplay(can: boolean) {
  const calm = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [over, setOver] = useState(false);
  const [inside, setInside] = useState(false);
  const moves = can && !calm;
  return {
    moves,
    paused,
    toggle: () => setPaused((p) => !p),
    playing: moves && !paused && !over && !inside,
    hold: {
      onPointerEnter: () => setOver(true),
      onPointerLeave: () => setOver(false),
      // Only the keyboard's focus. After a click it would stand still with nobody there
      onFocus: (e: FocusEvent) => setInside(e.target.matches(":focus-visible")),
      onBlur: (e: FocusEvent) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setInside(false); },
    },
  };
}

/** Calls `onNext` once `id` has been in front for `every` ms without a break. A part of its own, so a tick draws nothing */
export function AutoNext({ on, id, every, onNext }: { on: boolean; id: string; every: number; onNext: () => void }) {
  const passed = usePassed(on ? id : null, Math.max(2000, every), 200);
  const next = useRef(onNext);
  next.current = onNext;
  useEffect(() => { if (passed) next.current(); }, [passed]);
  return null;
}
