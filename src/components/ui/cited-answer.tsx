"use client";

import { ArrowDown01Icon, ArrowUp01Icon } from "@hugeicons/core-free-icons";
import { useId, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { Announce, cx, Fold, Hidden, plural, prefersReducedMotion, Style, useControllable, useRoving } from "@/kernel";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Cited Answer – a finished answer to check against its sources, sentence by sentence.
 * Built for this kit from specs/components/cited-answer.md.
 *
 * ai-answer is for reading along: Markdown that streams, a number after a word, a card that peeks out. This one is for
 * the moment after, when somebody has to vouch for it. So it takes sentences that carry their source ids, and both
 * directions work: from a sentence to the very passage it rests on, and from a source to every sentence that uses it.
 * What has no source isn't hidden in the crowd, it is counted. Nothing here guesses: ids that point nowhere are
 * dropped, and only the words marked inside a passage are found by comparing, when nobody said which ones matter.
 */

export type CitedSegment = {
  /** One sentence, or a part of one that has its own source */
  text: string;
  /** Ids of its sources. Leave it out if there are none */
  cite?: string[];
  /** Starts a new paragraph */
  paragraph?: boolean;
};
export type CitedSource = {
  id: string;
  title: string;
  /** Where it is from, short: "Handbook" */
  name: string;
  /** Only http and https become links */
  href?: string;
  /** "18 Sep 2026" */
  date?: string;
  /** 14px, before the name */
  icon?: ReactNode;
  /** The passage the answer was written from */
  quote?: string;
  /** The words in it that matter. Without them, the ones it shares with its sentences are marked */
  highlight?: string[];
};

export type CitedAnswerProps = {
  question?: string;
  segments: CitedSegment[];
  /** Their order gives them their numbers */
  sources: CitedSource[];
  /** Id of the source whose passage is unfolded, or null */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** After Copy, with the text that was copied */
  onCopy?: (text: string) => void;
  /** Sources before "+4" */
  limit?: number;
  loading?: boolean;
  className?: string;
};

const web = (href?: string) => (href && /^https?:\/\//i.test(href) ? href : undefined);
const COMMON = new Set("about after again before being between could every first other should since their there these those under until where which while would".split(" "));
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The passage in pieces, every second one marked: the given phrases, or the longer words and the numbers it shares
 * with the sentences that cite it. Neighbors become one mark, or the passage would look like a ransom note.
 */
export function markPassage(quote: string, sentences: readonly string[], phrases?: readonly string[]): string[] {
  const wanted = phrases?.filter(Boolean).map((p) => escape(p.trim()).replace(/\s+/g, "\\s+"))
    ?? [...new Set(sentences.join(" ").toLowerCase().match(/\d[\d.,:]*\d|\d|\p{L}{5,}/gu) ?? [])].filter((w) => !COMMON.has(w)).map(escape);
  if (!wanted.length) return [quote];
  const word = `(?<![\\p{L}\\d])(?:${wanted.sort((a, b) => b.length - a.length).join("|")})(?![\\p{L}\\d])`;
  return quote.split(new RegExp(`(${word}(?:[\\s,–-]+${word})*)`, "giu"));
}

/** What the text says about its sources, once: who is cited where, and how much has none */
export function citations(segments: readonly CitedSegment[], sources: readonly CitedSource[]) {
  const known = new Set(sources.map((s) => s.id));
  const cites = segments.map((s) => [...new Set(s.cite ?? [])].filter((id) => known.has(id)));
  const uses = new Map(sources.map((s) => [s.id, cites.flatMap((c, i) => (c.includes(s.id) ? [i] : []))]));
  const said = segments.flatMap((s, i) => (/[\p{L}\d]/u.test(s.text) ? [i] : []));
  return { cites, uses, sentences: said.length, bare: said.filter((i) => !cites[i].length).length };
}

export function CitedAnswer({ question, segments, sources, open: openProp, defaultOpen = null, onOpenChange, onCopy, limit = 5, loading, className }: CitedAnswerProps) {
  const uid = useId();
  const [open, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  // What is pointed at or focused. Without a segment it is a source as a whole
  const [at, setAt] = useState<{ source: string; segment?: number } | null>(null);
  // Which of its sentences the open source was asked about, or taken to last
  const [use, setUse] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const [copied, setCopied] = useState(false);
  const [said, setSaid] = useState("");
  const root = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { cites, uses, sentences, bare } = useMemo(() => citations(segments, sources), [segments, sources]);

  const source = sources.find((s) => s.id === open);
  // Folding shut, it still shows what it showed
  const last = useRef(source);
  if (source) last.current = source;
  const shown = source ?? last.current;
  const places = shown ? uses.get(shown.id) ?? [] : [];
  const lit = at ?? (source ? { source: source.id, segment: use ?? undefined } : null);
  const isLit = (i: number) => !!lit && (lit.segment === undefined ? cites[i].includes(lit.source) : lit.segment === i);

  // An open source that would be behind "+4" is shown
  const chips = all || sources.findIndex((s) => s.id === open) >= limit ? sources : sources.slice(0, limit);
  const more = sources.length > limit && !(chips.length > limit && !all);
  const keys = useRoving(chips.length + (more ? 1 : 0), { orientation: "horizontal" });
  const numberOf = (id: string) => sources.findIndex((s) => s.id === id) + 1;
  const nameOf = (s: CitedSource) => `Source ${numberOf(s.id)}: ${s.name}, ${s.title}`;

  const glide = (el: Element | null | undefined) => el?.scrollIntoView?.({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  const opened = useRef(false);
  useLayoutEffect(() => {
    // Under a long answer the passage may unfold out of sight. It has no height yet, so its end is what has to fit
    if (opened.current) panel.current?.addEventListener("transitionend", () => glide(panel.current), { once: true });
    opened.current = false;
  });

  function toggle(id: string, el: HTMLElement, segment?: number) {
    const shut = open === id && (segment === undefined || segment === use);
    opener.current = el;
    opened.current = !shut;
    setCopied(false);
    setSaid("");
    setUse(shut ? null : (segment ?? null));
    setOpen(shut ? null : id);
  }
  function jump(by: number) {
    const now = use === null ? (by > 0 ? -1 : places.length) : places.indexOf(use);
    const next = places[(now + by + places.length) % places.length];
    setUse(next);
    glide(root.current?.querySelector(`[data-segment="${next}"]`));
    setSaid(segments[next].text.trim());
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !source || e.defaultPrevented) return;
    e.preventDefault();
    const inside = panel.current?.contains(document.activeElement);
    setOpen(null);
    setUse(null);
    if (inside) opener.current?.focus();
  }
  const point = (id: string, segment?: number) => ({
    onPointerEnter: () => setAt({ source: id, segment }),
    onPointerLeave: () => setAt(null),
    onFocus: (e: FocusEvent<HTMLElement>) => e.currentTarget.matches(":focus-visible") && setAt({ source: id, segment }),
    onBlur: () => setAt(null),
  });

  if (loading) {
    return (
      <Loading className={cx("ds-cited", className)} label="Loading the answer">
        <Style name="cited-answer">{css}</Style>
        <div className="ds-cited__text">{["96%", "100%", "88%", "54%"].map((w) => <Skeleton key={w} line={21} width={w} />)}</div>
        <div className="ds-cited__sources">{[104, 88, 120].map((w) => <Skeleton key={w} width={w} height={28} radius={7} />)}</div>
      </Loading>
    );
  }

  const paragraphs: number[][] = [];
  segments.forEach((s, i) => (i === 0 || s.paragraph ? paragraphs.push([i]) : paragraphs[paragraphs.length - 1].push(i)));
  const quote = shown?.quote ? markPassage(shown.quote, (use !== null && places.includes(use) ? [use] : places).map((i) => segments[i].text), shown.highlight) : null;
  const href = web(shown?.href);
  return (
    <article ref={root} className={cx("ds-cited", className)} aria-label={question ? `Answer to: ${question}` : "Answer"} onKeyDown={onKeyDown}>
      <Style name="cited-answer">{css}</Style>
      {/* A source as a whole is pointed at: everything it doesn't back up steps back */}
      <div className="ds-cited__text" data-dim={(at && at.segment === undefined) || undefined}>
        {question && <h3>{question}</h3>}
        {!sentences && <p className="ds-cited__quiet">No answer came back. Ask again, or put the question another way.</p>}
        {sentences > 0 && paragraphs.map((p) => (
          <p key={p[0]} dir="auto">
            {p.map((i) => {
              const [, before, text, after] = segments[i].text.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
              return (
                <span key={i}>
                  {before}
                  <span className="ds-cited__said" data-segment={i} data-lit={isLit(i) || undefined}>{text}</span>
                  {cites[i].map((id, k) => {
                    const s = sources[numberOf(id) - 1];
                    const isOpen = open === id && (use === null || use === i);
                    return (
                      // Not a <button>, which is a box a line may break before. Word joiners keep it with the last word,
                      // and a long row of them may still break after every sixth
                      <span key={id}>{k && k % 6 === 0 ? "\u200b" : "\u2060"}<span
                        role="button" tabIndex={0} className="ds-cited__mark" aria-label={nameOf(s)} aria-expanded={isOpen} aria-controls={`${uid}-p`} data-on={(isLit(i) && lit?.source === id) || undefined} {...point(id, i)}
                        onClick={(e) => toggle(id, e.currentTarget, i)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(id, e.currentTarget, i); } }}
                      >{numberOf(id)}</span></span>
                    );
                  })}
                  {after}
                </span>
              );
            })}
          </p>
        ))}
      </div>
      {sources.length > 0 && (
        <div className="ds-cited__sources" role="group" aria-label="Sources">
          {chips.map((s, i) => {
            const roving = keys.item(i);
            const pointing = point(s.id);
            return (
              <button
                key={s.id} type="button" className="ds-cited__chip" aria-label={`${nameOf(s)}, used in ${plural(uses.get(s.id)!.length, "sentence")}`} aria-expanded={open === s.id} aria-controls={`${uid}-p`} data-on={lit?.source === s.id || undefined} title={s.title}
                {...roving} {...pointing} onFocus={(e) => { roving.onFocus(); pointing.onFocus(e); }} onClick={(e) => toggle(s.id, e.currentTarget)}
              >
                <span className="ds-cited__n">{i + 1}</span>{s.icon}<span>{s.name}</span>
              </button>
            );
          })}
          {more && <button type="button" className="ds-cited__chip" aria-expanded={all} aria-label={all ? "Show fewer sources" : `${sources.length - limit} more sources`} {...keys.item(chips.length)} onClick={() => setAll(!all)}>{all ? "Fewer" : `+${sources.length - limit}`}</button>}
        </div>
      )}
      <div ref={panel} id={`${uid}-p`}>
        <Fold open={!!source}>
          {shown && (
            <section className="ds-cited__passage" key={shown.id} aria-label={nameOf(shown)}>
              <header>
                <h4>{shown.title}</h4>
                <p>{[shown.name, shown.date].filter(Boolean).join(", ")}</p>
              </header>
              {quote ? <blockquote dir="auto">{quote.map((t, i) => (i % 2 ? <mark key={i}>{t}</mark> : t))}</blockquote> : <p className="ds-cited__quiet">The passage wasn't kept. Open the source to check it yourself.</p>}
              <footer>
                <span className="ds-cited__uses">
                  {!places.length ? "Not used in the answer" : <span>{use !== null && places.length > 1 ? <><Hidden>Sentence </Hidden>{places.indexOf(use) + 1} of {plural(places.length, "sentence")}</> : `Used in ${plural(places.length, "sentence")}`}</span>}
                  {places.length > 1 && <IconButton size="sm" icon={ArrowUp01Icon} label="Previous sentence that uses it" onClick={() => jump(-1)} />}
                  {places.length > 0 && <IconButton size="sm" icon={ArrowDown01Icon} label={places.length > 1 ? "Next sentence that uses it" : "Go to the sentence that uses it"} onClick={() => jump(1)} />}
                </span>
                {shown.quote && (
                  <Button size="sm" variant="ghost" onBlur={() => setCopied(false)} onClick={() => {
                    const text = `“${shown.quote}” ${shown.title}, ${shown.name}${href ? `, ${href}` : ""}`;
                    void navigator.clipboard?.writeText(text).then(() => (setCopied(true), setSaid("Quote copied"), onCopy?.(text)), () => setSaid("Copying isn't allowed here"));
                  }}>{copied ? "Copied" : "Copy quote"}</Button>
                )}
                {href && <a href={href} target="_blank" rel="noreferrer">Open source</a>}
              </footer>
            </section>
          )}
        </Fold>
      </div>
      {sentences > 0 && (
        <p className="ds-cited__sum">
          {!sources.length ? "No sources were given. Check it before you rely on it." : !bare ? "Every sentence has a source" : bare === sentences ? "No sentence has a source" : `${bare} of ${plural(sentences, "sentence")} ${bare === 1 ? "has" : "have"} no source`}
        </p>
      )}
      <Announce wait={200}>{said}</Announce>
    </article>
  );
}

const css = `
.ds-cited { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-cited :is(p, h3, h4, blockquote) { margin: 0; overflow-wrap: anywhere; }
.ds-cited :is(h3, h4) { font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-cited__quiet { color: var(--ds-muted); }
.ds-cited__text { display: grid; gap: 10px; padding: 14px 16px; line-height: 21px; }
/* Room around the words without moving them */
.ds-cited__said { padding: 2px 0; border-radius: 3px; -webkit-box-decoration-break: clone; box-decoration-break: clone; transition: background var(--ds-dur-1) ease, color var(--ds-dur-1) ease; }
.ds-cited__said[data-lit] { background: var(--ds-accent-soft); box-shadow: 0 0 0 1px var(--ds-accent-soft); }
.ds-cited__text[data-dim] .ds-cited__said:not([data-lit]) { color: var(--ds-muted); }
.ds-cited__n, .ds-cited__mark { border-radius: var(--ds-radius-sm); background: var(--ds-subtle-strong); color: var(--ds-muted); font: 500 10px/16px var(--ds-font); font-variant-numeric: tabular-nums; transition: background var(--ds-dur-1) ease, color var(--ds-dur-1) ease; }
.ds-cited__n { flex: none; box-sizing: border-box; min-width: 16px; height: 16px; padding: 0 4px; text-align: center; }
.ds-cited__mark { position: relative; margin-inline-start: 3px; padding: 2px 5px; line-height: 0; vertical-align: 1px; user-select: none; cursor: pointer; }
/* 24px to aim at, while the line keeps its height */
.ds-cited__mark::after { content: ""; position: absolute; inset: -4px; }
.ds-cited :is(.ds-cited__mark:hover, .ds-cited__mark[data-on], .ds-cited__chip[data-on] > .ds-cited__n) { background: var(--ds-primary); color: var(--ds-on-primary); }
.ds-cited__sources { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px 12px; }
.ds-cited__chip { box-sizing: border-box; display: flex; align-items: center; gap: 6px; min-width: 0; max-width: 200px; height: 28px; padding: 0 10px 0 6px; border: 0; border-radius: var(--ds-radius); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); font: 500 12px/16px var(--ds-font); color: var(--ds-ink); font-variant-numeric: tabular-nums; cursor: pointer; outline: 1px solid transparent; }
.ds-cited__chip > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-cited__chip:not(:has(.ds-cited__n)) { padding-inline: 10px; color: var(--ds-muted); }
.ds-cited__chip:is(:hover, [aria-expanded="true"]):has(.ds-cited__n) { background: var(--ds-subtle-strong-solid); }
.ds-cited :is(.ds-cited__mark, .ds-cited__chip, a):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-cited__passage { display: grid; gap: 8px; margin: 0 16px 12px; padding: 10px 12px 6px; border-radius: var(--ds-radius); background: var(--ds-subtle); animation: ds-cited-in var(--ds-dur-3) ease; }
.ds-cited__passage > header p { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-cited blockquote { max-height: 200px; overflow: auto; padding-inline-start: 10px; border-inline-start: 2px solid var(--ds-border-strong); white-space: pre-wrap; }
/* Heavier as well as tinted, so it can be told without its color */
.ds-cited mark { color: inherit; background: var(--ds-accent-soft); font-weight: 500; border-radius: 3px; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.ds-cited__passage > footer { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; min-height: 28px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-cited__uses { flex: 1 0 auto; display: flex; align-items: center; gap: 2px; font-variant-numeric: tabular-nums; }
.ds-cited__uses > span { padding-inline-end: 4px; }
.ds-cited__passage a { border-radius: 2px; color: var(--ds-accent-ink); text-underline-offset: 2px; }
.ds-cited__sum { padding: 10px 16px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); font-size: 12px; line-height: 16px; }
@keyframes ds-cited-in { from { opacity: 0; } }
@media (pointer: coarse) { .ds-cited__mark::after { inset: -8px; } .ds-cited__chip { height: 32px; } }
@media (prefers-reduced-motion: reduce) { .ds-cited__passage { animation: none; } }
`;
