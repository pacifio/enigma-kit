"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorText } from "./action";
import { Style } from "./ui";

/* Finding things by name in fields, menus and palettes: one way to match, to rank, to mark and to ask a server. */

/** Case and accents don't count: "bjorn" finds Björn. Only Latin, Greek and Cyrillic accents – in Bangla or Hindi they are vowels */
export const foldText = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase();

/** Where `query` sits in `text` and how good that is: 0 its start, 1 the start of a word, 2 anywhere */
export function findMatch(text: string, query: string): { rank: 0 | 1 | 2; from: number; to: number } | null {
  const t = foldText(text);
  const q = foldText(query.trim());
  const first = q ? t.indexOf(q) : -1;
  if (first < 0) return null;
  let from = first;
  while (from > 0 && /[\p{L}\p{M}\p{N}]/u.test(t[from - 1])) from = t.indexOf(q, from + 1);
  const rank = first === 0 ? 0 : from > 0 ? 1 : 2;
  if (rank !== 1) from = first;
  return { rank, from, to: from + q.length };
}

/** Best match first, then the order they came in. Several words may be spread over the label, the hint and the keywords */
export function rankBy<T>(items: T[], query: string, textOf: (item: T) => { label: string; more?: string }, tie: (a: T, b: T) => number = () => 0): T[] {
  if (!query.trim()) return items;
  const words = query.trim().split(/\s+/);
  return items
    .map((item, i) => {
      const { label, more = "" } = textOf(item);
      const hit = findMatch(label, query);
      return { item, i, rank: hit ? hit.rank : words.every((w) => findMatch(`${label} ${more}`, w)) ? 3 : 4 };
    })
    .filter((x) => x.rank < 4)
    .sort((a, b) => a.rank - b.rank || tie(a.item, b.item) || a.i - b.i)
    .map((x) => x.item);
}

/** The found part of a name, a little firmer than the rest */
export function Marked({ text, query }: { text: string; query: string }) {
  const hit = findMatch(text, query);
  // Letters that fold into two would shift the mark – then there is none
  if (!hit || foldText(text).length !== text.length) return <span>{text}</span>;
  return <span><Style name="found">{foundCss}</Style>{text.slice(0, hit.from)}<mark className="ds-found">{text.slice(hit.from, hit.to)}</mark>{text.slice(hit.to)}</span>;
}

const foundCss = `
.ds-found { font-weight: 500; color: inherit; background: none; text-decoration: underline; text-decoration-color: var(--ds-placeholder); text-underline-offset: 3px; }
`;

/**
 * Asks somewhere else and keeps only the answer to the newest question. The items of the last answer stay until the
 * next one is there; an empty question brings back null, for the caller's own list.
 */
export function useSearch<T>(search?: (query: string, signal: AbortSignal) => Promise<T[]>) {
  const [state, setState] = useState<{ items: T[] | null; pending: boolean; error: string | null }>({ items: null, pending: false, error: null });
  const turn = useRef<AbortController | null>(null);
  const latest = useRef(search);
  latest.current = search;
  useEffect(() => () => {
    turn.current?.abort();
    turn.current = null;
  }, []);
  const ask = useCallback((query: string) => {
    if (!latest.current) return;
    turn.current?.abort();
    turn.current = null;
    if (!query) return setState({ items: null, pending: false, error: null });
    const mine = (turn.current = new AbortController());
    setState((s) => ({ ...s, pending: true, error: null }));
    new Promise<T[]>((ok) => ok(latest.current!(query, mine.signal))).then(
      (items) => turn.current === mine && setState({ items, pending: false, error: null }),
      (e) => turn.current === mine && setState((s) => ({ ...s, pending: false, error: errorText(e, "The search didn't answer.") })),
    );
  }, []);
  return useMemo(() => ({ ...state, ask }), [state, ask]);
}

/** Scrolls the list so that the row with this data-index is in sight, with the title above it if there is one */
export function reveal(list: HTMLElement | null, index: number) {
  const row = list?.querySelector<HTMLElement>(`[data-index="${index}"]`);
  if (!list || !row) return;
  const above = index === 0 ? 0 : row.offsetTop - 28;
  if (above < list.scrollTop) list.scrollTop = above;
  else if (row.offsetTop + row.offsetHeight + 4 > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight + 4 - list.clientHeight;
}

/** Cuts a text at its matches. A word matches from its start and is marked as a whole: "refund" is found in "refunds" but not in "nonrefundable" */
export function cutAtWords(text: string, words: readonly string[]): { text: string; hit: boolean }[] {
  const folded = foldText(text);
  const all = words.map((w) => foldText(w.trim())).filter(Boolean).sort((a, b) => b.length - a.length);
  // Letters that fold into two would shift the marks – then there are none
  if (!all.length || folded.length !== text.length) return [{ text, hit: false }];
  const find = new RegExp(`(?<![\\p{L}\\p{N}])(?:${all.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})[\\p{L}\\p{N}]*`, "gu");
  const out: { text: string; hit: boolean }[] = [];
  let at = 0;
  for (const m of folded.matchAll(find)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index), hit: false });
    out.push({ text: text.slice(m.index, (at = m.index + m[0].length)), hit: true });
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false });
  return out;
}
