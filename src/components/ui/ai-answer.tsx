"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { Announce, cx, parseRich, plural, prefersReducedMotion, RichText, StatusGlyph, Style, useControllable, useCalmText, type Inline } from "@/kernel";
import { Button } from "./button-clean";
import { CodeBlock } from "./code-block-clean";
import { MessageActions } from "./message-actions-clean";
import { Popover } from "./popover-clean";
import type { ResponseStatus } from "./response-stream";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * AI Answer – an answer that says where it has it from.
 * Built for this kit from specs/components/ai-answer.md.
 *
 * A number in the text and a card on top are the same source, and pointing at one lights up the other. What was hard is
 * keeping models' habits off the screen: "[1, 3]" and " [7]" become chips that stick to the word before them, or
 * nothing if there is no such source, and bold text that is still arriving is closed for it at every word.
 */

export type AnswerSource = {
  title: string;
  /** Where it is from, short: "Handbook" */
  name: string;
  /** Only http and https become links */
  href?: string;
  /** 12px, before the name */
  icon?: ReactNode;
  /** The passage the answer relies on, for the preview */
  snippet?: string;
};

export type AiAnswerProps = {
  question?: string;
  /** In the order the text counts them: [1] is the first one */
  sources?: AnswerSource[];
  /** Everything received so far, in the small part of Markdown that RichText knows. [1] and [1, 3] cite sources */
  text: string;
  status: ResponseStatus;
  /** What went wrong and what to do, in a sentence. Shown when failed */
  error?: string;
  followUps?: string[];
  /** Without it follow-ups aren't shown */
  onFollowUp?: (question: string) => void;
  /** Also on Escape, while the focus is somewhere in this answer */
  onStop?: () => void;
  onContinue?: () => void;
  onRetry?: () => void;
  onRegenerate?: () => void;
  onFeedback?: (kind: "up" | "down" | null, reason?: string) => void;
  /** What a thumbs down can say */
  feedbackReasons?: string[];
  /** After Copy, with the text that was copied */
  onCopy?: (text: string) => void;
  /** The list of all sources, behind "+3" */
  sourcesOpen?: boolean;
  defaultSourcesOpen?: boolean;
  onSourcesOpenChange?: (open: boolean) => void;
  className?: string;
};

const REASONS = ["Not accurate", "Wrong source", "Too long", "Out of date"];
const web = (href?: string) => (href && /^https?:\/\//i.test(href) ? href : undefined);

/* ---------- The text ---------- */

const FENCED = /((?:^|\n) {0,3}```[\s\S]*?(?:\n {0,3}```[^\n]*|$))/;
const CITED = /((?:^|\n)[ \t]*(?:[-*+]|\d+[.)])[ \t]+|`[^`\n]*`)|[ \t]*\[([1-9]\d{0,2}(?:\s*,\s*[1-9]\d{0,2})*)\](?!\()/g;
const BOLD = /(`[^`\n]*`)|\*\*([^\s*](?:[^*]*[^\s*])?)\*\*/g;

/**
 * What a model wrote, as RichText can show it: citations sit right behind their word and only those with a source stay,
 * and while the text is `growing`, a bold or code passage that is still open gets its end. Code is left alone.
 */
