"use client";

import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { agentColor, AgentMark, Announce, ChartError, cx, plural, prefersReducedMotion, Style, useAction, useCalmText, useControllable, useReducedMotion, useRowActions, useSize, type Agent } from "@/kernel";
import { Button } from "./button-clean";
import { EmptyState } from "./empty-state-clean";
import { IconButton } from "./icon-button-clean";
import { Popover } from "./popover-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { Tooltip } from "./tooltip-clean";

/*
 * Agent Cursors – several agents at work in one text, with their pointers, their suggestions and their comments.
 * Built for this kit from specs/components/agent-cursors.md.
 *
 * Everybody's place is a character of a block, never a pixel. Where that character is drawn is read from the page after
 * each layout, so any width, font or zoom works. What was hard is that suggestions stand in the same text: the words an
 * agent wants to add are on the page but not in the block, so every piece on the page knows which characters it stands
 * for, and accepting one moves the places of all the others.
 */

/* ---------- The text and its changes ---------- */

export type CursorBlock = { id: string; /** paragraph */ kind?: "title" | "heading" | "paragraph" | "item" | "code"; text: string };
/** Where an agent is. All numbers are characters of the block's text, from 0 */
export type CursorPlace = {
  block: string;
  /** Left out, the end of the text */
  at?: number;
  /** Id of a suggestion: then `at` counts in the words it adds. Left out, right behind the last one that is written */
  in?: string;
  /** This many characters from `at` on are selected */
  select?: number;
  /** "Checks the numbers", behind the name */
  doing?: string;
};
export type CursorSuggestion = {
  id: string;
  /** Id of the agent */
  agent: string;
  block: string;
  at: number;
  /** The words that go, exactly as they stand there. If something else stands there by now, it can't be accepted any more */
  remove?: string;
  insert?: string;
  /** Why, in a sentence */
  note?: string;
  /** Still being written. Keep adding to `insert`, and leave this out once it is complete */
  writing?: boolean;
  /** Set by applySuggestion when another change took its words away */
  stale?: boolean;
};
export type CursorComment = { id: string; agent: string; block: string; at: number; /** Characters it is about */ select?: number; text: string };

/** Whether it still can be put into the text */
export const fitsText = (text: string, s: Pick<CursorSuggestion, "at" | "remove" | "stale">) => !s.stale && s.at >= 0 && s.at <= text.length && text.startsWith(s.remove ?? "", s.at);

/** Where a character is after a suggestion was accepted. What stood in the words that went is right behind the new ones */
export function placeAfter(at: number, s: Pick<CursorSuggestion, "at" | "remove" | "insert">): number {
  const gone = s.remove?.length ?? 0;
  const come = s.insert?.length ?? 0;
  if (at < s.at || (at === s.at && !!gone)) return at;
  return at >= s.at + gone ? at + come - gone : s.at + come;
}

/** Writes one suggestion into its block and moves the others there along. For your onAccept */
export function applySuggestion<B extends CursorBlock, S extends CursorSuggestion>(blocks: B[], suggestions: S[], id: string): { blocks: B[]; suggestions: S[] } {
  const s = suggestions.find((x) => x.id === id);
  const block = s && blocks.find((b) => b.id === s.block);
  if (!s || !block || !fitsText(block.text, s)) return { blocks, suggestions };
  const end = s.at + (s.remove?.length ?? 0);
  const mine = suggestions.indexOf(s);
  return {
    blocks: blocks.map((b) => (b === block ? { ...b, text: b.text.slice(0, s.at) + (s.insert ?? "") + b.text.slice(end) } : b)),
    suggestions: suggestions.flatMap((o, i) => {
      if (o === s) return [];
      if (o.block !== s.block) return [o];
      const its = o.at + (o.remove?.length ?? 0);
      // Two that add at the same spot stay in the order they came
      if (its < s.at || (its === s.at && (o.at < its || i < mine))) return [o];
      if (o.at >= end) return [{ ...o, at: o.at + (s.insert?.length ?? 0) - (end - s.at) }];
      return [o.remove ? { ...o, at: Math.min(o.at, s.at), stale: true } : { ...o, at: placeAfter(o.at, s) }];
    }),
  };
}

/** The block's own text from a character on, or a suggestion that stands there, with the words that would go */
export type TextPiece<S> = { from: number; text: string; suggestion?: undefined } | { from: number; text: string; suggestion: S };

/** Cuts a text at its suggestions. Every character comes once: when two want the same words, only the first one strikes them out */
export function cutText<S extends CursorSuggestion>(text: string, suggestions: S[]): TextPiece<S>[] {
  const out: TextPiece<S>[] = [];
  let at = 0;
  for (const s of [...suggestions].sort((a, b) => a.at - b.at)) {
    const from = Math.min(text.length, Math.max(at, s.at));
    if (from > at) out.push({ from: at, text: text.slice(at, from) });
    const gone = s.at >= at && fitsText(text, s) ? (s.remove ?? "") : "";
    out.push({ from, text: gone, suggestion: s });
    at = from + gone.length;
  }
  if (at < text.length) out.push({ from: at, text: text.slice(at) });
  return out;
}

/* ---------- From characters to places on the page ---------- */

type Rect = { x: number; y: number; width: number; height: number };

/** The text nodes of a block, each with the characters it stands for. `inside` takes the words of one suggestion instead */
function nodesOf(page: HTMLElement, block: string, inside?: string) {
  const root = page.querySelector(`[data-block="${CSS.escape(block)}"]`);
  const found = root?.querySelectorAll<HTMLElement>(inside ? `[data-adds="${CSS.escape(inside)}"]` : "[data-from]") ?? [];
  return [...found].flatMap((el) => {
    const node = el.firstChild;
    const from = Number(el.dataset.from ?? 0);
    return node instanceof Text && node.data ? [{ node, from, to: from + node.data.length }] : [];
  });
}

