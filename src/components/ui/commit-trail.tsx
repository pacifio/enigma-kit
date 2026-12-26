"use client";

import { ArrowDown01Icon, File01Icon, GitBranchIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AgentMark, Announce, Chevron, cx, Fold, formatDate, formatAgo, formatCount, Hidden, plural, Rail, RailDot, StatusGlyph, Style, toggled, useAction, useControllable, useNow, useRoving, type Agent, type RailLink } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { DropdownMenu } from "./dropdown-menu-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { Tooltip } from "./tooltip-clean";

/*
 * Commit Trail – the history of a branch that people and agents write together, one line per commit.
 * Built for this kit from specs/components/commit-trail.md.
 *
 * The rows are quiet on purpose: what changed, what kind of change, how long ago. Who wrote it is one click away, with
 * the person and the agent apart. What was hard is a merge of forty commits. The branch it brought in opens beside the
 * trail and pushes everything below it down by a thousand pixels in a blink. A line that is measured comes a frame too
 * late for that, so every row of the trail brings its own piece of it. Only the branch beside it is measured.
 */

export type CommitAuthor = Pick<Agent, "id" | "name" | "color"> & {
  /** An agent unless you say so */
  kind?: "agent" | "person";
  /** Address of a picture. A person without one gets the initials */
  avatar?: string;
};

export type TrailCommit = {
  /** The hash. Everything goes by it, and Copy hash takes it whole */
  id: string;
  /** One line. Names of branches and files in backticks become chips: "Merge `invoice-pdf` into `main`" */
  message: string;
  author: CommitAuthor;
  coAuthor?: CommitAuthor;
  /** Ms since 1970 */
  at?: number;
  /** feat, fix, refactor, perf, docs, test, chore, release, merge, or a word of your own */
  kind?: string;
  /** A release or tag, such as "v3.1" */
  tag?: string;
  files?: number;
  added?: number;
  removed?: number;
  /** The rest of the message */
  body?: string;
  /** On a merge: the commits of the branch it brought in, newest first */
  commits?: TrailCommit[];
  /** Still being written. Drop it, with the same id, once the commit is there */
  pending?: boolean;
};

