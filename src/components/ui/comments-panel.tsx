"use client";

import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Announce, ChartError, cx, formatAgo, Hidden, StatusGlyph, Style, useControllable, useFollow, useGlide, useNow, usePassed, useRowActions } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Button } from "./button-clean";
import { ChatComposer } from "./chat-composer";
import { EmptyState } from "./empty-state-clean";
import { IconButton } from "./icon-button-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Comments Panel – what people and agents say about one thing, in the order they said it.
 * Built for this kit from specs/components/comments-panel.md.
 *
 * A comment can be a remark or a command, and either can be settled. What was hard is letting go of what is settled:
 * a resolved comment stays where it is, with Undo in place of its button, for as long as somebody is in the list.
 * Several can be resolved or run at the same time, so each row has its own state and its own error.
 */

export type CommentPerson = {
  id: string;
  name: string;
  /** The address of a picture */
  avatar?: string;
  /** Drawn with an agent's mark instead of initials */
  agent?: boolean;
  color?: string;
  /** Next to the name in the list of mentions: "Checks payments" */
  hint?: string;
};
export type CommentRun = { status: "running" | "done" | "failed"; /** What came of it, or why it failed and what to do */ text?: string };
export type PanelComment = {
  id: string;
  /** Id of one of the people */
  by: string;
  /** Epoch ms */
  at: number;
  /** Names after @ are marked. One that starts with a known command can be run */
  text: string;
  resolved?: boolean;
  /** Name of who resolved it */
  resolvedBy?: string;
  /** Of a command that has run. Hand it in, and everyone sees the same */
  run?: CommentRun;
};
/** "edit", without the slash */
export type CommentCommand = { id: string; hint?: string };
export type CommentFilter = "open" | "resolved" | "all";

export type CommentsPanelProps = {
  /** The oldest first. Resolved ones too: they are only left out of the open ones */
  comments: PanelComment[];
  people: CommentPerson[];
  commands?: CommentCommand[];
  filter?: CommentFilter;
  defaultFilter?: CommentFilter;
  onFilterChange?: (filter: CommentFilter) => void;
  /** Resolved, or opened again. Reject, and the row says why */
  onResolve?: (comment: PanelComment, resolved: boolean) => unknown;
  /** Runs a command. Resolve, if you like to a sentence on what came of it, or reject with why not */
  onRun?: (comment: PanelComment, command: string) => unknown;
  /** Shows the composer. `mentions` holds the ids of the people named in it. Reject, and the text stays in the field */
  onAdd?: (text: string, mentions: string[]) => unknown;
  /** Comments before "Show earlier" */
  limit?: number;
  /** Epoch ms, for the ages */
  now?: number;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  title?: string;
  className?: string;
};

/** "/edit Shorten it" → { command: "edit", rest: "Shorten it" }. Only at the very start, and only a command that exists */
export function readCommand(text: string, commands: readonly CommentCommand[]): { command: string; rest: string } | null {
  const m = /^\/([\p{L}\p{N}_-]+)(?:\s+([\s\S]*))?$/u.exec(text.trim());
  const known = m && commands.find((c) => c.id.toLowerCase() === m[1].toLowerCase());
  return known ? { command: known.id, rest: m[2] ?? "" } : null;
}

/** Cuts a text at the names in it: "@Mara Lind" is one, "mail@Mara" and "@Marabel" are not */
export function cutMentions(text: string, people: readonly Pick<CommentPerson, "id" | "name">[]): { text: string; person?: string }[] {
  const byLength = people.filter((p) => p.name).sort((a, b) => b.name.length - a.name.length);
  if (!byLength.length) return [{ text }];
  const find = new RegExp(`(?<![\\p{L}\\p{N}])@(${byLength.map((p) => p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`, "gu");
  const out: { text: string; person?: string }[] = [];
  let at = 0;
  for (const m of text.matchAll(find)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ text: m[0], person: byLength.find((p) => p.name === m[1])!.id });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

const NO_COMMANDS: CommentCommand[] = [];
/** How long a resolved one stays after the last was resolved, once nobody is in the list any more */
const LINGER = 6000;
const keyOf = (run?: CommentRun) => (run ? `${run.status} ${run.text ?? ""}` : "");

