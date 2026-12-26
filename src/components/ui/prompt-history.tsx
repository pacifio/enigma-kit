"use client";

import { PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AgentMark, Announce, around, assignLanes, cx, formatCost, Hidden, Rail, RailDot, STATUS, StatusGlyph, StatusTag, Style, useAction, useRoving, type Agent, type Checkpoint, type RailLink } from "@/kernel";
import { pathTo } from "./agent-checkpoints";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TextArea } from "./text-area-clean";

/*
 * Prompt History – what a person asked in a chat, on a rail. Editing a prompt starts a new version beside the old one.
 * Built for this kit from specs/components/prompt-history.md, with the lanes and the path of agent-checkpoints.
 *
 * Nothing is ever overwritten: the card only reports the new text, the caller adds a turn with the same parent. Which
 * version is which has to survive that, so its number belongs to the line a turn is on, not to its place in the list.
 */

/**
 * One prompt with its answer. `title` is the prompt, `status` the state of the answer ("running" while it is written,
 * "stopped" when the person moved on), `files` what the answer changed – a name ending in "/" is a folder.
 */
export type PromptTurn = Checkpoint;

export type PromptHistoryProps = {
  /** In the order they were sent. One whose parent already has a later turn is an edit and starts a new version */
  turns: PromptTurn[];
  /** The turn the chat stands on. Left out: the last one, or the version a person opened */
  head?: string;
  /**
   * A prompt was sent again with other words. Add a turn with the same `parentId` and the new text and move `head`
   * there; never change the old one. Return a promise and the box waits for it; if it rejects, the text stays.
   */
  onEdit?: (turn: PromptTurn, prompt: string) => void | Promise<unknown>;
  /** A version that was left is wanted again. Gets its last turn: move `head` there */
  onOpen?: (turn: PromptTurn) => void | Promise<unknown>;
  /** Who answers. Shown while an answer is written */
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** What the chat is about, next to the title */
  chat?: string;
  /** Rows before the rest folds away around the current one */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

const ROOT = "\0root";

/** The version each turn belongs to, from 1. A first answer carries its version on, every later one starts the next */
export function versionsOf(turns: Pick<PromptTurn, "id" | "parentId">[]): { of: Map<string, number>; count: number } {
  const of = new Map<string, number>();
  const taken = new Set<string>();
  let count = 0;
  for (const t of turns) {
    const parent = t.parentId !== undefined && of.has(t.parentId) ? t.parentId : ROOT;
    of.set(t.id, parent !== ROOT && !taken.has(parent) ? of.get(parent)! : ++count);
    taken.add(parent);
  }
  return { of, count };
}

/** "Reports/launch-email.docx" → ["launch-email", ".docx"], so the ending stays in sight when the name is too long */
export function fileParts(path: string): [string, string] {
  const folder = path.endsWith("/");
  const name = path.replace(/\/+$/, "").split("/").pop() || path;
  if (folder) return [name, "/"];
  const dot = name.lastIndexOf(".");
  return dot > 0 && name.length - dot <= 6 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
}

export function PromptHistory({ turns, head: headProp, onEdit, onOpen, agent, chat, limit = 14, loading, title = "Prompt history", className }: PromptHistoryProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [whole, setWhole] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  // What was typed into a box that is not open any more, because another one was opened
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const { busy, error, run, clearError } = useAction(root, heading);

  // On its own, the card follows the newest turn: whoever sent it wants to be there
  const last = turns[turns.length - 1]?.id;
  const [opened, setOpened] = useState<{ id: string; last?: string } | null>(null);
  const head = headProp ?? (opened?.last === last ? opened?.id : undefined) ?? last;

  const { of: version, count } = useMemo(() => versionsOf(turns), [turns]);
  const { lane, lanes } = useMemo(() => {
    // All first prompts hang on one unseen root. Otherwise an edited one would sit in the lane of the one it replaces
    const known = new Set(turns.map((t) => t.id));
    return assignLanes([{ id: ROOT }, ...turns.map((t) => ({ id: t.id, parentId: t.parentId !== undefined && known.has(t.parentId) ? t.parentId : ROOT }))]);
  }, [turns]);
  const path = useMemo(() => new Set(pathTo(turns, head)), [turns, head]);
  const parentOf = (t: PromptTurn) => (t.parentId !== undefined && version.has(t.parentId) ? t.parentId : ROOT);
  const siblings = new Map<string, number>();
  for (const t of turns) siblings.set(parentOf(t), (siblings.get(parentOf(t)) ?? 0) + 1);
  const tipOf = (t: PromptTurn) => turns.findLast((x) => version.get(x.id) === version.get(t.id))!;

  const at = turns.findIndex((t) => t.id === head);
  const [from, to] = whole ? [0, turns.length] : around(turns.length, at < 0 ? turns.length - 1 : at, limit);
  const rows = turns.slice(from, to);
  const does = (t: PromptTurn): "edit" | "open" | null => (path.has(t.id) ? (onEdit ? "edit" : null) : onOpen ? "open" : null);
  const active = rows.filter((t) => does(t));
  const keys = useRoving(active.length);
  const links: RailLink[] = rows.filter((t) => t.parentId !== undefined).map((t) => ({ from: t.parentId!, to: t.id, active: path.has(t.id) }));

  // Where the focus goes once the row is drawn: into the box that opened, back to its prompt, or on to the new version
  const next = useRef<{ row: string | null } | "box" | null>(null);
  useLayoutEffect(() => {
    const goal = next.current;
    if (!goal) return;
    next.current = null;
    if (goal === "box") {
      const el = field.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    } else {
      const id = goal.row ?? head;
      [...(root.current?.querySelectorAll<HTMLElement>("[data-turn]") ?? [])].find((el) => el.dataset.turn === id)?.querySelector("button")?.focus();
    }
  });

  // What was there when the card appeared stands still. Only what is sent later moves in
  const first = useRef<Set<string> | null>(null);
  if (!first.current && !loading) first.current = new Set(turns.map((t) => t.id));

  function choose(t: PromptTurn) {
    if (busy) return;
    clearError();
    if (does(t) === "edit") {
      next.current = "box";
      setEditing(t.id);
    } else {
      const tip = tipOf(t);
      void run(`open:${t.id}`, () => onOpen?.(tip), { done: () => setOpened({ id: tip.id, last }), fallback: "That version didn't open. You are still where you were." });
    }
  }
  function shut(t: PromptTurn, focus: string | null = t.id) {
    next.current = { row: focus };
    clearError();
    setEditing(null);
    setDrafts(({ [t.id]: _, ...others }) => others);
  }
  const wordsOf = (t: PromptTurn) => drafts[t.id] ?? t.title;
  const ready = (t: PromptTurn) => !!wordsOf(t).trim() && wordsOf(t).trim() !== t.title.trim();
  const send = (t: PromptTurn) => {
    if (ready(t)) void run(`edit:${t.id}`, () => onEdit?.(t, wordsOf(t).trim()), { done: () => shut(t, null), fallback: "The prompt wasn't sent. Your text is still here." });
  };
  function onFieldKey(e: KeyboardEvent, t: PromptTurn) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(t);
    } else if (e.key === "Escape" && !busy) {
      e.preventDefault();
      e.stopPropagation();
      shut(t);
    }
  }

  const priced = turns.filter((t) => Number.isFinite(t.cost));
  // One price is already in its row
  const cost = priced.length > 1 ? priced.reduce((sum, t) => sum + t.cost!, 0) : 0;
  const current = turns[at];
  const place = count > 1 && current ? `Version ${version.get(current.id)} of ${count}` : "";
  const answer = !current ? "" : current.status === "running" ? "The answer is being written" : current.status === "failed" ? "The answer failed" : current.status === "stopped" ? "The answer was stopped" : "Answered";

  return (
    <section ref={root} className={cx("ds-prompts", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="prompt-history">{css}</Style>
      <header>
        <h3 ref={heading} tabIndex={-1}>{title}</h3>
        {chat && <span className="ds-prompts__chat" title={chat}>{chat}</span>}
        <span className="ds-prompts__sum">{[place, cost > 0 && formatCost(cost)].filter(Boolean).join(", ")}</span>
      </header>
      {loading && !turns.length ? (
        <Loading className="ds-prompts__wait" label="Loading prompts">{[64, 46, 58].map((w) => <span key={w}><Skeleton width={16} height={16} radius="50%" /><Skeleton line width={`${w}%`} style={{ flex: 1 }} /></span>)}</Loading>
      ) : (
        <Rail links={links} lanes={lanes}>
          {from > 0 && <button type="button" className="ds-prompts__rest" onClick={() => setWhole(true)}>{from} earlier</button>}
          <ol>
            {rows.map((t) => {
              const on = path.has(t.id);
              const act = does(t);
              const status = t.status ?? "done";
              const forked = siblings.get(parentOf(t))! > 1;
              const text = t.title.trim() || "Empty prompt";
              const [name, ending] = fileParts(t.files?.[0] ?? "");
              const wrong = error?.action.endsWith(`:${t.id}`) ? error.text : null;
              const row = (
                <>
                  <span className="ds-prompts__text" dir="auto" title={text}>{text}</span>
                  {forked && <Badge title={`Version ${version.get(t.id)}`}>{`v${version.get(t.id)}`}</Badge>}
                  <span className="ds-prompts__meta">
                    {status === "running" && <span className="ds-prompts__who">{agent && <AgentMark id={agent.id} color={agent.color} />}{agent ? `${agent.name} is writing` : "Writing"}</span>}
                    {status === "failed" && <StatusTag status="failed" />}
                    {status === "stopped" && <span>{STATUS.stopped.label}</span>}
                    {!!t.files?.length && (
                      <span className="ds-prompts__file" title={t.files.join("\n")}><Hidden>Changed </Hidden><span>{name}</span>{ending && <i>{ending}</i>}{t.files.length > 1 && <b>+{t.files.length - 1}</b>}</span>
                    )}
                    {t.cost !== undefined && <span className="ds-prompts__cost">{formatCost(t.cost)}</span>}
                  </span>
                  <Hidden>{t.id === head ? "You are here." : on ? "" : "Left behind."}</Hidden>
                  {act && <span className="ds-prompts__act" data-tip={(act === "open" && tipOf(t).id === t.id) || undefined}>{act === "edit" ? <><HugeiconsIcon icon={PencilEdit02Icon} size={16} strokeWidth={1.5} aria-hidden="true" /><Hidden>Edit</Hidden></> : busy === `open:${t.id}` ? "Opening" : <>Open<Hidden> version {version.get(t.id)}</Hidden></>}</span>}
                </>
              );
              return (
                <li key={t.id} className="ds-rail__item" data-turn={t.id} data-off={!on || undefined} data-head={t.id === head || undefined} data-new={(first.current && !first.current.has(t.id)) || undefined} aria-current={t.id === head ? "step" : undefined}>
                  <RailDot id={t.id} lane={lane.get(t.id)}><StatusGlyph status={status} title={status === "done" ? STATUS.done.label : undefined} /></RailDot>
                  {editing === t.id && act === "edit" ? (
                    <div className="ds-prompts__box">
                      <TextArea ref={field} aria-label="Edit the prompt" minRows={1} maxRows={8} value={wordsOf(t)} readOnly={!!busy} onChange={(e) => { const words = e.target.value; setDrafts((d) => ({ ...d, [t.id]: words })); }} onKeyDown={(e) => onFieldKey(e, t)} />
                      {wrong && <p className="ds-prompts__error" role="alert">{wrong}</p>}
                      <div>
                        <span>{tipOf(t).id === t.id ? "This prompt stays" : "This prompt and what follows stay"} as version {version.get(t.id)}.</span>
                        <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => shut(t)}>Cancel</Button>
                        <Button size="sm" loading={busy === `edit:${t.id}`} disabled={!ready(t)} onClick={() => send(t)}>Send</Button>
                      </div>
                    </div>
                  ) : act ? (
                    <button type="button" className="ds-rail__row" aria-disabled={!!busy || undefined} onClick={() => choose(t)} {...keys.item(active.indexOf(t))}>{row}</button>
                  ) : <div className="ds-rail__row">{row}</div>}
                  {wrong && editing !== t.id && <p className="ds-prompts__error" role="alert">{wrong}</p>}
                </li>
              );
            })}
          </ol>
          {to < turns.length && <button type="button" className="ds-prompts__rest" onClick={() => setWhole(true)}>{turns.length - to} more</button>}
          {whole && turns.length > limit + 1 && <button type="button" className="ds-prompts__rest" onClick={() => setWhole(false)}>Show fewer</button>}
          {!turns.length && <p className="ds-prompts__empty">No prompts yet. Each one you send shows up here, with every version of it.</p>}
        </Rail>
      )}
      <Announce>{[place, answer].filter(Boolean).join(". ")}</Announce>
    </section>
  );
}