function rectsOf(node: Text, from: number, to: number): Rect[] {
  const range = document.createRange();
  range.setStart(node, from);
  range.setEnd(node, to);
  return [...range.getClientRects()];
}

/** The line a caret would be at this character, in pixels of the window. At a line break it stands in front of the next word, not behind the last */
// kernel?
function caretAt(page: HTMLElement, place: Pick<CursorPlace, "block" | "at" | "in">): Rect | null {
  const nodes = nodesOf(page, place.block, place.in);
  if (!nodes.length) return null;
  const at = Math.min(nodes[nodes.length - 1].to, Math.max(0, place.at ?? Infinity));
  const next = nodes.find((n) => n.from <= at && at < n.to);
  const last = nodes.findLast((n) => n.from < at && at <= n.to);
  const rtl = getComputedStyle(nodes[0].node.parentElement!).direction === "rtl";
  const edge = (r: Rect | undefined, start: boolean) => r && { x: start === rtl ? r.x + r.width : r.x, y: r.y, width: 0, height: r.height };
  const ahead = next && !/\s/.test(next.node.data[at - next.from]) ? edge(rectsOf(next.node, at - next.from, at - next.from + 1)[0], true) : undefined;
  return ahead ?? (last && edge(rectsOf(last.node, at - last.from - 1, at - last.from).at(-1), false)) ?? (next && edge(rectsOf(next.node, at - next.from, at - next.from + 1)[0], true)) ?? null;
}

/** One rectangle per line of a passage */
function passageOf(page: HTMLElement, place: { block: string; at?: number; in?: string; select?: number }): Rect[] {
  if (!place.select) return [];
  const from = place.at ?? 0;
  return nodesOf(page, place.block, place.in).flatMap((n) => (n.from < from + place.select! && n.to > from ? rectsOf(n.node, Math.max(from, n.from) - n.from, Math.min(from + place.select!, n.to) - n.from) : [])).filter((r) => r.width > 0);
}

const over = (a: Rect, b: Rect, gap = 0) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) + gap - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) + gap - Math.max(a.y, b.y));

/**
 * A place for every name next to its pointer, inside the page. Names never cover each other or somebody else's pointer,
 * and of the places that are left they take the one that hides the least: first of the `words` somebody has to decide
 * about, then of the `text` around. `x`, `y` and `line` are the pointer's.
 */
// kernel?
export function placeFlags(flags: { id: string; x: number; y: number; line: number; width: number; height: number }[], width: number, words: Rect[] = [], text: Rect[] = []): Map<string, { x: number; y: number }> {
  const pointers = flags.map((f) => ({ id: f.id, x: f.x - 1, y: f.y, width: 15, height: f.line + 8 }));
  const done: Rect[] = [];
  const out = new Map<string, { x: number; y: number }>();
  for (const f of [...flags].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const inside = (x: number) => Math.max(6, Math.min(x, width - f.width - 6));
    const hit = (r: Rect) => done.find((d) => over(r, d, 2)) ?? pointers.find((p) => p.id !== f.id && over(r, p));
    const at = (x: number, y: number): Rect => ({ x: inside(x), y, width: f.width, height: f.height });
    const below = f.y + f.line + 6;
    // At the end of a line there is room right behind the pointer
    const beside = at(f.x + 18, f.y + (f.line - f.height) / 2 + 1);
    const spots = [at(f.x + 12, below), at(f.x - f.width - 2, below), at(f.x + 4, f.y - f.height - 1), at(f.x - f.width - 2, f.y - f.height - 1), beside].filter((r) => r.y >= 0 && !hit(r) && (r !== beside || r.x > f.x + 14));
    let best = spots[0];
    for (const r of spots) if (hides(r) < hides(best) - 1) best = r;
    if (!best) {
      best = at(f.x + 12, below);
      for (let h; (h = hit(best)); ) best.y = h.y + h.height + 2;
    }
    done.push(best);
    out.set(f.id, { x: best.x, y: best.y });
  }
  return out;
  function hides(r: Rect) {
    return words.reduce((sum, w) => sum + 4 * over(r, w), 0) + text.reduce((sum, w) => sum + over(r, w), 0);
  }
}

/** Notes next to what they are about, pushed down where one before is still in the way */
// kernel?
export function stackNotes(notes: { top: number; height: number }[], gap = 8): number[] {
  let free = 0;
  return notes.map((n) => {
    const top = Math.max(n.top, free);
    free = top + n.height + gap;
    return top;
  });
}

type Seen = { x: number; y: number; height: number; flag: { x: number; y: number }; passage: Rect[]; /** Has only just come. Then it is simply there, and doesn't fly in from the corner */ fresh?: boolean };
type Picture = { cursors: Record<string, Seen>; notes: Record<string, { top: number; passage: Rect[] }>; /** Px the notes need */ reach: number; /** Somebody moved, not the page */ glide: boolean };
const NOWHERE: Picture = { cursors: {}, notes: {}, reach: 0, glide: false };

/* ---------- The document ---------- */

