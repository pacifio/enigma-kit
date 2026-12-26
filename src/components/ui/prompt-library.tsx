"use client";

import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Announce, ChartError, cx, Marked, plural, rankBy, reveal, Style, useAction, useControllable, useRoving } from "@/kernel";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { EmptyState } from "./empty-state-clean";
import { MessageActions } from "./message-actions-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TextField } from "./text-field-clean";

/*
 * Prompt Library – saved prompts with blanks that are filled in the sentence itself.
 * Built for this kit from specs/components/prompt-library.md.
 *
 * A body is cut into pieces once, and both the blanks and the finished prompt are put together from those pieces. So
 * what is typed is never read as a blank itself, and the preview, the copy and what is sent are one and the same text.
 */

export type PromptTemplate = {
  id: string;
  title: string;
  /** Under the title: "Support" */
  category?: string;
  /** "Answer {customer} in {length}". A brace that wraps no name stands for itself; {{name}} is written as {name} */
  body: string;
  /** What is known about a blank, by its name. `default` counts as filled */
  variables?: Record<string, { description?: string; default?: string }>;
};
/** What was typed, by template and by name */
export type PromptValues = Record<string, Record<string, string>>;

export type PromptLibraryProps = {
  templates: PromptTemplate[];
  selected?: string | null;
  defaultSelected?: string | null;
  onSelect?: (id: string) => void;
  values?: PromptValues;
  defaultValues?: PromptValues;
  onValuesChange?: (values: PromptValues) => void;
  /** Gets the finished prompt, exactly as it was shown. Return a promise and the button waits for it */
  onUse: (prompt: string, template: PromptTemplate, values: Record<string, string>) => unknown;
  title?: string;
  /** What the button does: "Send to Atlas" */
  useLabel?: string;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/** A piece of a template: words, or a blank */
export type PromptPart = { text: string } | { name: string };

/**
 * Cuts a template at its blanks. A name starts with a letter and goes on with letters, digits, - and _. Everything
 * else in braces, such as JSON, is just text. Two braces on each side write one: {{name}} is the text {name}, and
 * {{{name}}} is a blank between braces.
 */
export function parsePrompt(body: string): PromptPart[] {
  const parts: PromptPart[] = [];
  const say = (text: string) => {
    const last = parts[parts.length - 1];
    if (last && "text" in last) last.text += text;
    else if (text) parts.push({ text });
  };
  let at = 0;
  for (const m of body.matchAll(/(\{+)([\p{L}_][\p{L}\p{M}\p{N}_-]*)(\}+)/gu)) {
    const pairs = Math.min(m[1].length, m[3].length);
    const written = Math.floor(pairs / 2);
    say(body.slice(at, m.index) + "{".repeat(m[1].length - pairs + written));
    if (pairs % 2) parts.push({ name: m[2] });
    else say(m[2]);
    say("}".repeat(m[3].length - pairs + written));
    at = m.index + m[0].length;
  }
  say(body.slice(at));
  return parts;
}

/** The finished text. What has no value yet stays as its name in braces */
export const fillPrompt = (parts: PromptPart[], values: Record<string, string>) => parts.map((p) => ("text" in p ? p.text : filled(values[p.name]) ? values[p.name] : `{${p.name}}`)).join("");

const filled = (value?: string) => !!value?.trim();
const inWords = (name: string) => name.replace(/[_-]+/g, " ").trim() || name;
const NONE: PromptValues = {};

export function PromptLibrary({
  templates, selected: selectedProp, defaultSelected = null, onSelect, values: valuesProp, defaultValues = NONE, onValuesChange, onUse, title = "Prompts", useLabel = "Use prompt", loading, error: broken, onRetry, className,
}: PromptLibraryProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sentence = useRef<HTMLParagraphElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [selected, setSelected] = useControllable(selectedProp, defaultSelected, onSelect as (id: string | null) => void);
  const [all, setAll] = useControllable(valuesProp, defaultValues, onValuesChange);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const { busy, error, run, clearError } = useAction(root, heading);

  const template = templates.find((t) => t.id === selected) ?? templates[0];
  const parts = useMemo(() => parsePrompt(template?.body ?? ""), [template?.body]);
  const names = useMemo(() => [...new Set(parts.flatMap((p) => ("name" in p ? [p.name] : [])))], [parts]);
  const about = template?.variables ?? {};
  const values = Object.fromEntries(names.map((n) => [n, all[template!.id]?.[n] ?? about[n]?.default ?? ""]));
  const missing = names.filter((n) => !filled(values[n]));
  const prompt = fillPrompt(parts, values);

  /* ---------- The list ---------- */

  const rows = rankBy(templates, query, (t) => ({ label: t.title, more: `${t.category ?? ""} ${t.body}` }));
  const at = rows.findIndex((t) => t === template);
  const keys = useRoving(rows.length);
  useLayoutEffect(() => reveal(list.current, at), [at]);
  function pick(t: PromptTemplate) {
    if (t.id === template?.id || busy) return;
    clearError();
    setSaid("");
    setActive(null);
    setSelected(t.id);
  }

  /* ---------- The blanks ---------- */

  function type(name: string, text: string) {
    clearError();
    setSaid("");
    setAll((v) => ({ ...v, [template!.id]: { ...v[template!.id], [name]: text } }));
  }
  const blanks = () => [...(sentence.current?.querySelectorAll<HTMLTextAreaElement>("textarea") ?? [])];
  /** To the next one that is empty, from the start again after the last. False when there is none */
  function goOn(from?: HTMLTextAreaElement): boolean {
    const els = blanks();
    const start = from ? els.indexOf(from) + 1 : 0;
    const next = [...els.slice(start), ...els.slice(0, start)].find((el) => !filled(el.value));
    next?.focus();
    return !!next;
  }
  function use() {
    if (busy || !template || goOn()) return;
    void run("use", () => onUse(prompt, template, values), { done: () => setSaid("Done"), fallback: "That didn't work. Your words are still here, try again." });
  }
  function onBlankKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Shift and Enter is a new line, and Enter that picks a word in an input method is not ours
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (!goOn(e.currentTarget)) use();
  }

  const frame = (children: React.ReactNode) => (
    <Card as="section" className={cx("ds-plib", className)} aria-labelledby={`${uid}-t`}>
      <Style name="prompt-library">{css}</Style>
      {children}
    </Card>
  );
  const top = <h3 id={`${uid}-t`} ref={heading} tabIndex={-1}>{title}</h3>;
  if (loading) {
    return frame(
      <Loading className="ds-plib__split ds-plib__soon" label="Loading the prompts">
        <div className="ds-plib__side">{top}<div className="ds-plib__ghosts">{[70, 52, 84, 60].map((w) => <div key={w}><Skeleton line height={11} width={`${w}%`} /><Skeleton line height={9} width="36%" /></div>)}</div></div>
        <div className="ds-plib__main"><Skeleton line height={13} width="40%" /><div style={{ marginTop: 14 }}>{["94%", "88%", "46%"].map((w) => <Skeleton key={w} line height={13} width={w} style={{ marginBottom: 15 }} />)}</div></div>
      </Loading>,
    );
  }
  if (broken) return frame(<div className="ds-plib__alone">{top}<ChartError text={broken} onRetry={onRetry} /></div>);
  if (!template) return frame(<div className="ds-plib__alone">{top}<EmptyState bare icon={null} title="No prompts yet" text="Prompts you save show up here, ready to fill in." /></div>);

  const hint = active ? about[active]?.description : undefined;
  let place = 0;
  return frame(
    <div ref={root} className="ds-plib__split" data-many={templates.length > 3 || undefined}>
      <div className="ds-plib__side">
        {top}
        {templates.length > 5 && (
          <TextField
            size="sm" type="search" aria-label="Search prompts" placeholder="Search" autoComplete="off" prefix={<HugeiconsIcon icon={Search01Icon} size={14} strokeWidth={1.5} />} value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" && rows.length) {
                e.preventDefault();
                keys.focus(0);
              } else if (e.key === "Escape" && query) {
                e.preventDefault();
                e.stopPropagation();
                setQuery("");
              }
            }}
          />
        )}
        {rows.length ? (
          <ul ref={list} className="ds-plib__list" role="listbox" aria-labelledby={`${uid}-t`}>
            {rows.map((t, i) => (
              <li key={t.id} {...keys.item(i)} role="option" tabIndex={i === Math.max(at, 0) ? 0 : -1} aria-selected={t === template} data-index={i} title={t.title} onClick={(e) => { e.currentTarget.focus(); pick(t); }} onFocus={() => pick(t)}>
                <Marked text={t.title} query={query} />
                {t.category && <span>{t.category}</span>}
              </li>
            ))}
          </ul>
        ) : <div className="ds-plib__none"><p>Nothing found for “{query}”</p><Button size="sm" variant="secondary" onClick={() => { setQuery(""); root.current?.querySelector<HTMLElement>("input")?.focus(); }}>Show all</Button></div>}
      </div>
      <div className="ds-plib__main" role="group" aria-labelledby={`${uid}-n`}>
        <h4 id={`${uid}-n`}>{template.title}</h4>
        {names.length > 0 && (
          <>
            <p ref={sentence} key={template.id} className="ds-plib__say" dir="auto">
              {parts.map((p, i) => {
                if ("text" in p) return p.text;
                const again = parts.slice(0, i).some((q) => "name" in q && q.name === p.name);
                return (
                  <span key={i} className="ds-plib__blank" data-text={values[p.name] || inWords(p.name)} data-empty={!filled(values[p.name]) || undefined} data-active={active === p.name || undefined}>
                    <textarea
                      rows={1} value={values[p.name]} placeholder={inWords(p.name)} aria-label={again ? `${inWords(p.name)}, the same again` : inWords(p.name)} aria-describedby={about[p.name]?.description ? `${uid}-h${place++}` : undefined}
                      title={about[p.name]?.description} spellCheck autoCapitalize="none" readOnly={!!busy} onChange={(e) => type(p.name, e.target.value)} onKeyDown={onBlankKey} onFocus={() => setActive(p.name)} onBlur={() => setActive(null)}
                    />
                  </span>
                );
              })}
            </p>
            {/* One line that waits for the blank somebody is in, so nothing moves */}
            {names.some((n) => about[n]?.description) && <p className="ds-plib__hint" aria-hidden="true">{hint ?? ""}</p>}
            <Descriptions parts={parts} about={about} id={`${uid}-h`} />
          </>
        )}
        <div className="ds-plib__made">
          <p className="ds-plib__label" id={`${uid}-p`}>{names.length ? "Finished prompt" : "Prompt"}</p>
          <div className="ds-plib__prompt" tabIndex={0} role="group" aria-labelledby={`${uid}-p`} dir="auto">
            {parts.map((p, i) => ("text" in p ? p.text : <mark key={i} data-empty={!filled(values[p.name]) || undefined} data-active={active === p.name || undefined}>{fillPrompt([p], values)}</mark>))}
          </div>
        </div>
        {error && <p className="ds-plib__error" role="alert">{error.text}</p>}
        <footer>
          <p>{missing.length ? `Still empty: ${missing.map(inWords).join(", ")}` : said}</p>
          <span><MessageActions text={prompt} actions={["copy"]} quiet={false} label="With this text" /></span>
          {/* Off, but it can be reached: pressing it leads to what is missing */}
          <Button size="sm" loading={!!busy} aria-disabled={missing.length > 0 || !!busy || undefined} onClick={use}>{useLabel}</Button>
        </footer>
      </div>
      <Announce wait={500}>{query ? `${plural(rows.length, "prompt")} found` : said || (names.length && !missing.length ? "Everything is filled in" : "")}</Announce>
    </div>,
  );
}