export function tidyAnswer(text: string, sources: number, growing = false): string {
  const parts = text.replace(/\r\n?/g, "\n").split(FENCED);
  return parts
    .map((part, i) => {
      if (i % 2) return part;
      let s = part;
      if (growing && i === parts.length - 1) s = closeOpen(s.replace(/[ \t]*\[[\d,\s]*$/, ""));
      s = s.replace(CITED, (all, keep: string | undefined, ids: string) => (keep !== undefined ? all : ids.split(",").map(Number).filter((n) => n <= sources).map((n) => `[${n}]`).join("")));
      // A citation or code inside bold would show up as plain characters, so the bold goes around it
      return s.replace(BOLD, (all, code: string | undefined, inner: string) =>
        code !== undefined ? all : inner.split(/(`[^`\n]*`|(?:\[\d+\])+)/).map((p, k) => (k % 2 ? p : p.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, a: string, b: string, c: string) => (b ? `${a}**${b}**${c}` : a + c)))).join(""),
      );
    })
    .join("");
}

// kernel? RichText closes what is open at the very end, but not once something else stands in it: "**use `x` now"
function closeOpen(text: string): string {
  // Only the last paragraph or list item can still be open
  const from = Math.max(0, ...[...text.matchAll(/\n\s*\n|\n(?=[ \t]*(?:[-*+]|\d+[.)])[ \t])/g)].map((m) => m.index));
  let tail = text.slice(from);
  const end = (mark: string, at: number) => {
    const inner = tail.slice(at + mark.length).trimEnd();
    if (!inner) tail = tail.slice(0, at);
    else if (!/^\s/.test(tail.slice(at + mark.length))) tail = `${tail.slice(0, at + mark.length)}${inner.replace(/\*$/, "")}${mark}`;
  };
  const ticks = [...tail.matchAll(/`/g)];
  if (ticks.length % 2) end("`", ticks[ticks.length - 1].index);
  const seen = tail.replace(/`[^`\n]*`/g, (m) => "x".repeat(m.length));
  const bold = [...seen.matchAll(/\*\*/g)];
  const single = [...seen.matchAll(/(?<![\w*])\*(?![\s*])|(?<=[^\s*])\*(?!\*)/g)];
  if (bold.length % 2) end("**", bold[bold.length - 1].index);
  else if (single.length % 2) end("*", single[single.length - 1].index);
  return text.slice(0, from) + tail;
}

/** For the clipboard: no markup, the citations as they are, and the cited sources with their numbers below */
export function copyAnswer(text: string, sources: AnswerSource[] = []): string {
  const cited = new Set<number>();
  const plain = (line: Inline[]) =>
    line.map((p, i) => {
      if (p.kind === "link") return p.text === p.href ? p.text : `${p.text} (${p.href})`;
      if (p.kind !== "cite") return p.text;
      cited.add(Number(p.id));
      return `${line[i - 1]?.kind === "cite" ? "" : " "}[${p.id}]`;
    }).join("");
  const body = parseRich(tidyAnswer(text, sources.length)).map((b) => (b.kind === "code" ? b.text : b.kind === "list" ? b.items.map((it, i) => `${b.ordered ? `${b.start + i}.` : "-"} ${plain(it)}`).join("\n") : plain(b.inline)));
  const list = sources.flatMap((s, i) => (cited.has(i + 1) ? [`[${i + 1}] ${s.title}, ${s.name}${web(s.href) ? `, ${s.href}` : ""}`] : []));
  return [...body, ...(list.length ? [`Sources\n${list.join("\n")}`] : [])].join("\n\n");
}

/* ---------- The answer ---------- */

export function AiAnswer({
  question, sources = [], text, status, error, followUps, onFollowUp, onStop, onContinue, onRetry, onRegenerate, onFeedback, feedbackReasons = REASONS, onCopy,
  sourcesOpen: openProp, defaultSourcesOpen = false, onSourcesOpenChange, className,
}: AiAnswerProps) {
  const body = useRef<HTMLDivElement>(null);
  const [allOpen, setAllOpen] = useControllable(openProp, defaultSourcesOpen, onSourcesOpenChange);
  const { visible, writing } = useCalmText(body, text, status);
  const growing = writing || status === "stopped" || status === "failed";
  const peek = usePeek();
  useFadingTail(body, writing);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || status !== "streaming" || !onStop || e.defaultPrevented) return;
    e.preventDefault();
    onStop();
  }

  const cite = (id: string) => {
    const s = sources[Number(id) - 1];
    // Not a <button>: that is a box of its own in the line, and a line may break before any box. Text with word joiners
    // around it stays on the line of the word before, and the full stop stays with it
    return s && <>{"\u2060"}<span role="button" tabIndex={0} className="ds-answer__cite" aria-label={`Source ${id}: ${s.name}, ${s.title}`} data-on={peek.at?.id === id || undefined} {...peek.chip(id)}>{id}</span>{"\u2060"}</>;
  };
  const lit = peek.at ? Number(peek.at.id) : 0;
  const shown = lit ? sources[lit - 1] : undefined;
  const nothing = status === "done" && !text.trim();

  return (
    <article className={cx("ds-answer", className)} data-status={status} aria-label={question ? `Answer to: ${question}` : "Answer"} aria-busy={writing} onKeyDown={onKeyDown}>
      <Style name="ai-answer">{css}</Style>
      {question && <h3>{question}</h3>}
      {!!sources.length && (
        <div className="ds-answer__sources" data-count={sources.length > 3 ? "many" : sources.length}>
          {sources.slice(0, 3).map((s, i) => <SourceCard key={i} source={s} n={i + 1} lit={lit === i + 1} />)}
          {sources.length > 2 && (
            <div className="ds-answer__more" data-lit={lit > 3 || undefined}>
              <button type="button" aria-label={`All ${sources.length} sources`} aria-expanded={allOpen} onClick={() => setAllOpen(!allOpen)}>
                <span className="ds-answer__wide">+{sources.length - 3}</span><span className="ds-answer__narrow">+{sources.length - 2}</span>
              </button>
              <Popover open={allOpen} onClose={() => setAllOpen(false)} align="end" title={plural(sources.length, "source")} width={320}>
                <ol className="ds-answer__all">{sources.map((s, i) => <li key={i}><SourceCard source={s} n={i + 1} row /></li>)}</ol>
              </Popover>
            </div>
          )}
        </div>
      )}
      <div className="ds-answer__body" ref={body}>
        {nothing ? <p className="ds-answer__empty">No answer came back. Ask again, or put the question another way.</p>
          : status === "streaming" && !visible ? <Loading label="The answer is on its way">{["94%", "100%", "62%"].map((w) => <Skeleton key={w} line width={w} />)}</Loading>
          : <RichText text={tidyAnswer(visible, sources.length, growing)} streaming={growing} cite={cite} code={(b) => <CodeBlock code={b.text} language={b.lang || "text"} />} />}
      </div>
      {shown && peek.at && (
        <Popover key={peek.at.key} open unstyled className="ds-answer__peek" data-soon={peek.at.by === "pointer" || undefined} anchor={peek.anchor} offset={0} role="group" aria-label={`Source ${lit}`} onClose={peek.close} ref={peek.card} onPointerLeave={peek.leave}>
          <div>
            <p className="ds-answer__origin">{shown.icon}<span>{shown.name}</span></p>
            <p className="ds-answer__title">{shown.title}</p>
            {shown.snippet && <p className="ds-answer__snippet">{shown.snippet}</p>}
            {web(shown.href) && <a href={shown.href} target="_blank" rel="noreferrer">Open source</a>}
          </div>
        </Popover>
      )}
      {/* One height in every state, so the buttons are where people aim */}
      <footer>
        {status === "streaming" && (<><span>{text ? "Writing" : sources.length ? `Reading ${plural(sources.length, "source")}` : "Starting"}</span>{onStop && <Button size="sm" variant="secondary" onClick={onStop} aria-keyshortcuts="Escape">Stop</Button>}</>)}
        {status === "stopped" && (<><span>Stopped</span>{onContinue && <Button size="sm" variant="secondary" onClick={onContinue}>Continue</Button>}</>)}
        {status === "failed" && (<><span className="ds-answer__error"><StatusGlyph status="failed" />{error ?? "The answer broke off."}</span>{onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Retry from here</Button>}</>)}
        {status === "done" && (nothing ? onRegenerate && <Button size="sm" variant="secondary" onClick={onRegenerate}>Ask again</Button> : (
          <MessageActions quiet={false} text={copyAnswer(text, sources)} actions={["copy", ...(onRegenerate ? (["regenerate"] as const) : []), ...(onFeedback ? (["feedback"] as const) : [])]} onCopy={(t) => onCopy?.(t ?? "")} onRegenerate={onRegenerate} onFeedback={onFeedback} reasons={feedbackReasons} />
        ))}
      </footer>
      {status === "done" && !!followUps?.length && onFollowUp && (
        <div className="ds-answer__next">
          <p>Ask next</p>
          <ul>{followUps.map((q) => <li key={q}><button type="button" onClick={() => onFollowUp(q)}><Turn /><span>{q}</span></button></li>)}</ul>
        </div>
      )}
      <Announce>{nothing ? "No answer came back" : status === "done" ? `Answer ready${sources.length ? `, ${plural(sources.length, "source")}` : ""}` : status === "failed" ? `The answer broke off. ${error ?? ""}` : status === "stopped" ? "Answer stopped" : ""}</Announce>
    </article>
  );
}

function SourceCard({ source, n, lit, row }: { source: AnswerSource; n: number; lit?: boolean; row?: boolean }) {
  const href = web(source.href);
  const Tag = href ? "a" : "div";
  return (
    <Tag className={row ? "ds-answer__row" : "ds-answer__card"} data-lit={lit || undefined} title={row ? undefined : source.title} {...(href ? { href, target: "_blank", rel: "noreferrer" } : {})}>
      <span className="ds-answer__title">{source.title}</span>
      <span className="ds-answer__origin"><span className="ds-answer__n">{n}</span>{source.icon}<span>{source.name}</span></span>
    </Tag>
  );
}

const Turn = () => (
  <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 3v4a3 3 0 0 0 3 3h6M10 7.5 12.5 10 10 12.5" /></svg>
);

/* ---------- Behavior ---------- */

/**
 * kernel? The last few letters are paler, which makes uneven streaming look smooth. The browser paints that over the
 * text (Custom Highlight), so there is no span per word and nothing a screen reader would trip over.
 */
function useFadingTail(body: RefObject<HTMLElement | null>, on: boolean) {
  useLayoutEffect(() => {
    if (!on || !body.current || typeof Highlight === "undefined" || prefersReducedMotion()) return;
    const walk = document.createTreeWalker(body.current, NodeFilter.SHOW_TEXT);
    let last: Text | null = null;
    while (walk.nextNode()) if (walk.currentNode.nodeValue!.trim().length > 1) last = walk.currentNode as Text;
    if (!last) return;
    const undo = [0, 1, 2].map((step) => {
      const name = `ds-answer-${step + 1}`;
      const range = new Range();
      range.setStart(last, Math.max(0, last.length - (step + 1) * 6));
      range.setEnd(last, Math.max(0, last.length - step * 6));
      const set = CSS.highlights.get(name) ?? new Highlight();
      CSS.highlights.set(name, set.add(range));
      return () => set.delete(range);
    });
    return () => undo.forEach((f) => f());
  });
}

/** Which chip shows its source: under the pointer, with the focus, or pressed. A press also goes into the card */
function usePeek() {
  type By = "pointer" | "focus" | "press";
  const [at, setAt] = useState<{ id: string; by: By; key: number } | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const count = useRef(0);
  // After Escape the focus comes back to the chip, which must not open it again
  const closed = useRef(false);
  const show = (id: string, el: HTMLElement, by: By) => {
    // A new key per chip: the card is placed when it opens, not when its anchor changes
    if (anchor.current !== el || !at) count.current++;
    anchor.current = el;
    setAt({ id, by, key: count.current });
  };
  const pressed = at?.by === "press" ? at.key : 0;
  useEffect(() => {
    if (pressed) card.current?.querySelector("a")?.focus({ preventScroll: true });
  }, [pressed]);
  const leave = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    const to = e.relatedTarget;
    if (to instanceof Node && (card.current?.contains(to) || anchor.current?.contains(to))) return;
    setAt((a) => (a?.by === "pointer" ? null : a));
  };
  return {
    at, anchor, card, leave,
    close: () => {
      closed.current = true;
      setAt(null);
    },
    chip: (id: string) => ({
      onPointerEnter: (e: PointerEvent<HTMLElement>) => {
        if (e.pointerType !== "touch" && (at?.by ?? "pointer") === "pointer") show(id, e.currentTarget, "pointer");
      },
      onPointerLeave: leave,
      onFocus: (e: FocusEvent<HTMLElement>) => {
        if (!closed.current && e.currentTarget.matches(":focus-visible")) show(id, e.currentTarget, "focus");
        closed.current = false;
      },
      onBlur: () => void (closed.current = false),
      onClick: (e: { currentTarget: HTMLElement }) => show(id, e.currentTarget, "press"),
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        show(id, e.currentTarget, "press");
      },
    }),
  };
}

const css = `
.ds-answer { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-answer :is(p, h3, ul, ol) { margin: 0; }
.ds-answer h3 { margin-bottom: 12px; font-size: 15px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; }
.ds-answer__sources { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 14px; }
.ds-answer__sources[data-count="many"] { grid-template-columns: repeat(3, minmax(0, 1fr)) 44px; }
.ds-answer__card, .ds-answer__more > button { box-sizing: border-box; height: 72px; border-radius: var(--ds-radius); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; transition: background var(--ds-dur-1) ease; }
.ds-answer__card { display: flex; flex-direction: column; justify-content: space-between; min-width: 0; padding: 8px 10px; color: inherit; text-decoration: none; }
.ds-answer__card .ds-answer__title { font-size: 12px; line-height: 16px; -webkit-line-clamp: 2; }
.ds-answer__title { font-weight: 500; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; overflow-wrap: anywhere; }
.ds-answer__origin { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-answer__origin > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-answer__origin svg { flex: none; }
.ds-answer__more > button { width: 100%; padding: 0; border: 0; font: 500 12px/16px var(--ds-font); color: var(--ds-muted); font-variant-numeric: tabular-nums; cursor: pointer; }
.ds-answer a.ds-answer__card:hover, .ds-answer__more > button:hover, .ds-answer__card[data-lit], .ds-answer__more[data-lit] > button { background: var(--ds-subtle-strong-solid); }
.ds-answer__more > button:hover { color: var(--ds-ink); }
.ds-answer__narrow { display: none; }
.ds-answer__sources[data-count="3"] > .ds-answer__more { display: none; }
.ds-answer .ds-answer__all { list-style: none; display: grid; gap: 2px; max-height: 320px; padding: 0; margin: 0 -8px -8px; overflow: auto; }
.ds-answer__row { display: grid; gap: 2px; padding: 6px 8px; border-radius: var(--ds-radius); color: inherit; text-decoration: none; }
.ds-answer a.ds-answer__row:hover { background: var(--ds-subtle); }
.ds-answer__n, .ds-answer__cite { border-radius: var(--ds-radius-sm); background: var(--ds-subtle-strong); color: var(--ds-muted); font: 500 10px/16px var(--ds-font); font-variant-numeric: tabular-nums; }
.ds-answer__n { flex: none; box-sizing: border-box; min-width: 16px; height: 16px; padding: 0 4px; text-align: center; }
.ds-answer__cite { position: relative; margin-inline: 3px 0; padding: 2px 5px; line-height: 0; vertical-align: 1px; user-select: none; cursor: pointer; transition: background var(--ds-dur-1) ease; }
/* 24px to aim at, while the line keeps its height */
.ds-answer__cite::after { content: ""; position: absolute; inset: -4px; }
.ds-answer__cite:hover, .ds-answer__cite[data-on] { background: var(--ds-primary); color: var(--ds-on-primary); }
.ds-answer__body { min-height: 21px; line-height: 21px; }
.ds-answer__empty { color: var(--ds-muted); }
.ds-answer ::highlight(ds-answer-1) { color: color-mix(in srgb, var(--ds-ink) 24%, transparent); }
.ds-answer ::highlight(ds-answer-2) { color: color-mix(in srgb, var(--ds-ink) 50%, transparent); }
.ds-answer ::highlight(ds-answer-3) { color: color-mix(in srgb, var(--ds-ink) 76%, transparent); }
/* The padding bridges the gap, so the pointer can travel into the card */
.ds-answer .ds-answer__peek { padding-block: 6px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); animation: ds-answer-peek var(--ds-dur-2) ease both; }
.ds-answer .ds-answer__peek[data-soon] { animation-delay: 300ms; }
.ds-answer__peek > div { box-sizing: border-box; width: 280px; max-width: calc(100vw - 16px); display: grid; gap: 4px; padding: 12px 14px; border-radius: var(--ds-radius-lg); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; }
.ds-answer__snippet { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 5; overflow: hidden; overflow-wrap: anywhere; color: var(--ds-muted); }
.ds-answer__peek a { justify-self: start; margin-top: 2px; border-radius: 2px; color: var(--ds-accent-ink); text-underline-offset: 2px; }
.ds-answer > footer { display: flex; align-items: center; gap: 8px; min-height: 32px; margin-top: 8px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-answer > footer > button { flex: none; }
.ds-answer__error { display: flex; align-items: flex-start; gap: 6px; min-width: 0; color: var(--ds-danger); }
.ds-answer__next { margin-top: 12px; }
.ds-answer__next > p { padding-bottom: 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-answer__next ul { list-style: none; padding: 0; }
.ds-answer__next li { border-top: 0.5px solid var(--ds-border); }
.ds-answer__next button { box-sizing: border-box; display: flex; align-items: flex-start; gap: 8px; width: 100%; min-height: 36px; padding: 8px; border: 0; border-radius: var(--ds-radius); background: none; font: inherit; color: inherit; text-align: start; overflow-wrap: anywhere; cursor: pointer; }
.ds-answer__next button:hover { background: var(--ds-subtle); }
.ds-answer__next svg { flex: none; margin-top: 3px; color: var(--ds-muted); }
.ds-answer :is(a, button, .ds-answer__cite):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-answer :is(.ds-answer__row, .ds-answer__next button):focus-visible { outline-offset: -2px; }
@keyframes ds-answer-peek { from { opacity: 0; visibility: hidden; } }
@container (max-width: 480px) {
  .ds-answer__sources:is([data-count="3"], [data-count="many"]) { grid-template-columns: repeat(2, minmax(0, 1fr)) 44px; }
  .ds-answer__sources[data-count="2"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ds-answer__sources[data-count="1"] { grid-template-columns: minmax(0, 1fr); }
  .ds-answer__sources > .ds-answer__card:nth-child(3), .ds-answer__wide { display: none; }
  .ds-answer__sources[data-count="3"] > .ds-answer__more { display: block; }
  .ds-answer__narrow { display: inline; }
}
@media (pointer: coarse) { .ds-answer__next button { min-height: 44px; padding-block: 12px; } .ds-answer__cite::after { inset: -8px; } }
@media (prefers-reduced-motion: reduce) { .ds-answer .ds-answer__peek { animation-duration: 1ms; } }
`;