export function CommentsPanel({
  comments, people, commands = NO_COMMANDS, filter: filterProp, defaultFilter = "open", onFilterChange, onResolve, onRun, onAdd, limit = 50, now: nowProp, loading, error, onRetry, title = "Comments", className,
}: CommentsPanelProps) {
  const root = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [filter, setFilter] = useControllable<CommentFilter>(filterProp, defaultFilter, onFilterChange);
  const [most, setMost] = useState(limit);
  const { busy, errors, run } = useRowActions();
  const now = useNow(nowProp === undefined && comments.length > 0, 30_000, nowProp);

  /* ---------- Letting go of what is resolved ---------- */

  // Resolved in this view, the newest last. They leave together, so rows move once and not under a pointer
  const [just, setJust] = useState<string[]>([]);
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const over = usePassed(just.length && !pointed && !focused ? just.join() : null, LINGER);
  useEffect(() => {
    if (over) setJust([]);
  }, [over]);
  const goal = useRef<string | null>(null);
  useLayoutEffect(() => {
    // Resolve became Undo, or the other way round. Whoever pressed it with a key is on the new one
    const id = goal.current;
    if (!id || busy[id]) return;
    goal.current = null;
    const at = document.activeElement;
    if (at && at !== document.body && !at.closest("[data-comment]")) return;
    [...(list.current?.querySelectorAll<HTMLElement>("[data-comment]") ?? [])].find((el) => el.dataset.comment === id)?.querySelector<HTMLElement>("[data-settle] button")?.focus();
  });
  function settle(c: PanelComment, resolved: boolean) {
    void run(c.id, "settle", () => onResolve!(c, resolved), {
      fallback: resolved ? "It wasn't resolved. Try again." : "It wasn't opened again. Try again.",
      done: () => {
        goal.current = c.id;
        setJust((ids) => [...ids.filter((x) => x !== c.id), ...(resolved && filter === "open" ? [c.id] : [])]);
      },
    });
  }

  /* ---------- What is shown ---------- */

  const count = comments.filter((c) => !c.resolved).length;
  const fits = comments.filter((c) => filter === "all" || (filter === "resolved" ? c.resolved : !c.resolved || just.includes(c.id)));
  const rows = fits.slice(-most);
  const { following, unseen, jump } = useFollow(view, rows.length);
  useGlide(list);
  const who = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  /* ---------- Commands ---------- */

  // What came of a run here, and what the comment said when it started. Once it says something else, that is newer
  const [came, setCame] = useState<Record<string, { from: string; run?: CommentRun }>>({});
  function start(c: PanelComment, command: string) {
    const from = keyOf(c.run);
    setCame((all) => ({ ...all, [c.id]: { from } }));
    void run(c.id, "run", () => onRun!(c, command), { fallback: "It didn't run. Try again.", done: (text) => setCame((all) => ({ ...all, [c.id]: { from, run: { status: "done", text: typeof text === "string" ? text : undefined } } })) });
  }
  function stateOf(c: PanelComment): CommentRun | undefined {
    if (busy[c.id] === "run") return { status: "running" };
    const mine = came[c.id];
    if (!mine || (c.run && keyOf(c.run) !== mine.from)) return c.run;
    const wrong = errors[c.id];
    return wrong?.action === "run" ? { status: "failed", text: wrong.text } : (mine.run ?? c.run);
  }

  const newest = comments[comments.length - 1];
  const frame = (children: ReactNode) => (
    <section ref={root} className={cx("ds-remarks", className)} aria-label={title}>
      <Style name="comments-panel">{css}</Style>
      <header>
        <h3>{title}</h3>
        {!loading && !error && comments.length > 0 && (
          <SegmentedControl<CommentFilter>
            size="sm" aria-label="Which comments" value={filter} onChange={(f) => { setJust([]); setMost(limit); setFilter(f); }}
            options={[{ value: "open", label: "Open", count: count || undefined }, { value: "resolved", label: "Resolved" }, { value: "all", label: "All" }]}
          />
        )}
      </header>
      {children}
    </section>
  );
  if (error) return frame(<div className="ds-remarks__broken"><ChartError text={error} onRetry={onRetry} /></div>);
  if (loading) {
    return frame(
      <Loading className="ds-remarks__ghosts" label="Loading the comments">
        {[220, 164, 196].map((w) => <div key={w}><Skeleton width={24} height={24} radius={12} /><div><Skeleton line={20} height={10} width={96} /><Skeleton line={20} height={10} width={w} /></div></div>)}
      </Loading>,
    );
  }
  return frame(
    <>
      <div className="ds-remarks__around">
        <div
          ref={view} className="ds-remarks__view" tabIndex={0} role="region" aria-label={`${title}, ${filter}`} onPointerEnter={() => setPointed(true)} onPointerLeave={() => setPointed(false)} onFocus={() => setFocused(true)}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocused(false)}
        >
          {fits.length > rows.length && <div className="ds-remarks__earlier"><Button size="sm" variant="ghost" onClick={() => setMost(most + limit)}>{`Show ${Math.min(limit, fits.length - rows.length)} earlier`}</Button></div>}
          {rows.length > 0 ? (
            <ul ref={list}>
              {rows.map((c) => (
                <Row
                  key={c.id} comment={c} person={who.get(c.by)} people={people} commands={commands} now={now} just={just.includes(c.id)} state={stateOf(c)} settling={busy[c.id] === "settle"}
                  error={errors[c.id]?.action === "settle" ? errors[c.id].text : undefined} onSettle={onResolve && ((resolved) => settle(c, resolved))} onRun={onRun && ((command) => start(c, command))}
                />
              ))}
            </ul>
          ) : (
            <EmptyState
              className="ds-remarks__none" bare icon={null} title={!comments.length ? "No comments yet" : filter === "resolved" ? "Nothing resolved yet" : "Nothing open"}
              text={!comments.length ? (onAdd ? "Write the first one. @ names somebody, / starts a command." : "They show up here.") : filter === "resolved" ? "Resolved comments are kept here." : "Everything is resolved."}
            />
          )}
        </div>
        {!following && rows.length > 0 && <Button className="ds-remarks__jump" size="sm" variant="secondary" onClick={jump}>{unseen ? `${unseen} new` : "To the newest"}</Button>}
      </div>
      {onAdd && <Composer people={people} commands={onRun ? commands : NO_COMMANDS} onAdd={async (text, mentions) => { await onAdd(text, mentions); if (filter === "resolved") setFilter("open"); }} />}
      <Announce>{newest ? `${count} open. Newest from ${who.get(newest.by)?.name ?? newest.by}: ${newest.text}` : ""}</Announce>
    </>,
  );
}