export type AgentCursorsProps = {
  title?: string;
  agents: Pick<Agent, "id" | "name" | "color">[];
  blocks: CursorBlock[];
  /** By agent. null or missing: not in the document */
  cursors?: Record<string, CursorPlace | null | undefined>;
  suggestions?: CursorSuggestion[];
  comments?: CursorComment[];
  /** Write it into your blocks with applySuggestion. Return a promise, and the button waits */
  onAccept?: (suggestion: CursorSuggestion) => unknown;
  onDismiss?: (suggestion: CursorSuggestion) => unknown;
  /** Shows Accept all, when more than one can go in. They come in the order they stand in `suggestions` */
  onAcceptAll?: (suggestions: CursorSuggestion[]) => unknown;
  onResolve?: (comment: CursorComment) => unknown;
  /** Id of the agent the page scrolls with. Ends by itself when somebody scrolls */
  following?: string | null;
  defaultFollowing?: string | null;
  onFollowingChange?: (agentId: string | null) => void;
  /** Id of the suggestion whose window is open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (suggestionId: string | null) => void;
  /** Px. A longer document scrolls inside */
  height?: number;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  className?: string;
};

const NO_CURSORS: NonNullable<AgentCursorsProps["cursors"]> = {};
const NONE: never[] = [];
/** Px of width from which on the comments stand beside the page */
const BESIDE = 620;
/** From this many agents in the text on, a flag is only a name */
const CROWD = 5;

const cut = (s: string, most = 60) => (s.length > most ? `${s.slice(0, most - 1).trimEnd()}…` : s);
const inShort = (s: CursorSuggestion) => (s.remove && s.insert ? `to replace “${cut(s.remove)}” with “${cut(s.insert)}”` : s.remove ? `to take out “${cut(s.remove)}”` : `to add “${cut(s.insert?.trim() ?? "")}”`);

