"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowUp02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Announce, cx, DIAGRAM_FROM, DiagramHead, layoutTree, NODE_INDENT, NodeCard, NodeMeta, StatusGlyph, StatusTag, Style, treeStep, useAction, useGlide, useNodeBoxes, useSize, Wires, type Box, type Risk, type TreeInput, type WireLink } from "@/kernel";
import { Badge } from "./badge-clean";
import { IconButton } from "./icon-button-clean";
import { Skeleton } from "./skeleton-clean";
import { TextArea } from "./text-area-clean";

/*
 * Decision Tree – an agent can't choose alone: its question, two to four ways with what each leads to, and a field for
 * your own instruction.
 * Built for this kit from specs/components/decision-tree.md.
 *
 * What makes it a tree is the second question that only some ways bring up. Taking such a way decides nothing yet: it
 * opens its question, and can be left again. Only the end of a path is an answer, and that is sent once.
 */

export type TreeOption = {
  id: string;
  /** What to do, as an instruction: "Refund the newer one" */
  title: string;
  /** What changes, one line each, with numbers: "Sends 3 emails" */
  effects?: string[];
  risk?: Risk;
  /** The agent's own pick. One at most in each question */
  suggested?: boolean;
  /** Asked only if this way is taken */
  followUp?: { question: string; options: TreeOption[] };
};
export type TreeDecision = {
  id: string;
  /** One sentence */
  question: string;
  /** Why it asks */
  detail?: string;
  /** Who asks */
  agent?: string;
  /** Two to four */
  options: TreeOption[];
  /** false leaves out the field for your own instruction */
  ownWords?: boolean;
};
/** Ids of the options from the first question to the last, or what the person wrote */
export type TreeAnswer = { path: string[] } | { text: string };

export type DecisionTreeProps = {
  /** Without one there is nothing to decide */
  decision?: TreeDecision;
  /** null: still open. Leave it out and the component remembers the answer itself */
  answer?: TreeAnswer | null;
  /** Return a promise and it locks until that settles. If it rejects, the question stays open and says why */
  onChoose?: (answer: TreeAnswer) => void | Promise<unknown>;
  title?: string;
  /** This many options of a question show at once. The suggested one is always among them */
  limit?: number;
  loading?: boolean;
  className?: string;
};

type Item = { key: string; parentId?: string; depth: number; option: TreeOption };
type Mine = { id?: string; path: string; text: string; all: boolean; answer: TreeAnswer | null; sent: number };
const fresh = (id?: string): Mine => ({ id, path: "", text: "", all: false, answer: null, sent: 0 });

const RISK = { low: { tone: "neutral", label: "Low risk" }, medium: { tone: "warning", label: "Medium risk" }, high: { tone: "danger", label: "High risk" } } as const;
const QUESTION = 176;
const OPTION = { min: 212, max: 320 };
const GAP = 40;
const BONES: TreeDecision = { id: "bones", question: "", options: ["a", "b", "c"].map((id) => ({ id, title: "" })), ownWords: false };

/** How many questions follow each other on the longest path */
const levels = (options: TreeOption[]): number => 1 + Math.max(0, ...options.map((o) => (o.followUp ? levels(o.followUp.options) : 0)));
/** The options along a path, as far as they exist */
export function optionsAlong(options: TreeOption[], path: string[]): TreeOption[] {
  const next = options.find((o) => o.id === path[0]);
  return next ? [next, ...optionsAlong(next.followUp?.options ?? [], path.slice(1))] : [];
}
const joined = (path: string[]) => path.map(encodeURIComponent).join("/");
const split = (key: string) => key.split("/").map(decodeURIComponent);
/** Is `key` on the way to `end`, or its end */
const leads = (key: string, end: string) => end === key || end.startsWith(`${key}/`);