function Composer({ people, commands, onAdd }: { people: CommentPerson[]; commands: CommentCommand[]; onAdd: (text: string, mentions: string[]) => unknown }) {
  const references = useMemo(() => [
    ...people.map((p) => ({ id: p.id, label: p.name, hint: p.hint, trigger: "@" as const, icon: <Face person={p} size={20} /> })),
    ...commands.map((c) => ({ id: `/${c.id}`, label: c.id, hint: c.hint, trigger: "/" as const })),
  ], [people, commands]);
  return (
    <div className="ds-remarks__write">
      <ChatComposer aria-label="Comment" placeholder={commands.length ? "Comment, @ for people, / for commands" : "Comment, @ for people"} references={references} onSend={(m) => onAdd(m.text, [...new Set(cutMentions(m.text, people).flatMap((p) => p.person ?? []))])} />
    </div>
  );
}

const Face = ({ person, size = 24 }: { person?: CommentPerson; size?: 20 | 24 }) => <Avatar size={size} name={person?.name ?? "?"} src={person?.avatar} kind={person?.agent ? "agent" : "person"} seed={person?.id} color={person?.agent ? person.color : undefined} aria-hidden="true" />;

function Row({ comment: c, person, people, commands, now, just, state, settling, error, onSettle, onRun }: {
  comment: PanelComment; person?: CommentPerson; people: CommentPerson[]; commands: CommentCommand[]; now: number; just: boolean; state?: CommentRun; settling: boolean; error?: string; onSettle?: (resolved: boolean) => void; onRun?: (command: string) => void;
}) {
  const [whole, setWhole] = useState(false);
  const read = readCommand(c.text, commands);
  const text = read ? read.rest : c.text;
  const long = text.length > 420 || text.split("\n").length > 8;
  const name = person?.name ?? c.by;
  return (
    <li data-comment={c.id} data-glide={c.id} data-resolved={c.resolved || undefined}>
      <Face person={person} />
      <div className="ds-remarks__what">
        <div className="ds-remarks__line">
          <b title={name}>{name}</b>
          <time dateTime={new Date(c.at).toISOString()}>{formatAgo(c.at, now)}</time>
          <span className="ds-remarks__settle" data-settle="">
            {just && <span>Resolved</span>}
            {onSettle && (c.resolved ? <Button size="sm" variant={just ? "secondary" : "ghost"} loading={settling} onClick={() => onSettle(false)}>{just ? "Undo" : "Reopen"}</Button> : <IconButton size="sm" icon={CheckmarkCircle02Icon} label="Resolve" disabled={settling} onClick={() => onSettle(true)} />)}
          </span>
        </div>
        <p className="ds-remarks__text" dir="auto" data-cut={(long && !whole) || undefined}>
          {read && <><code>/{read.command}</code> </>}
          {cutMentions(text, people).map((p, i) => (p.person ? <span key={i} className="ds-remarks__name">{p.text}</span> : p.text))}
        </p>
        {long && <Button className="ds-remarks__all" size="sm" variant="ghost" aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? "Show less" : "Show all"}</Button>}
        {read && (state || (onRun && !c.resolved)) && (
          <div className="ds-remarks__run" data-status={state?.status}>
            {state && <p role={state.status === "failed" ? "alert" : "status"}><StatusGlyph status={state.status} /><span>{state.status === "running" ? "Running" : (state.text ?? (state.status === "done" ? "Done" : "It didn't work"))}</span></p>}
            {onRun && !c.resolved && state?.status !== "running" && state?.status !== "done" && <Button size="sm" variant="secondary" onClick={() => onRun(read.command)}>{state ? "Run again" : "Run"}<Hidden>{` /${read.command}`}</Hidden></Button>}
          </div>
        )}
        {c.resolved && !just && <p className="ds-remarks__by">{c.resolvedBy ? `Resolved by ${c.resolvedBy}` : "Resolved"}</p>}
        {error && <p className="ds-remarks__error" role="alert">{error}</p>}
      </div>
    </li>
  );
}