export type CommitTrailProps = {
  /** Newest first */
  commits: TrailCommit[];
  /** The branch shown */
  branch?: string;
  /** With two or more, the branch in the header is a menu */
  branches?: string[];
  /** Load the other commits, then change `branch`. Return a promise and the header waits for it; if it rejects, the reason is shown */
  onBranchChange?: (branch: string) => void | Promise<unknown>;
  /** More about the names in messages, shown when the pointer rests on one: { "queue.ts": "src/webhooks, 3 commits" } */
  refs?: Record<string, string>;
  /** The open commit. One at a time, also inside of a branch */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Merges that show the branch they brought in */
  expanded?: string[];
  defaultExpanded?: string[];
  onExpandedChange?: (ids: string[]) => void;
  /** Rows shown at first, and with every press on the button below them */
  limit?: number;
  /** There are older commits than the ones given */
  hasMore?: boolean;
  /** Brings them. Add them at the end */
  onMore?: () => void | Promise<unknown>;
  /** For tests and replays */
  now?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

export type MessagePart = { text: string; ref?: "file" | "branch" };
/** Splits a message once into words and names. What has an ending is a file, anything else a branch. A single backtick is only a backtick */
export function messageParts(message: string): MessagePart[] {
  return message.split(/`([^`]+)`/).map((text, i): MessagePart => (i % 2 ? { text, ref: /\.[a-z0-9]{1,8}$/i.test(text) ? "file" : "branch" } : { text })).filter((p) => p.text);
}

const KINDS: Record<string, [string, string]> = {
  feat: ["Feature", "var(--ds-green)"], fix: ["Fix", "var(--ds-orange)"], refactor: ["Refactor", "var(--ds-purple)"], perf: ["Speed", "var(--ds-teal)"], docs: ["Docs", "var(--ds-blue)"],
  test: ["Tests", "var(--ds-amber)"], chore: ["Chore", "var(--ds-slate)"], release: ["Release", "var(--ds-pink)"], merge: ["Merge", "var(--ds-indigo)"],
};
const plain = (message: string) => message.replace(/`([^`]+)`/g, "$1").trim() || "No message";
const names = (c: TrailCommit) => (c.coAuthor ? `${c.author.name} with ${c.coAuthor.name}` : c.author.name);
const isTime = (at?: number): at is number => typeof at === "number" && Number.isFinite(at);
const fullDate = (at: number) => formatDate(at, { dateStyle: "medium", timeStyle: "short" });
/** The id of the end of the trail, which is no commit */
const OLDER = "\0older";

export function CommitTrail({
  commits, branch, branches = [], onBranchChange, refs = {}, open: openProp, defaultOpen = null, onOpenChange, expanded: expandedProp, defaultExpanded = [], onExpandedChange,
  limit = 30, hasMore, onMore, now: nowProp, loading, title = "Commits", className,
}: CommitTrailProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const now = useNow(true, 60_000, nowProp);
  const [open, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [expanded, setExpanded] = useControllable<string[]>(expandedProp, defaultExpanded, onExpandedChange);
  const [shown, setShown] = useState(limit);
  const [copied, setCopied] = useState<string | null>(null);
  const { busy, error, run, clearError } = useAction<"branch" | "more" | "copy">(root, heading);

  const parts = useMemo(() => new Map(commits.flatMap((c) => [c, ...(c.commits ?? [])]).map((c) => [c.message, messageParts(c.message)])), [commits]);
  const rows = commits.slice(0, shown);
  const folded = commits.length - rows.length;
  const lanes = rows.some((c) => c.commits?.length) ? 2 : 1;
  const unfolded = (c: TrailCommit) => !!c.commits?.length && expanded.includes(c.id);

  // One tab stop for the trail. A commit that is still written can't be opened, so the arrows pass it by
  const stops = rows.flatMap((c) => [...(c.pending ? [] : [{ c, of: null as TrailCommit | null }]), ...(unfolded(c) ? c.commits!.filter((x) => !x.pending).map((x) => ({ c: x, of: c })) : [])]);
  const keys = useRoving(stops.length);

  const links: RailLink[] = [];
  const older = folded > 0 || !!hasMore;
  const nextOf = (c: TrailCommit) => rows[rows.indexOf(c) + 1]?.id ?? (older ? OLDER : undefined);
  rows.forEach((c) => {
    const next = nextOf(c);
    if (!unfolded(c)) return;
    const ids = [c.id, ...c.commits!.map((x) => x.id), ...(next ? [next] : [])];
    ids.slice(1).forEach((to, k) => links.push({ from: ids[k], to, late: true }));
  });

  // What was there when the card appeared stands still. Only what is committed later moves in
  const first = useRef<Set<string> | null>(null);
  if (!first.current && !loading && commits.length) first.current = new Set(commits.map((c) => c.id));
  const at = useRef(branch);
  useLayoutEffect(() => {
    if (at.current === branch) return;
    at.current = branch;
    first.current = null;
    setShown(limit);
  }, [branch, limit]);

  const act = (c: TrailCommit) => {
    clearError();
    if (c.commits?.length) setExpanded((l) => toggled(l, c.id));
    else setOpen(open === c.id ? null : c.id);
  };
  function onKeyDown(e: KeyboardEvent, c: TrailCommit, of: TrailCommit | null) {
    if (e.key !== "Escape") return;
    if (open === c.id) setOpen(null);
    else if (unfolded(c)) setExpanded((l) => l.filter((x) => x !== c.id));
    else if (of) {
      // From inside of a branch: folds it, and stands on its merge
      setExpanded((l) => l.filter((x) => x !== of.id));
      keys.focus(stops.findIndex((s) => s.c.id === of.id));
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  const copy = (c: TrailCommit) => void run("copy", () => {
    if (!navigator.clipboard) throw new Error("Copying isn't allowed here.");
    return navigator.clipboard.writeText(c.id);
  }, { done: () => setCopied(c.id), fallback: "Copying isn't allowed here." });

  const message = (c: TrailCommit) => {
    const list = parts.get(c.message) ?? [];
    return (
      <span className="ds-commits__text" title={plain(c.message)}>
        {list.length ? list.map((p, i) => {
          // The long pieces give way first, or a cut line would be nothing but dots
          const style = p.text.length > 9 ? { flexShrink: 1000, minWidth: p.ref ? 52 : 24 } : undefined;
          if (!p.ref) return <span key={i} style={style}>{p.text.trim()}</span>;
          const chip = <span key={i} className="ds-commits__ref" style={style}><HugeiconsIcon icon={p.ref === "file" ? File01Icon : GitBranchIcon} size={12} strokeWidth={1.5} aria-hidden="true" /><span>{p.text}</span></span>;
          return refs[p.text] ? <Tooltip key={i} content={refs[p.text]}>{chip}</Tooltip> : chip;
        }) : <span data-quiet="">No message</span>}
      </span>
    );
  };
  const who = (a: CommitAuthor) => (
    <span className="ds-commits__who">{a.kind === "person" ? <Avatar name={a.name} src={a.avatar} size={20} aria-hidden="true" /> : <AgentMark id={a.id} color={a.color} />}{a.name}</span>
  );
  const details = (c: TrailCommit) => (
    <div className="ds-commits__more">
      <div className="ds-commits__by">{who(c.author)}{c.coAuthor && <><span>with</span>{who(c.coAuthor)}</>}</div>
      {c.body && <p>{c.body}</p>}
      <div className="ds-commits__facts">
        {isTime(c.at) && <span>{fullDate(c.at)}</span>}
        {!!c.files && <span>{plural(c.files, "file")}</span>}
        {(!!c.added || !!c.removed) && <span><ins><Hidden>added </Hidden>+{formatCount(c.added ?? 0)}</ins> <del><Hidden>removed </Hidden>−{formatCount(c.removed ?? 0)}</del></span>}
        <code title={c.id}>{c.id.slice(0, 8)}</code>
        <Button size="sm" variant="ghost" onClick={() => copy(c)}>{copied === c.id ? "Copied" : "Copy hash"}</Button>
      </div>
      {error?.action === "copy" && <p role="alert" data-wrong="">{error.text}</p>}
    </div>
  );

  const row = (c: TrailCommit, of: TrailCommit | null) => {
    const index = stops.findIndex((s) => s.c === c);
    const branchOf = c.commits?.length ? c.commits : null;
    const isOpen = branchOf ? unfolded(c) : open === c.id;
    const [kind, color] = KINDS[c.kind ?? ""] ?? [c.kind, "var(--ds-slate)"];
    const end = (
      <span className="ds-commits__end">
        {c.tag && <Badge className="ds-commits__tag" title={c.tag}>{c.tag}</Badge>}
        {kind && <Badge className="ds-commits__kind" title={kind} icon={<i style={{ background: color }} />}><span className="ds-commits__word">{kind}</span></Badge>}
        {c.pending ? <span className="ds-commits__writes">Committing</span> : <time title={isTime(c.at) ? fullDate(c.at) : undefined} dateTime={isTime(c.at) ? new Date(c.at).toISOString() : undefined}>{isTime(c.at) ? formatAgo(c.at, now) : ""}</time>}
      </span>
    );
    const keyProps = index < 0 ? undefined : keys.item(index);
    return (
      <li key={c.id} className="ds-rail__item" data-commit={c.id} data-open={(!branchOf && isOpen) || undefined} data-branch={of ? "" : undefined} data-line={of || !nextOf(c) ? undefined : c.pending || nextOf(c) === OLDER ? "off" : "on"} data-new={(!of && first.current && !first.current.has(c.id)) || undefined}>
        <RailDot id={c.id} lane={of ? 1 : 0}>{c.pending ? <StatusGlyph status="running" /> : <i className="ds-commits__dot" data-merge={branchOf ? "" : undefined} />}</RailDot>
        {c.pending ? <div className="ds-rail__row"><Hidden>{names(c)} is committing: </Hidden>{message(c)}{end}</div> : (
          <button
            type="button" className="ds-rail__row" aria-expanded={isOpen} onClick={() => act(c)} {...keyProps}
            aria-label={[plain(c.message), names(c), kind, c.tag, branchOf && `brings in ${plural(branchOf.length, "commit")}`, isTime(c.at) && fullDate(c.at)].filter(Boolean).join(", ")}
            onKeyDown={(e) => { onKeyDown(e, c, of); keyProps?.onKeyDown(e); }}
          >
            {message(c)}
            {branchOf && <span className="ds-commits__count">{branchOf.length}<Chevron open={isOpen} /></span>}
            {end}
          </button>
        )}
        {!c.pending && (
          <Fold open={isOpen}>
            {details(c)}
            {branchOf && <ol aria-label={`Commits of ${plain(c.message)}`}>{branchOf.map((x) => row(x, c))}</ol>}
          </Fold>
        )}
      </li>
    );
  };

  const newest = commits.find((c) => !c.pending);
  const writes = commits.filter((c) => c.pending).length;
  const switcher = branches.length > 1 && !!onBranchChange;
  const label: ReactNode = <><HugeiconsIcon icon={GitBranchIcon} size={14} strokeWidth={1.5} aria-hidden="true" /><span title={branch}>{branch}</span></>;
  return (
    <section ref={root} className={cx("ds-commits", className)} aria-label={branch ? `${title} on ${branch}` : title} aria-busy={loading || busy === "branch" || undefined}>
      <Style name="commit-trail">{css}</Style>
      <header>
        <h3 ref={heading} tabIndex={-1}>{title}</h3>
        {switcher ? (
          <DropdownMenu
            align="end" aria-label="Branch" className="ds-commits__switch"
            items={branches.map((b) => ({ label: b, checked: b === branch, onSelect: () => { if (b !== branch) void run("branch", () => onBranchChange!(b), { fallback: "That branch didn't load. You still see the one from before." }); } }))}
            trigger={({ triggerProps }) => <button type="button" className="ds-commits__branch" {...triggerProps} aria-label={`Branch ${branch ?? ""}`} aria-busy={busy === "branch" || undefined}>{label}{busy === "branch" ? <StatusGlyph status="running" size={12} /> : <HugeiconsIcon icon={ArrowDown01Icon} size={12} strokeWidth={1.8} aria-hidden="true" />}</button>}
          />
        ) : branch && <span className="ds-commits__branch">{label}</span>}
      </header>
      {error && error.action !== "copy" && <p className="ds-commits__error" role="alert">{error.text}</p>}
      {loading && !commits.length ? (
        <Loading className="ds-commits__wait" label="Loading commits">{[62, 48, 70, 54].map((w) => <span key={w}><Skeleton width={8} height={8} radius="50%" /><Skeleton line width={`${w}%`} style={{ flex: 1 }} /></span>)}</Loading>
      ) : !commits.length ? (
        <p className="ds-commits__empty">No commits yet. The first one shows up here once it is made.</p>
      ) : (
        <Rail links={links} lanes={lanes}>
          <ol aria-label={branch ? `Commits on ${branch}` : title}>{rows.map((c) => row(c, null))}</ol>
          {older && (
            <div className="ds-rail__item ds-commits__older">
              <RailDot id={OLDER}><i className="ds-commits__dot" data-older="" /></RailDot>
              {folded > 0 || onMore ? (
                <button type="button" aria-disabled={busy === "more" || undefined} onClick={() => (folded > 0 ? setShown((n) => n + limit) : void run("more", () => onMore!(), { done: () => setShown((n) => n + limit), fallback: "The older commits didn't load. Try it again." }))}>
                  {busy === "more" ? "Loading older commits" : folded > limit ? `${limit} of ${folded} older commits` : folded > 0 ? plural(folded, "older commit") : "Older commits"}
                </button>
              ) : <span>Older commits aren't shown here</span>}
            </div>
          )}
        </Rail>
      )}
      {/* Starts over with every branch: another branch is no news */}
      <Announce key={branch ?? ""}>{[writes > 0 && `${plural(writes, "commit")} being written`, newest && `${names(newest)} committed: ${plain(newest.message)}`].filter(Boolean).join(". ")}</Announce>
    </section>
  );
}

const css = `
.ds-commits { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-commits header { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-commits h3 { flex: none; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-commits h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-commits__switch, .ds-commits header > .ds-commits__branch { min-width: 0; margin-inline-start: auto; }
.ds-commits__branch { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 6px; max-width: 100%; min-width: 0; height: 20px; color: var(--ds-muted); }
.ds-commits__branch > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-commits__branch > svg { flex: none; }
.ds-commits button.ds-commits__branch { height: 28px; margin-block: -4px; margin-inline-end: -8px; max-width: calc(100% + 8px); padding: 0 8px; border-radius: var(--ds-radius); color: var(--ds-ink); cursor: pointer; }
.ds-commits button.ds-commits__branch:is(:hover, [aria-expanded="true"]) { background: var(--ds-subtle-strong); }
.ds-commits button.ds-commits__branch:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-commits .ds-rail__row { gap: 8px; }
.ds-commits .ds-rail__item[data-open] { background: var(--ds-subtle); }
.ds-commits .ds-rail__item[data-open] > button.ds-rail__row:hover { background: none; }
.ds-commits li[data-new] { animation: ds-commits-in var(--ds-dur-4) var(--ds-ease); }
@keyframes ds-commits-in { from { opacity: 0; transform: translateY(-4px); } }
/* Without the disc of the kernel's dot: these are small, and the line runs right into them */
.ds-commits .ds-rail__dot { display: grid; place-items: center; width: 16px; height: 16px; }
.ds-commits .ds-rail__dot:has(> .ds-commits__dot) { background: none; }
/* From its dot to the next one, however tall the row is right now. What isn't there yet isn't connected in color either */
.ds-commits [data-line]::before { content: ""; position: absolute; top: 16px; bottom: -16px; inset-inline-start: 11.25px; width: 1.5px; background: var(--ds-wire); pointer-events: none; }
.ds-commits [data-line="on"]::before { background: var(--ds-wire-active); }
.ds-commits__dot { box-sizing: border-box; width: 8px; height: 8px; border-radius: 50%; background: var(--ds-wire-active); }
.ds-commits__dot[data-merge] { width: 10px; height: 10px; border: 2px solid var(--ds-wire-active); background: var(--ds-surface); }
.ds-commits [data-branch] .ds-commits__dot { width: 6px; height: 6px; background: var(--ds-muted); }
.ds-commits__dot[data-older] { width: 5px; height: 5px; background: var(--ds-placeholder); }
.ds-commits__text { flex: 0 1 auto; display: flex; align-items: center; gap: 4px; min-width: 0; height: 20px; overflow: hidden; white-space: nowrap; }
.ds-commits__text > span { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-commits__text > span[data-quiet] { color: var(--ds-muted); }
.ds-commits [data-branch] .ds-commits__text { color: var(--ds-muted); }
.ds-commits__text > .ds-commits__ref { display: flex; align-items: center; gap: 4px; height: 18px; padding: 0 5px; border-radius: var(--ds-radius-sm); background: var(--ds-subtle-strong); font-size: 12px; line-height: 18px; color: var(--ds-ink); }
.ds-commits__ref > svg { flex: none; color: var(--ds-muted); }
.ds-commits__ref > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-commits__count { flex: none; display: flex; align-items: center; gap: 2px; font-size: 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-commits__end { flex: none; display: flex; align-items: center; gap: 8px; height: 20px; margin-inline-start: auto; font-size: 12px; color: var(--ds-muted); }
.ds-commits__end > .ds-commits__tag { display: block; box-sizing: border-box; line-height: 18px; max-width: 96px; overflow: hidden; text-overflow: ellipsis; }
.ds-commits__kind i { display: block; width: 6px; height: 6px; border-radius: 50%; }
.ds-commits__end time { min-width: 28px; text-align: end; font-variant-numeric: tabular-nums; }
.ds-commits__writes { color: var(--ds-info); }
.ds-commits__more { display: grid; gap: 8px; padding-block: 2px 10px; padding-inline: var(--rail-text, 28px) 8px; }
.ds-commits__more p { margin: 0; overflow-wrap: anywhere; }
.ds-commits__more p[data-wrong] { color: var(--ds-danger); }
.ds-commits__by, .ds-commits__who { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
.ds-commits__by > span:not(.ds-commits__who) { color: var(--ds-muted); }
.ds-commits__facts { display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; font-size: 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-commits__facts code { font: 400 12px/16px var(--ds-font-mono); }
.ds-commits__facts > button { margin-inline: -8px; }
.ds-commits__facts ins { text-decoration: none; color: var(--ds-success); }
.ds-commits__facts del { text-decoration: none; color: var(--ds-danger); }
.ds-commits__older { display: flex; align-items: center; min-height: 32px; padding-inline-start: calc(var(--rail-text, 28px) - 4px); color: var(--ds-muted); }
.ds-commits__older > span:not(.ds-rail__dot) { padding: 2px 4px; }
.ds-commits__older > button { all: unset; box-sizing: border-box; padding: 2px 4px; border-radius: var(--ds-radius-sm); cursor: pointer; }
.ds-commits__older > button:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-commits__older > button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-commits__error { margin: 0; padding: 8px 16px 0; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-commits__empty { margin: 0; padding: 20px 16px 24px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-commits__wait { display: block; margin: 6px 16px; }
.ds-commits__wait > span { display: flex; align-items: center; gap: 16px; height: 32px; }
/* Narrow: the dot is enough for the kind, and its word is in the title and the row's name */
@container (max-width: 440px) {
  .ds-commits .ds-commits__kind { padding: 0; background: none; box-shadow: none; }
  .ds-commits__word, .ds-commits__ref > svg { display: none; }
  /* One running line that ends in one ellipsis. Cut piece by piece, there would be more dots than words. The names lose
     their chips, because half a chip would stand behind the ellipsis */
  .ds-commits__text { display: block; text-overflow: ellipsis; }
  .ds-commits__text > .ds-commits__ref { display: inline; margin-inline: 4px; padding: 0; background: none; font-size: inherit; font-weight: 500; }
  .ds-commits__text > .ds-commits__ref:first-child { margin-inline-start: 0; }
  .ds-commits__end > .ds-commits__tag { max-width: 56px; }
}
@media (prefers-reduced-motion: reduce) { .ds-commits li[data-new] { animation: none; } }
`;