export function DecisionTree({ decision: given, answer: controlled, onChoose, title = "Decision", limit = 4, loading, className }: DecisionTreeProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const { busy, error, run, clearError } = useAction(root, heading);
  const [mine, setMine] = useState(() => fresh(given?.id));
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);

  // Another question starts from nothing, and takes over the focus if the last one had it
  const had = useRef(false);
  if (mine.id !== given?.id) {
    had.current = !!root.current?.contains(document.activeElement);
    setMine(fresh(given?.id));
    clearError();
  }
  useLayoutEffect(() => {
    if (had.current && !root.current?.contains(document.activeElement)) heading.current?.focus();
    had.current = false;
  }, [given?.id]);

  const bones = !!loading && !given;
  const decision = bones ? BONES : given;
  const options = decision?.options ?? [];
  const answer = controlled !== undefined ? controlled : mine.answer;
  const open = !answer;
  const locked = !open || !!busy;
  const chosen = answer && "path" in answer ? joined(answer.path) : "";
  const path = chosen || (answer ? "" : mine.path);

  /* ---- What shows: every option of the first question, and of those on the path ---- */
  const items: Item[] = [];
  const asks: { key: string; question: string }[] = [];
  let hidden = 0;
  const visit = (list: TreeOption[], parentId?: string): TreeInput<unknown>[] => {
    const at = (o: TreeOption) => (parentId ? `${parentId}/` : "") + encodeURIComponent(o.id);
    const few = mine.all || list.length <= limit + 1 ? list : list.filter((o, i) => i < limit || o.suggested || leads(at(o), path));
    hidden += list.length - few.length;
    return few.map((option) => {
      const key = at(option);
      items.push({ key, parentId, depth: split(key).length, option });
      const more = option.followUp && leads(key, path) ? option.followUp : undefined;
      if (more) asks.push({ key, question: more.question });
      return { id: key, children: more ? [{ id: `ask ${key}` }, ...visit(more.options, key)] : [] };
    });
  };
  const tree = visit(options);
  const own = !!decision && decision.ownWords !== false && (open || "text" in answer);

  /* ---- Places. Whether there is room counts with every follow-up open, so choosing never turns the tree into a list ---- */
  const deep = levels(options);
  const column = Math.min(OPTION.max, Math.floor((width - QUESTION - GAP * deep) / deep));
  const wide = width >= DIAGRAM_FROM && column >= OPTION.min;
  const [measured] = useNodeBoxes(canvas, `${items.map((i) => i.key).join()}|${own}|${wide}|${column}`);
  const placed = wide && decision
    ? layoutTree({ id: "question", children: own ? [...tree, { id: "own" }] : tree }, { size: (id, depth) => ({ width: depth ? column : QUESTION, height: measured.get(id)?.height || (id.startsWith("ask ") ? 20 : 64) }), gapX: GAP, gapY: 12, direction: "right" })
    : null;
  const boxes = new Map<string, Box>(placed?.nodes.map((n) => [n.id, n]));
  useGlide(canvas, { enabled: wide && measured.size > 0 });
  const place = (id: string, depth: number) => {
    const p = boxes.get(id);
    return p ? { left: p.x, top: p.y, width: p.width } : { marginInlineStart: depth * NODE_INDENT };
  };

  /* ---- Wires: the path is lit, the card under the pointer shows its own ---- */
  const written = !!answer && "text" in answer;
  const lit = (key: string) => (over ? leads(key, over) : !!path && leads(key, path));
  const links: WireLink[] = items.map((i) => ({ id: i.key, from: i.parentId ?? "question", to: i.key, active: lit(i.key), status: open || leads(i.key, chosen) ? "done" : "skipped" }));
  if (own) links.push({ id: "own", from: "question", to: "own", active: over === "own" || (written && !over) });
  const lights = mine.sent && answer ? [{ id: String(mine.sent), through: ["question", ...("text" in answer ? ["own"] : answer.path.map((_, i) => joined(answer.path.slice(0, i + 1))))] }] : [];

  /* ---- Answering ---- */
  const send = (action: string, next: TreeAnswer) => {
    if (locked) return;
    const id = given?.id;
    void run(action, () => onChoose?.(next), { fallback: "That didn't work. The question is still open.", done: () => setMine((m) => (m.id === id ? { ...m, answer: next, sent: m.sent + 1 } : m)) });
  };
  function press({ key, option }: Item) {
    if (locked) return;
    clearError();
    // A way with another question only opens it, or leaves it again
    if (option.followUp?.options.length) setMine((m) => ({ ...m, path: leads(key, m.path) ? split(key).slice(0, -1).map(encodeURIComponent).join("/") : key }));
    else {
      setMine((m) => ({ ...m, path: key }));
      send(key, { path: split(key) });
    }
  }
  const text = mine.text.trim();
  const say = () => text && send("own", { text });

  /* ---- Keyboard ---- */
  const order = items.map((i) => ({ id: i.key, parentId: i.parentId }));
  const pick = items.find((i) => i.key === chosen) ?? items.find((i) => i.option.suggested) ?? items[0];
  const stop = items.some((i) => i.key === focused) ? focused : pick?.key;
  function onKeyDown(e: KeyboardEvent, item: Item) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    // A key held down must not run on through the next question
    if ((e.key === "Enter" || e.key === " ") && e.repeat) return e.preventDefault();
    const unfolds = !!item.option.followUp?.options.length;
    const isOpen = leads(item.key, path);
    if (!locked && unfolds && ((e.key === "ArrowRight" && !isOpen) || (e.key === "ArrowLeft" && isOpen))) {
      e.preventDefault();
      return press(item);
    }
    const to = treeStep(e.key, item.key, order);
    if (/^(Arrow|Home$|End$)/.test(e.key)) e.preventDefault();
    if (to) canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(to)}"]`)?.focus();
  }

  const said = !answer ? "" : "text" in answer ? "You gave an instruction" : `You chose ${optionsAlong(options, answer.path).map((o) => `“${o.title}”`).join(", then ")}`;
  const asked = asks[asks.length - 1];
  const describe = useMemo(() => new Map(asks.map((a, i) => [a.key, `${uid}-ask-${i}`])), [uid, asks.map((a) => a.key).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const card = (item: Item): ReactNode => {
    const { key, option, depth } = item;
    const on = !!chosen && leads(key, chosen);
    const wait = busy === key;
    const more = option.followUp?.options.length ? leads(key, path) : undefined;
    return (
      <NodeCard
        key={key} as="button" node={key} role="treeitem" className="ds-decision__option" data-glide={wide ? key : undefined} style={place(key, depth)}
        status={!open && !on ? "skipped" : undefined} data-suggested={(option.suggested && open) || undefined} data-on={on || (open && !!more) || wait || undefined} press={!locked}
        aria-level={depth} aria-selected={on} aria-expanded={more} aria-disabled={locked || undefined} aria-busy={wait || undefined} aria-describedby={item.parentId ? describe.get(item.parentId) : undefined}
        tabIndex={key === stop ? 0 : -1} onClick={() => press(item)} onKeyDown={(e) => onKeyDown(e, item)}
        onPointerEnter={() => setOver(key)} onPointerLeave={() => setOver(null)} onFocus={() => setFocused(key)}
        name={option.title} end={wait ? <StatusGlyph status="running" title="Sending" /> : on ? <StatusGlyph status="done" /> : undefined}
      >
        {!!option.effects?.length && <span className="ds-decision__effects">{option.effects.map((e, i) => <span key={i}>{e}</span>)}</span>}
        {(option.risk || option.suggested || more !== undefined) && (
          <NodeMeta>
            {option.suggested && <Badge>Suggested</Badge>}
            {option.risk && <Badge tone={RISK[option.risk].tone}>{RISK[option.risk].label}</Badge>}
            {more !== undefined && <span>Asks more</span>}
          </NodeMeta>
        )}
        {error?.action === key && <span className="ds-node__error" role="alert">{error.text}</span>}
      </NodeCard>
    );
  };
  // The options of a follow-up belong to its question, so they are a group with that name
  const group = (parentId?: string): ReactNode => items.filter((i) => i.parentId === parentId).map((item) => {
    const ask = asks.find((a) => a.key === item.key);
    return [card(item), ask && (
      <div key={`ask ${item.key}`} role="group" aria-label={ask.question} className="ds-decision__more">
        <p id={describe.get(item.key)} data-node={`ask ${item.key}`} data-glide={wide ? `ask ${item.key}` : undefined} style={place(`ask ${item.key}`, item.depth + 1)}>{ask.question}</p>
        {group(item.key)}
      </div>
    )];
  });

  return (
    <section className={cx("ds-decision", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="decision-tree">{css}</Style>
      <DiagramHead title={title} headingRef={heading} summary={!given ? "" : said || (given.agent ? `${given.agent} asks` : "")}>{given && open && <StatusTag status="waiting" />}</DiagramHead>
      {!decision ? <p className="ds-diagram__none">Nothing to decide. When an agent can't choose alone, the ways it sees show up here.</p> : (
        <div className="ds-decision__canvas" ref={canvas} data-wide={wide || undefined} data-bones={bones || undefined} style={placed ? { width: placed.width, height: placed.height } : undefined}>
          {placed && <Wires boxes={boxes} links={links} lights={lights} axis="right" glide />}
          <NodeCard node="question" id={`${uid}-q`} className="ds-decision__question" data-glide={wide ? "question" : undefined} style={place("question", 0)} name={bones ? <Skeleton line="20px" width={120} height={10} /> : decision.question} line={bones ? <Skeleton line="16px" width={90} height={8} /> : decision.detail} />
          {bones ? items.map((i) => <NodeCard key={i.key} node={i.key} style={place(i.key, 1)} name={<Skeleton line="20px" width={140} height={10} />} line={<Skeleton line="16px" width={180} height={8} />} />) : (
            <div className="ds-decision__more" role="tree" aria-labelledby={`${uid}-q`}>{group()}</div>
          )}
          {own && (
            <div className="ds-decision__own" data-node="own" data-glide={wide ? "own" : undefined} data-on={written || undefined} style={place("own", 1)} onPointerEnter={() => setOver("own")} onPointerLeave={() => setOver(null)}>
              {written ? <p>{(answer as { text: string }).text}</p> : (
                <>
                  <TextArea
                    aria-label="Your own instruction" placeholder="Or say what to do instead" minRows={1} maxRows={4} value={mine.text} readOnly={!!busy} error={error?.action === "own" ? error.text : undefined}
                    onChange={(e) => { const next = e.target.value; setMine((m) => ({ ...m, text: next })); if (error) clearError(); }}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!e.repeat) say(); } }}
                  />
                  {busy === "own" ? <span className="ds-decision__send"><StatusGlyph status="running" title="Sending" /></span>
                    : text && <IconButton className="ds-decision__send" size="sm" variant="primary" icon={<HugeiconsIcon icon={ArrowUp02Icon} size={14} strokeWidth={2} />} label="Send" disabled={!!busy} onClick={say} />}
                </>
              )}
            </div>
          )}
        </div>
      )}
      {hidden > 0 && !bones && <button type="button" className="ds-decision__all" style={{ marginInlineStart: wide ? QUESTION + GAP : NODE_INDENT }} onClick={() => setMine((m) => ({ ...m, all: true }))}>{`${hidden} more`}</button>}
      <Announce>{said || (asked ? `One more question: ${asked.question}` : "")}</Announce>
    </section>
  );
}