const css = `
.ds-remarks { container-type: inline-size; display: flex; flex-direction: column; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-remarks :is(h3, p, ul) { margin: 0; padding: 0; }
.ds-remarks header { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 40px; box-sizing: border-box; padding: 6px 8px 6px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-remarks h3 { flex: 1; min-width: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-remarks__around { position: relative; display: flex; flex-direction: column; flex: 1; min-height: 0; }
.ds-remarks__view { position: relative; flex: 1; max-height: 440px; padding: 4px; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-remarks__view:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; border-radius: var(--ds-radius); }
.ds-remarks__view > ul { position: relative; list-style: none; }
.ds-remarks__view > ul > li { display: flex; gap: 10px; padding: 8px 8px 10px 12px; border-radius: var(--ds-radius); }
.ds-remarks__view > ul > li > :first-child { flex: none; margin-top: 2px; transition: opacity var(--ds-dur-3) ease; }
.ds-remarks__what { flex: 1; min-width: 0; }
.ds-remarks__line { display: flex; align-items: center; gap: 8px; min-height: 28px; }
.ds-remarks__line > b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.ds-remarks__line > time { flex: none; font-size: 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-remarks__settle { flex: none; display: flex; align-items: center; gap: 6px; margin-inline-start: auto; font-size: 12px; color: var(--ds-muted); }
.ds-remarks__by { margin-top: 2px !important; font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-remarks__text { white-space: pre-wrap; overflow-wrap: anywhere; padding-inline-end: 8px; }
.ds-remarks__text[data-cut] { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 6; overflow: hidden; }
.ds-remarks__text code { padding: 1px 5px; border-radius: var(--ds-radius-sm); font: 500 12px/18px var(--ds-font-mono); background: var(--ds-subtle-strong); }
.ds-remarks__name { font-weight: 500; color: var(--ds-accent-ink); }
.ds-remarks .ds-remarks__all { margin: 2px 0 0 -8px; }
.ds-remarks li[data-resolved] > :first-child, .ds-remarks li[data-resolved] .ds-remarks__line > b { opacity: 0.6; }
.ds-remarks [data-resolved] .ds-remarks__text { color: var(--ds-muted); }
.ds-remarks__run { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 28px; margin-top: 4px; }
.ds-remarks__run > p { display: flex; align-items: flex-start; gap: 6px; min-width: 0; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-remarks__run > p > svg { flex: none; margin-top: 2px; color: var(--ds-accent); }
.ds-remarks__run[data-status="done"] > p > svg { color: var(--ds-green); }
.ds-remarks__run[data-status="failed"] > p, .ds-remarks__run[data-status="failed"] > p > svg, .ds-remarks__error { color: var(--ds-danger); }
.ds-remarks__run > button { flex: none; }
.ds-remarks__earlier { padding: 4px 4px 0; text-align: center; }
.ds-remarks .ds-remarks__jump { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); }
.ds-remarks__write { padding: 8px; border-top: 0.5px solid var(--ds-border); }
.ds-remarks .ds-remarks__view > .ds-remarks__none { padding: 28px 12px; }
.ds-remarks__broken { padding: 12px; }
.ds-remarks__ghosts { display: grid; gap: 20px; padding: 14px 16px 18px; }
.ds-remarks__ghosts > div { display: flex; gap: 10px; }
@media (prefers-reduced-motion: reduce) { .ds-remarks__view > ul > li > :first-child { transition: none; } }
`;