export function AgentCursors({
  title = "Untitled", agents, blocks, cursors = NO_CURSORS, suggestions = NONE, comments = NONE, onAccept, onDismiss, onAcceptAll, onResolve, following: followingProp, defaultFollowing = null, onFollowingChange, open: openProp, defaultOpen = null, onOpenChange, height = 520, loading, error, onRetry, className,
}: AgentCursorsProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const notes = useRef<HTMLUListElement>(null);
  const [following, setFollowing] = useControllable(followingProp, defaultFollowing, onFollowingChange);
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [near, setNear] = useState<string | null>(null);
  const [picture, setPicture] = useState(NOWHERE);
  const { width } = useSize(root);
  const beside = width === 0 || width >= BESIDE;
  const { busy, error: failed, run, clearError } = useAction(root, heading);
  const rows = useRowActions();

  const who = useMemo(() => new Map(agents.map((a, i) => [a.id, { ...a, color: a.color ?? agentColor(i) }])), [agents]);
  const here = agents.filter((a) => cursors[a.id] && blocks.some((b) => b.id === cursors[a.id]!.block));
  const crowded = here.length > CROWD;

  /* ---------- Reading the page ---------- */

  const latest = useRef({ cursors, comments, beside });
  latest.current = { cursors, comments, beside };
  const read = useCallback((glide: boolean) => {
    const el = page.current;
    if (!el) return;
    const from = el.getBoundingClientRect();
    // A page that is drawn smaller, in a preview for example, still counts in its own pixels
    const scale = from.width / el.offsetWidth || 1;
    const own = (r: Rect): Rect => ({ x: (r.x - from.x) / scale, y: (r.y - from.y) / scale, width: r.width / scale, height: r.height / scale });
    const seen: Picture["cursors"] = {};
    for (const [id, place] of Object.entries(latest.current.cursors)) {
      if (!place) continue;
      const passage = passageOf(el, place).map(own);
      const end = place.select && place.at !== undefined ? place.at + place.select : place.at;
      const caret = caretAt(el, { ...place, at: end }) ?? caretAt(el, { block: place.block });
      // An empty block has no text to measure
      const alone = !caret && el.querySelector(`[data-block="${CSS.escape(place.block)}"]`)?.getBoundingClientRect();
      if (caret || alone) {
        const { x, y, height } = own(caret ?? { x: (alone as DOMRect).x, y: (alone as DOMRect).y, width: 0, height: 20 });
        seen[id] = { x, y, height, flag: { x: 0, y: 0 }, passage };
      }
    }
    const flags = [...(layer.current?.querySelectorAll<HTMLElement>("[data-flag]") ?? [])].flatMap((f) => {
      const at = seen[f.dataset.flag!];
      return at ? [{ id: f.dataset.flag!, x: at.x, y: at.y, line: at.height, width: f.offsetWidth, height: f.offsetHeight }] : [];
    });
    const words = [...el.querySelectorAll("[data-suggestion]")].flatMap((c) => [...c.getClientRects()]).map(own);
    // The lines a name could cover. In a long text only those near a pointer are worth measuring
    const text = [...el.querySelectorAll<HTMLElement>("[data-block]")].flatMap((b) => {
      const box = own(b.getBoundingClientRect());
      return flags.some((f) => box.y < f.y + 80 && box.y + box.height > f.y - 40) ? [...b.querySelectorAll("[data-from], [data-adds]")].flatMap((n) => [...n.getClientRects()]).map(own) : [];
    });
    for (const [id, p] of placeFlags(flags, el.offsetWidth, words, text)) seen[id].flag = { x: p.x - seen[id].x, y: p.y - seen[id].y };

    const about: Picture["notes"] = {};
    const tall = new Map([...(notes.current?.children ?? [])].map((li) => [(li as HTMLElement).dataset.note, (li as HTMLElement).offsetHeight]));
    const wanted = latest.current.comments.map((c) => ({ id: c.id, at: caretAt(el, c), passage: passageOf(el, c).map(own) })).map((c) => ({ ...c, top: c.at ? own(c.at).y - 8 : 0, height: tall.get(c.id) ?? 0 })).sort((a, b) => a.top - b.top);
    const tops = stackNotes(wanted);
    wanted.forEach((c, i) => { about[c.id] = { top: tops[i], passage: c.passage }; });
    const lastOne = wanted.length - 1;
    const next: Picture = { cursors: seen, notes: about, reach: latest.current.beside && lastOne >= 0 ? tops[lastOne] + wanted[lastOne].height + 16 : 0, glide };
    setPicture((now) => {
      for (const id in seen) seen[id].fresh = !now.cursors[id];
      return JSON.stringify({ ...now, glide }) === JSON.stringify(next) ? now : next;
    });
  }, []);
  // The text, or somebody in it, changed. Measured before anyone sees the page
  useLayoutEffect(() => read(true), [read, blocks, suggestions, cursors, comments, agents, crowded, following]);
  // The page changed around them. Then a pointer doesn't travel, it stays on its word
  useLayoutEffect(() => read(false), [read, beside]);
  useEffect(() => {
    if (!page.current) return;
    const ro = new ResizeObserver(() => read(false));
    ro.observe(page.current);
    // Letters of another font are as wide as they like, and the page may still have the same size
    let gone = false;
    void document.fonts?.ready.then(() => !gone && read(false));
    return () => {
      gone = true;
      ro.disconnect();
    };
  }, [read, !!loading, !!error, !blocks.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const grown = useCallback(() => read(true), [read]);

  /* ---------- Following ---------- */

  const arrived = useRef(false);
  const pressed = useRef(false);
  const leader = following ? picture.cursors[following] : undefined;
  useEffect(() => {
    const el = box.current;
    if (!el || !leader) return;
    const y = leader.y;
    // It only travels when somebody asked for it or the agent moved. Otherwise the page opens where they are
    const smooth = pressed.current || (arrived.current && picture.glide);
    pressed.current = false;
    arrived.current = true;
    if (y > el.scrollTop + 32 && y + leader.height + 40 < el.scrollTop + el.clientHeight) return;
    // Its flag needs room as well, so it comes to stand in the upper half
    el.scrollTo?.({ top: Math.max(0, y - el.clientHeight * 0.4), behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto" });
  }, [following, leader?.y]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Only what a person does counts. Scrolling along sets off scroll events too */
  const mine = () => following && setFollowing(null);
  const SCROLLS = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "];

  /* ---------- Deciding ---------- */

  const chip = useRef<HTMLElement | null>(null);
  const asked = suggestions.find((s) => s.id === open);
  const fits = (s: CursorSuggestion) => fitsText(blocks.find((b) => b.id === s.block)?.text ?? "", s);
  const ready = suggestions.filter((s) => !s.writing && fits(s));
  // Only what is new is said. Everything that was there from the start is read in the text
  const told = useRef<Set<string> | null>(null);
  const [news, setNews] = useState("");
  useEffect(() => {
    const complete = suggestions.filter((s) => !s.writing);
    const fresh = told.current && complete.filter((s) => !told.current!.has(s.id));
    told.current = new Set(complete.map((s) => s.id));
    const s = fresh?.[fresh.length - 1];
    if (s) setNews(fresh.length > 1 ? `${fresh.length} new suggestions` : `${who.get(s.agent)?.name ?? "Somebody"} suggests ${inShort(s)}. ${s.note ?? ""}`.trim());
  }, [suggestions, who]);
  const goal = useRef<{ from: string; next?: string } | null>(null);
  const chips = () => [...(page.current?.querySelectorAll<HTMLElement>("[data-suggestion]") ?? [])];
  function decide(s: CursorSuggestion, what: "accept" | "dismiss") {
    const ids = chips().map((c) => c.dataset.suggestion!);
    goal.current = { from: s.id, next: ids[ids.indexOf(s.id) + 1] ?? ids[ids.indexOf(s.id) - 1] };
    void run(`${what} ${s.id}`, () => (what === "accept" ? onAccept! : onDismiss!)(s), { fallback: what === "accept" ? "It wasn't written into the text. Try again." : "It is still there. Try again.", done: () => setOpen(null) });
  }
  // The suggestion somebody has just decided is gone, and the focus with it. It goes on to the next one, for the next decision
  useLayoutEffect(() => {
    const g = goal.current;
    if (!g || suggestions.some((s) => s.id === g.from)) return;
    goal.current = null;
    const at = document.activeElement;
    if (at && at !== document.body && at !== heading.current && root.current?.contains(at) && !at.closest(".ds-cursors__ask")) return;
    (chips().find((c) => c.dataset.suggestion === g.next) ?? heading.current)?.focus({ preventScroll: true });
  }, [suggestions]);

  /* ---------- Drawing it ---------- */

  const frame = (children: ReactNode) => (
    <section ref={root} className={cx("ds-cursors", className)} aria-labelledby={`${uid}-t`}>
      <Style name="agent-cursors">{css}</Style>
      <header>
        <h3 id={`${uid}-t`} ref={heading} tabIndex={-1} title={title}>{title}</h3>
        {!loading && !error && (
          <>
            <Faces agents={agents.map((a) => who.get(a.id)!)} most={beside ? 6 : 3} cursors={cursors} following={following} onFollow={(id) => { pressed.current = true; setFollowing(id); }} />
            {onAcceptAll && ready.length > 1 ? <Button size="sm" variant="secondary" loading={busy === "all"} onClick={() => { setOpen(null); void run("all", () => onAcceptAll(ready), { fallback: "Not all of them were written into the text. Try again." }); }}>Accept all {ready.length}</Button> : suggestions.length > 0 && <span className="ds-cursors__count">{plural(suggestions.length, "suggestion")}</span>}
          </>
        )}
      </header>
      {children}
    </section>
  );
  if (error) return frame(<div className="ds-cursors__broken"><ChartError text={error} onRetry={onRetry} /></div>);
  if (loading) {
    return frame(
      <Loading className="ds-cursors__page ds-cursors__ghosts" label={`Loading ${title}`}>
        <Skeleton line={28} height={16} width="44%" />
        {["96%", "90%", "58%"].map((w) => <Skeleton key={w} line={24} height={11} width={w} />)}
      </Loading>,
    );
  }
  if (!blocks.length) return frame(<div className="ds-cursors__none"><EmptyState bare icon={null} title="Nothing written yet" text="The text grows here, with everyone who works on it." /></div>);

  const groups: CursorBlock[][] = [];
  for (const b of blocks) {
    const last = groups[groups.length - 1];
    if (b.kind === "item" && last?.[0].kind === "item") last.push(b);
    else groups.push([b]);
  }
  const text = (b: CursorBlock) => {
    const pieces = cutText(b.text, suggestions.filter((s) => s.block === b.id));
    return (
      <>
        {pieces.map((p) => p.suggestion ? (
          <Suggestion
            key={p.suggestion.id} suggestion={p.suggestion} from={p.from} gone={p.text} fits={fits(p.suggestion)} agent={who.get(p.suggestion.agent)} dim={!!following && following !== p.suggestion.agent} open={open === p.suggestion.id}
            chip={open === p.suggestion.id ? chip : undefined} onOpen={() => { clearError(); setOpen(open === p.suggestion.id ? null : p.suggestion.id); }} onGrow={grown}
          />
        ) : <span key={`t${p.from}`} data-from={p.from}>{p.text}</span>)}
        {/* An empty line keeps its height, and a pointer can stand in it */}
        {!pieces.length && "\u200b"}
      </>
    );
  };
  const block = (b: CursorBlock) => {
    const own = { "data-block": b.id, "data-kind": b.kind ?? "paragraph", dir: "auto" };
    if (b.kind === "title") return <h4 key={b.id} {...own}>{text(b)}</h4>;
    if (b.kind === "heading") return <h5 key={b.id} {...own}>{text(b)}</h5>;
    if (b.kind === "code") return <pre key={b.id} {...own} dir="ltr"><code>{text(b)}</code></pre>;
    return <p key={b.id} {...own}>{text(b)}</p>;
  };
  const wrong = failed?.action === "all" ? failed.text : undefined;
  return frame(
    <>
      {wrong && <p className="ds-cursors__error" role="alert">{wrong}</p>}
      <div
        ref={box} className="ds-cursors__box" style={{ maxHeight: height }} tabIndex={0} role="region" aria-label={`Text of ${title}`} data-beside={(beside && comments.length > 0) || undefined} onWheel={mine} onTouchMove={mine}
        onKeyDown={(e) => { if (SCROLLS.includes(e.key) && (e.key !== " " || e.target === e.currentTarget)) mine(); }} onPointerDown={(e) => { if (e.target === e.currentTarget) mine(); }}
      >
        <div ref={page} className="ds-cursors__page" style={{ minHeight: picture.reach || undefined }}>
          {/* Behind the words: what somebody selected, and what a comment is about */}
          <div className="ds-cursors__marks" aria-hidden="true">
            {comments.flatMap((c) => picture.notes[c.id]?.passage.map((r, i) => <i key={`${c.id}${i}`} data-note="" data-near={near === c.id || undefined} style={{ ...boxOf(r), "--who": who.get(c.agent)?.color } as CSSProperties} />))}
            {here.flatMap((a) => picture.cursors[a.id]?.passage.map((r, i) => <i key={`${a.id}${i}`} data-dim={(following && following !== a.id) || undefined} style={{ ...boxOf(r), "--who": who.get(a.id)!.color } as CSSProperties} />))}
          </div>
          {groups.map((g) => (g[0].kind === "item" ? <ul key={g[0].id}>{g.map((b) => <li key={b.id} data-block={b.id} data-kind="item" dir="auto">{text(b)}</li>)}</ul> : <Fragment key={g[0].id}>{block(g[0])}</Fragment>))}
          <div ref={layer} className="ds-cursors__layer" aria-hidden="true" data-still={!picture.glide || undefined}>
            {here.map((a) => {
              const p = picture.cursors[a.id];
              const c = cursors[a.id]!;
              return (
                <div key={a.id} className="ds-cursors__cursor" data-cursor={a.id} data-fresh={!p || p.fresh || undefined} data-dim={(following && following !== a.id) || undefined} style={{ "--who": who.get(a.id)!.color, transform: p ? `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)` : undefined, visibility: p ? undefined : "hidden" } as CSSProperties}>
                  <i style={{ height: p?.height }} />
                  <svg width={14} height={16} viewBox="0 0 14 16" style={{ transform: `translate(1px, ${(p?.height ?? 20) - 7}px)` }}><path d="M2.2 2.6c-.3-.8.5-1.6 1.3-1.2l8.6 4.2c.9.4.8 1.7-.1 2L8.4 8.8c-.3.1-.6.3-.7.6l-1.5 3.4c-.4.9-1.6.8-1.9-.1Z" /></svg>
                  <span data-flag={a.id} style={{ transform: `translate(${(p?.flag.x ?? 0).toFixed(1)}px, ${(p?.flag.y ?? 0).toFixed(1)}px)` }}>
                    <AgentMark id={a.id} color="var(--who)" size={12} /><b>{a.name}</b>{c.doing && (!crowded || following === a.id) && <em>{c.doing}</em>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        {comments.length > 0 && (
          <ul ref={notes} className="ds-cursors__notes" aria-label="Comments">
            {comments.map((c) => {
              const a = who.get(c.agent);
              const quote = c.select ? blocks.find((b) => b.id === c.block)?.text.slice(c.at, c.at + c.select) : undefined;
              return (
                <li key={c.id} data-note={c.id} style={beside ? { top: picture.notes[c.id]?.top ?? 0 } : undefined} onPointerEnter={() => setNear(c.id)} onPointerLeave={() => setNear(null)} onFocus={() => setNear(c.id)} onBlur={() => setNear(null)}>
                  <div><AgentMark id={c.agent} color={a?.color} size={14} /><b title={a?.name}>{a?.name ?? "Unknown"}</b>{onResolve && <IconButton size="sm" icon={CheckmarkCircle02Icon} label={`Resolve the comment from ${a?.name ?? "Unknown"}`} disabled={!!rows.busy[c.id]} onClick={() => void rows.run(c.id, "resolve", () => onResolve(c), { fallback: "It wasn't resolved. Try again.", done: () => heading.current?.focus({ preventScroll: true }) })} />}</div>
                  {quote && <q>{cut(quote, 80)}</q>}
                  <p dir="auto">{c.text}</p>
                  {rows.errors[c.id] && <p className="ds-cursors__wrong" role="alert">{rows.errors[c.id].text}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <Ask
        suggestion={asked} chip={chip} agent={who.get(asked?.agent ?? "")} fits={!!asked && fits(asked)} onClose={() => setOpen(null)}
        busy={busy} error={asked && failed?.action.endsWith(` ${asked.id}`) ? failed.text : undefined} onDecide={decide} can={{ accept: !!onAccept, dismiss: !!onDismiss }}
      />
      <Announce>{news}</Announce>
    </>,
  );
}

const boxOf = (r: Rect) => ({ transform: `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)`, width: r.width, height: r.height });

/* ---------- A suggestion in the text ---------- */

type Colored = Pick<Agent, "id" | "name"> & { color: string };

function Suggestion({ suggestion: s, from, gone, fits, agent, dim, open, chip, onOpen, onGrow }: {
  suggestion: CursorSuggestion; from: number; gone: string; fits: boolean; agent?: Colored; dim: boolean; open: boolean; chip?: RefObject<HTMLElement | null>; onOpen: () => void; onGrow: () => void;
}) {
  const words = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const { visible } = useCalmText(words, s.insert ?? "", s.writing ? "streaming" : "done");
  // Without motion nothing types itself: the words come when all of them are there
  const adds = still ? (s.writing ? "" : (s.insert ?? "")) : visible;
  useLayoutEffect(onGrow, [adds, onGrow]);
  const name = agent?.name ?? "Somebody";
  const key = (e: KeyboardEvent) => {
    if ((e.key !== "Enter" && e.key !== " ") || e.target !== e.currentTarget) return;
    e.preventDefault();
    onOpen();
  };
  return (
    <span
      ref={chip} className="ds-cursors__change" role="button" tabIndex={0} data-suggestion={s.id} data-open={open || undefined} data-dim={dim || undefined} data-stale={!fits || undefined} aria-haspopup="dialog" aria-expanded={open}
      aria-label={s.writing ? `${name} is writing a suggestion` : `${name} suggests ${inShort(s)}`} style={{ "--who": agent?.color } as CSSProperties} onClick={onOpen} onKeyDown={key}
    >
      {gone && <del data-from={from}>{gone}</del>}
      <ins ref={words as RefObject<HTMLModElement | null>} data-adds={s.id}>{adds}</ins>
      {/* Something to press while there are no words yet */}
      {!gone && !adds && <span className="ds-cursors__soon">…</span>}
    </span>
  );
}

/** What it says and what can be done with it. Outside of the text, because a paragraph can't hold a window */
function Ask({ suggestion: s, chip, fits, agent, onClose, busy, error, onDecide, can }: { suggestion?: CursorSuggestion; chip: RefObject<HTMLElement | null>; fits: boolean; agent?: Colored; onClose: () => void; busy: string | null; error?: string; onDecide: (s: CursorSuggestion, what: "accept" | "dismiss") => void; can: { accept: boolean; dismiss: boolean } }) {
  const name = agent?.name ?? "Somebody";
  return (
    <Popover className="ds-cursors__ask" open={!!s} onClose={onClose} anchor={chip} width={260} aria-label={`Suggestion from ${name}`}>
      {s && (
        <>
          <div className="ds-cursors__by"><AgentMark id={s.agent} color={agent?.color} size={14} /><b title={name}>{name}</b></div>
          {!fits && <p>The text has changed since, so this can't be put in any more. It was {inShort(s)}.</p>}
          {fits && s.writing && <p>Still writing. You can decide when it is done.</p>}
          {s.note && <p dir="auto">{s.note}</p>}
          {error && <p className="ds-cursors__wrong" role="alert">{error}</p>}
          <footer>
            {can.accept && fits && !s.writing && <Button size="sm" loading={busy === `accept ${s.id}`} onClick={() => onDecide(s, "accept")}>Accept</Button>}
            {can.dismiss && <Button size="sm" variant="secondary" loading={busy === `dismiss ${s.id}`} onClick={() => onDecide(s, "dismiss")}>Dismiss</Button>}
          </footer>
        </>
      )}
    </Popover>
  );
}

/* ---------- Who is here ---------- */

function Faces({ agents, most, cursors, following, onFollow }: { agents: Colored[]; most: number; cursors: NonNullable<AgentCursorsProps["cursors"]>; following: string | null; onFollow: (id: string | null) => void }) {
  const [all, setAll] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  // Whoever is followed is always in sight
  const first = agents.length <= most + 1 ? agents : agents.filter((a, i) => i < most || a.id === following);
  const says = (a: Colored) => cursors[a.id]?.doing ?? (cursors[a.id] ? "In the text" : "Not in the text");
  const face = (a: Colored, row?: boolean) => (
    <button key={a.id} type="button" className={row ? "ds-cursors__row" : "ds-cursors__face"} aria-pressed={following === a.id} aria-label={row ? undefined : `Follow ${a.name}, ${says(a)}`} data-away={!cursors[a.id] || undefined} style={{ "--who": a.color } as CSSProperties} onClick={() => onFollow(following === a.id ? null : a.id)}>
      <AgentMark id={a.id} color={a.color} working={!!cursors[a.id]?.doing && !row} />{row && <><b>{a.name}</b><span>{says(a)}</span></>}
    </button>
  );
  if (!agents.length) return null;
  return (
    <div className="ds-cursors__faces" role="group" aria-label="Follow an agent">
      {first.map((a) => <Tooltip key={a.id} content={following === a.id ? `Stop following ${a.name}` : `${a.name}: ${says(a)}`} side="bottom">{face(a)}</Tooltip>)}
      {agents.length > first.length && (
        <>
          <button ref={more} type="button" className="ds-cursors__more" aria-haspopup="dialog" aria-expanded={all} aria-label={`Show all ${agents.length} agents`} onClick={() => setAll(!all)}>+{agents.length - first.length}</button>
          <Popover className="ds-cursors__all" open={all} onClose={() => setAll(false)} anchor={more} align="end" width={280} aria-label="All agents">{agents.map((a) => face(a, true))}</Popover>
        </>
      )}
    </div>
  );
}

const css = `
.ds-cursors { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-cursors :is(h3, h4, h5, p, ul, pre) { margin: 0; }
.ds-cursors b { font-weight: 500; }
.ds-cursors > header { display: flex; align-items: center; gap: 10px; box-sizing: border-box; min-height: 40px; padding: 5px 8px 5px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-cursors h3 { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-cursors h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; border-radius: 2px; }
.ds-cursors > header > button { flex: none; }
.ds-cursors__count { flex: none; padding-inline-end: 8px; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-cursors__faces { display: flex; flex: none; gap: 2px; }
.ds-cursors__face, .ds-cursors__more, .ds-cursors__row { all: unset; box-sizing: border-box; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.ds-cursors__face, .ds-cursors__more { display: grid; place-items: center; min-width: 28px; height: 28px; border-radius: 50%; }
.ds-cursors__more { padding: 0 4px; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-cursors__row { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; padding: 0 8px; border-radius: var(--ds-radius); }
.ds-cursors__row > span { flex: 1 0 auto; max-width: 50%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; text-align: end; color: var(--ds-muted); }
.ds-cursors__row > b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (hover: hover) { :is(.ds-cursors__face, .ds-cursors__more, .ds-cursors__row):hover { background: var(--ds-subtle); } }
:is(.ds-cursors__face, .ds-cursors__more, .ds-cursors__row):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-cursors__face[aria-pressed="true"] { background: color-mix(in srgb, var(--who) 16%, var(--ds-surface)); box-shadow: inset 0 0 0 1.5px var(--who); }
.ds-cursors__row[aria-pressed="true"] { background: var(--ds-subtle-strong); }
.ds-cursors__face[data-away] > .ds-mark { opacity: 0.4; }
.ds-cursors__all { max-height: 320px; overflow: auto; }
.ds-cursors__box { position: relative; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; border-radius: 0 0 var(--ds-radius-lg) var(--ds-radius-lg); }
.ds-cursors__box:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-cursors__box[data-beside] { display: grid; grid-template-columns: minmax(0, 1fr) 232px; }
.ds-cursors__page { position: relative; isolation: isolate; box-sizing: border-box; min-width: 0; padding: 24px 32px 44px; font-size: 14px; line-height: 24px; overflow-wrap: anywhere; }
.ds-cursors__page > * + :is(p, ul, pre) { margin-top: 12px; }
.ds-cursors h4 { font-size: 20px; line-height: 28px; font-weight: 500; }
.ds-cursors h5 { margin-top: 20px; font-size: 14px; line-height: 24px; font-weight: 500; }
.ds-cursors__page > h5 + :is(p, ul, pre) { margin-top: 4px; }
.ds-cursors .ds-cursors__marks + h5 { margin-top: 0; }
.ds-cursors__page > ul { padding-inline-start: 20px; }
.ds-cursors__page > ul > li + li { margin-top: 4px; }
.ds-cursors__page > ul > li::marker { color: var(--ds-muted); }
.ds-cursors pre { padding: 12px 14px; border-radius: var(--ds-radius); background: var(--ds-subtle); font: 400 12px/20px var(--ds-font-mono); white-space: pre-wrap; }
.ds-cursors pre code { font: inherit; }
/* What belongs to an agent has its color, and the words keep the ink */
.ds-cursors__change { border-radius: 3px; outline: none; cursor: pointer; box-decoration-break: clone; -webkit-box-decoration-break: clone; background: color-mix(in srgb, var(--who) 10%, transparent); transition: opacity var(--ds-dur-3) ease, background var(--ds-dur-2) ease; }
.ds-cursors__change:hover, .ds-cursors__change[data-open] { background: color-mix(in srgb, var(--who) 22%, transparent); }
.ds-cursors__change:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-cursors__change > del { color: var(--ds-muted); text-decoration: line-through; text-decoration-color: var(--who); }
.ds-cursors__change > ins { text-decoration: underline; text-decoration-color: var(--who); text-decoration-thickness: 1.5px; text-underline-offset: 4px; }
.ds-cursors__change > del + ins:not(:empty) { margin-inline-start: 4px; }
.ds-cursors__change[data-stale] { margin-inline-end: 4px; }
.ds-cursors__change[data-stale] { background: var(--ds-subtle); }
.ds-cursors__change[data-stale] > ins { color: var(--ds-muted); text-decoration-style: dashed; }
.ds-cursors__soon { padding: 0 4px; color: var(--ds-muted); }
.ds-cursors__marks { position: absolute; z-index: -1; inset: 0; margin: 0 !important; pointer-events: none; }
.ds-cursors__marks > i { position: absolute; top: 0; left: 0; border-radius: 2px; background: color-mix(in srgb, var(--who) 20%, transparent); transition: opacity var(--ds-dur-3) ease; }
.ds-cursors__marks > i[data-note] { border-radius: 0; background: none; box-shadow: inset 0 -1.5px color-mix(in srgb, var(--who) 55%, transparent); }
.ds-cursors__marks > i[data-near] { background: color-mix(in srgb, var(--who) 16%, transparent); }
.ds-cursors__layer { position: absolute; z-index: 1; inset: 0; margin: 0 !important; overflow: clip; pointer-events: none; }
.ds-cursors__cursor { position: absolute; top: 0; left: 0; }
.ds-cursors__cursor, .ds-cursors__cursor > span { transition: transform var(--ds-dur-5) var(--ds-ease), opacity var(--ds-dur-3) ease; }
:is(.ds-cursors__layer[data-still] .ds-cursors__cursor, .ds-cursors__cursor[data-fresh]), :is(.ds-cursors__layer[data-still] .ds-cursors__cursor, .ds-cursors__cursor[data-fresh]) > span { transition: opacity var(--ds-dur-3) ease; }
.ds-cursors__cursor > i { position: absolute; top: 0; left: -1px; width: 2px; border-radius: 1px; background: var(--who); }
.ds-cursors__cursor > svg { position: absolute; top: 0; left: 0; overflow: visible; fill: var(--who); stroke: var(--ds-surface); stroke-width: 1.25; paint-order: stroke; }
.ds-cursors__cursor > span { position: absolute; top: 0; left: 0; display: flex; align-items: center; gap: 5px; box-sizing: border-box; max-width: 220px; height: 20px; padding: 0 7px 0 5px; border-radius: 10px; background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; font-size: 11px; line-height: 16px; white-space: nowrap; }
.ds-cursors__cursor > span > :is(b, em) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-cursors__cursor > span > b { flex: 0 0 auto; max-width: 110px; }
.ds-cursors__cursor em { font-style: normal; color: var(--ds-muted); }
/* Whoever looks at a suggestion sees all of its words */
.ds-cursors__page:has(.ds-cursors__change:is(:hover, :focus-visible, [data-open])) .ds-cursors__cursor > span { opacity: 0.15; }
.ds-cursors [data-dim] { opacity: 0.25; }
.ds-cursors__change[data-dim] { opacity: 0.6; }
.ds-cursors__notes { position: relative; padding: 0; list-style: none; }
.ds-cursors__notes > li { display: grid; gap: 2px; box-sizing: border-box; padding: 6px 6px 8px 12px; border-radius: var(--ds-radius); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-cursors__box[data-beside] .ds-cursors__notes > li { position: absolute; inset-inline: 0 16px; }
.ds-cursors__box[data-beside] .ds-cursors__notes q { display: none; }
.ds-cursors__notes > li > div, .ds-cursors__by { display: flex; align-items: center; gap: 7px; min-height: 24px; }
.ds-cursors__notes b, .ds-cursors__by b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-cursors__notes p, .ds-cursors__notes q { padding-inline-end: 6px; font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.ds-cursors__notes q { padding-inline-start: 8px; border-inline-start: 2px solid var(--ds-border-strong); quotes: none; color: var(--ds-muted); }
.ds-cursors__box:not([data-beside]) > .ds-cursors__notes { display: grid; gap: 8px; padding: 16px; border-top: 0.5px solid var(--ds-border); }
.ds-cursors__ask p { margin: 0; overflow-wrap: anywhere; color: var(--ds-muted); }
.ds-cursors__ask b { font-weight: 500; }
.ds-cursors__ask footer { display: flex; gap: 6px; margin-top: 10px; }
.ds-cursors .ds-cursors__wrong, .ds-cursors__ask .ds-cursors__wrong { color: var(--ds-danger); }
.ds-cursors__error { padding: 8px 16px; color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-cursors__broken { padding: 12px; }
.ds-cursors__none { padding: 40px 16px 44px; }
.ds-cursors__ghosts > * { margin-top: 0 !important; }
@container (max-width: 520px) { .ds-cursors__page { padding: 16px 16px 44px; } .ds-cursors__count { display: none; } .ds-cursors > header { gap: 6px; } }
@media (pointer: coarse) { .ds-cursors__face, .ds-cursors__more { min-width: 32px; height: 32px; } .ds-cursors__row { min-height: 40px; } }
@media (prefers-reduced-motion: reduce) { .ds-cursors__cursor, .ds-cursors__cursor > span { transition: opacity var(--ds-dur-2) ease; } }
`;