const css = `
.ds-decision { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-decision__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-width: 480px; }
.ds-decision__canvas[data-wide] { display: block; max-width: none; }
.ds-decision__more { display: contents; }
.ds-decision__canvas .ds-node, .ds-decision__more > p, .ds-decision__own { width: auto; }
.ds-decision__canvas[data-wide] .ds-node, .ds-decision__canvas[data-wide] .ds-decision__more > p, .ds-decision__canvas[data-wide] .ds-decision__own { position: absolute; }
/* A question and an instruction are read to the end, so they wrap */
.ds-decision .ds-node__name { white-space: normal; overflow-wrap: anywhere; }
.ds-decision .ds-node__who { align-items: flex-start; }
.ds-decision .ds-node__end { margin-top: 2px; }
.ds-decision__question .ds-node__line { -webkit-line-clamp: 6; }
.ds-decision__option { transition: box-shadow var(--ds-dur-2) ease; }
.ds-decision__option[aria-disabled] { cursor: default; }
/* The agent's pick has an edge of its own, and the word for it below */
.ds-decision__option[data-suggested] { box-shadow: 0 0 0 1px var(--ds-placeholder); }
.ds-decision__option[data-on], .ds-decision__own[data-on] { box-shadow: 0 0 0 1px var(--ds-wire-active); }
.ds-decision__effects { display: grid; gap: 2px; margin-top: 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-decision__effects > span { position: relative; padding-inline-start: 10px; overflow-wrap: anywhere; }
.ds-decision__effects > span::before { content: ""; position: absolute; inset: 7px auto auto 0; width: 3px; height: 3px; border-radius: 50%; background: currentColor; }
.ds-decision__option .ds-node__meta { flex-wrap: wrap; gap: 4px 6px; }
.ds-decision__more > p { box-sizing: border-box; margin: 0; padding: 0 12px; font-weight: 500; overflow-wrap: anywhere; }
.ds-decision__canvas:not([data-wide]) .ds-decision__more > p { padding-block: 4px 0; }
.ds-decision__more > .ds-decision__more > * { animation: ds-decision-in var(--ds-dur-4) var(--ds-ease) both; }
.ds-decision__own { position: relative; box-sizing: border-box; border-radius: var(--ds-radius-lg); }
.ds-decision__own > p { margin: 0; padding: 10px 12px; border-radius: inherit; background: var(--ds-surface); white-space: pre-wrap; overflow-wrap: anywhere; }
.ds-decision__own .ui-tac__input { padding-inline-end: 38px; }
.ds-decision .ds-decision__send { position: absolute; inset: 5px 5px auto auto; }
.ds-decision span.ds-decision__send { inset: 9px 9px auto auto; }
.ds-decision__all { all: unset; box-sizing: border-box; display: block; margin-top: 8px; height: 28px; padding: 0 12px; border-radius: var(--ds-radius); color: var(--ds-muted); font-size: 12px; line-height: 28px; cursor: pointer; }
.ds-decision__all:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-decision__all:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
@keyframes ds-decision-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .ds-decision__option { transition: none; } .ds-decision__more > .ds-decision__more > * { animation: none; } }
`;