const css = `
.ds-prompts { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-prompts header { display: flex; align-items: baseline; gap: 8px; padding: 12px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-prompts h3 { flex: none; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-prompts h3:focus-visible { box-shadow: 0 0 0 2px var(--ds-focus); }
.ds-prompts__chat { flex: 1; min-width: 0; color: var(--ds-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-prompts__sum { margin-inline-start: auto; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-prompts__text { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-prompts .ds-rail__row { gap: 8px; }
.ds-prompts li[data-head] .ds-prompts__text { font-weight: 500; }
.ds-prompts li[data-off] > .ds-rail__row { color: var(--ds-muted); }
.ds-prompts li[data-new] { animation: ds-prompts-in var(--ds-dur-4) var(--ds-ease); }
@keyframes ds-prompts-in { from { opacity: 0; transform: translateY(4px); } }
.ds-prompts__meta { flex: 1 0 auto; display: flex; justify-content: flex-end; align-items: center; gap: 10px; height: 20px; color: var(--ds-muted); font-size: 12px; }
.ds-prompts__who { display: flex; align-items: center; gap: 6px; }
.ds-prompts__file { display: flex; min-width: 0; padding: 0 6px; border-radius: var(--ds-radius-sm); background: var(--ds-subtle-strong); line-height: 18px; white-space: nowrap; }
.ds-prompts__file > span:not([style]) { max-width: 96px; overflow: hidden; text-overflow: ellipsis; }
.ds-prompts__file i { font-style: normal; }
.ds-prompts__file b { margin-inline-start: 5px; font-weight: 500; }
.ds-prompts__cost { min-width: 38px; text-align: end; font-variant-numeric: tabular-nums; }
/* Always there, only unseen: something that takes its place on hover would push the row around */
.ds-prompts__act { flex: none; width: 40px; height: 20px; display: grid; place-items: center end; opacity: 0; color: var(--ds-ink); font-weight: 500; white-space: nowrap; transition: opacity var(--ds-dur-1) ease; }
.ds-prompts__act[data-tip], .ds-prompts button:is(:hover, :focus-visible) > .ds-prompts__act { opacity: 1; }
/* Two pixels up, so its first line is level with the dot */
.ds-prompts__box { margin-top: -2px; padding: 0 8px 10px; padding-inline-start: calc(var(--rail-text, 28px) - 4px); }
.ds-prompts__box > div:last-child { display: flex; align-items: center; justify-content: flex-end; gap: 6px; margin-top: 8px; }
.ds-prompts__box > div:last-child > span { flex: 1; min-width: 0; padding-inline-start: 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-prompts__error { margin: 0 8px 6px; padding-inline-start: calc(var(--rail-text, 28px) - 8px); color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-prompts__box > .ds-prompts__error { margin: 8px 0 0; padding-inline-start: 4px; }
.ds-prompts__rest { all: unset; box-sizing: border-box; display: block; margin-block: 1px; margin-inline-start: calc(var(--rail-text, 28px) - 4px); padding: 2px 4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-prompts__rest:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-prompts__rest:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-prompts__empty { margin: 0; padding: 18px 8px; text-align: center; color: var(--ds-muted); }
.ds-prompts__wait { display: block; margin: 6px 12px; }
.ds-prompts__wait > span { display: flex; align-items: center; gap: 8px; height: 32px; }
@media (pointer: coarse) { .ds-prompts__act { opacity: 1; } }
/* Narrow: what the answer did goes under the prompt, so the prompt keeps its room */
@container (max-width: 440px) {
  .ds-prompts__chat { display: none; }
  .ds-prompts .ds-rail__row { flex-wrap: wrap; row-gap: 0; }
  .ds-prompts__act { margin-inline-start: auto; }
  .ds-prompts__text { max-width: calc(100% - 48px); }
  .ds-prompts__text:has(+ .ui-bdgc) { max-width: calc(100% - 82px); }
  .ds-prompts__cost { min-width: 0; }
  .ds-prompts__meta { order: 1; flex: 0 0 100%; justify-content: flex-start; }
  .ds-prompts__meta:empty { display: none; }
}
@media (prefers-reduced-motion: reduce) { .ds-prompts li[data-new] { animation: none; } }
`;