/** For whoever hears the page: every blank with its own description, not only the one with the caret */
function Descriptions({ parts, about, id }: { parts: PromptPart[]; about: NonNullable<PromptTemplate["variables"]>; id: string }) {
  const blanks = parts.flatMap((p) => ("name" in p && about[p.name]?.description ? [about[p.name].description!] : []));
  return <div hidden>{blanks.map((d, i) => <span key={i} id={`${id}${i}`}>{d}</span>)}</div>;
}

const css = `
.ds-plib.ds-plib { container-type: inline-size; padding: 0; gap: 0; overflow: hidden; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-plib :is(h3, h4, p, ul) { margin: 0; }
.ds-plib :is(h3, h4) { font-size: 13px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; outline: none; }
.ds-plib__split { display: grid; grid-template-columns: 212px minmax(0, 1fr); }
/* The list gives the card no height of its own: it scrolls beside the prompt */
.ds-plib__side { position: relative; display: flex; flex-direction: column; min-width: 0; height: 0; min-height: 100%; border-inline-end: 0.5px solid var(--ds-border); }
.ds-plib__split[data-many] > .ds-plib__side { min-height: max(100%, 320px); }
.ds-plib__side > h3 { padding: 12px 16px 8px; }
.ds-plib__side > :nth-child(2):not(ul, .ds-plib__ghosts) { flex: none; margin: 0 8px 4px; }
.ds-plib__list { position: relative; flex: 1; min-height: 0; padding: 4px; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; list-style: none; }
.ds-plib__list > li { display: flex; flex-direction: column; justify-content: center; min-height: 48px; padding: 6px 12px; border-radius: var(--ds-radius); cursor: default; }
.ds-plib__list > li + li { margin-top: 1px; }
.ds-plib__list > li > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-plib__list > li > span + span { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-plib__list > li[aria-selected="true"] { background: var(--ds-subtle-strong); }
@media (hover: hover) { .ds-plib__list > li:not([aria-selected="true"]):hover { background: var(--ds-subtle); } }
.ds-plib__list > li:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-plib__none { display: grid; justify-items: start; gap: 8px; padding: 12px 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-plib__soon > .ds-plib__side { height: auto; }
.ds-plib__ghosts { display: grid; gap: 22px; padding: 12px 16px; }
.ds-plib__ghosts > div { display: grid; gap: 8px; }
.ds-plib__alone { display: grid; gap: 12px; padding: 12px 16px 16px; }
.ds-plib__main { display: flex; flex-direction: column; min-width: 0; padding: 12px 16px; }
.ds-plib__say { margin-top: 8px !important; line-height: 28px; white-space: pre-wrap; overflow-wrap: anywhere; }
/* The words lie under the field, unseen, and give it its size */
.ds-plib__blank { display: inline-grid; grid-template-columns: minmax(0, 1fr); vertical-align: baseline; min-width: 40px; max-width: 100%; border-radius: var(--ds-radius-sm); background: var(--ds-accent-soft); line-height: 20px; }
.ds-plib__blank::before { content: attr(data-text) "\\200b"; visibility: hidden; }
.ds-plib__blank::before, .ds-plib__blank > textarea { grid-area: 1 / 1; min-width: 0; margin: 0; padding: 2px 6px; border: 0; font: inherit; letter-spacing: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
.ds-plib__blank > textarea { display: block; width: 0; min-width: 100%; height: 100%; resize: none; overflow: hidden; border-radius: inherit; color: var(--ds-ink); background: none; outline: none; }
.ds-plib__blank > textarea::placeholder { color: var(--ds-muted); opacity: 1; }
.ds-plib__blank[data-empty] { background: var(--ds-subtle); box-shadow: inset 0 0 0 1px var(--ds-border); }
.ds-plib__blank[data-active]:not(:focus-within) { box-shadow: inset 0 0 0 1px var(--ds-accent); }
.ds-plib__blank > textarea:focus { box-shadow: 0 0 0 2px var(--ds-focus); }
.ds-plib__hint { min-height: 16px; margin-top: 6px !important; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-plib__made { margin-top: 16px; }
.ds-plib__label { margin-bottom: 6px !important; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-plib__prompt { max-height: 200px; padding: 10px 12px; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; border-radius: var(--ds-radius); background: var(--ds-subtle); white-space: pre-wrap; overflow-wrap: anywhere; }
.ds-plib__prompt:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-plib__prompt > mark { border-radius: 3px; color: inherit; background: none; transition: background var(--ds-dur-2) ease; }
.ds-plib__prompt > mark[data-empty] { color: var(--ds-muted); }
.ds-plib__prompt > mark[data-active] { background: var(--ds-accent-soft); }
.ds-plib__error { margin-top: 12px !important; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-plib footer { display: flex; align-items: center; gap: 6px; margin-top: auto; padding-top: 14px; }
.ds-plib footer > p { flex: 1; min-width: 0; font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-plib footer > :is(span, button) { flex: none; }
/* The bar of actions takes the width it is given and has none of its own */
.ds-plib footer > span { width: 28px; }
.ds-plib footer > button[aria-disabled="true"]:not([data-loading]) { opacity: 0.45; }
@container (max-width: 540px) {
  .ds-plib__split { grid-template-columns: minmax(0, 1fr); }
  .ds-plib .ds-plib__split > .ds-plib__side { height: auto; min-height: 0; border-inline-end: 0; border-bottom: 0.5px solid var(--ds-border); }
  .ds-plib__list { flex: none; max-height: 168px; }
}
@media (pointer: coarse) { .ds-plib__say { font-size: 16px; line-height: 32px; } .ds-plib__blank { line-height: 24px; } }
@media (prefers-reduced-motion: reduce) { .ds-plib__prompt > mark { transition: none; } }
`;
