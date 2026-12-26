"use client";

import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { AgentMark, Announce, cx, Fold, Hidden, isNarrow, isOver, plural, RowGap, StatusGlyph, Style, TABLE_HEAD, TABLE_ROW, TableStyle, useAction, useControllable, useLanding, useRoving, useRowWindow, useSize, type Agent, type RunStatus } from "@/kernel";
import { Button } from "./button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Conflict Radar – several agents on branches of their own, the files they changed, and where two of them collide.
 * Built for this kit from specs/components/conflict-radar.md.
 *
 * Everything hangs on one question: what is still between these branches and the merge? mergeState() answers it in a
 * sentence, and that sentence stands next to the button all the time, instead of a gray button nobody can ask. The
 * table only shows; the ways themselves are read and picked below it, where there is room for whole sentences.
 */

export type RadarAgent = Pick<Agent, "id" | "name" | "color"> & { /** Without it the agent is done */ status?: RunStatus; branch?: string };
export type RadarEdit = {
  agentId: string;
  /** First and last line it changes, in the file as it was before */
  lines?: [from: number, to: number];
  /** Its way, in a sentence: "Rounds once, at the end" */
  summary?: string;
  /** Still writing in this file */
  active?: boolean;
};
export type RadarFile = { path: string; edits: RadarEdit[] };
/** The agent whose way is kept, by path */
export type RadarPicks = Record<string, string>;

export type ConflictRadarProps = {
  agents: RadarAgent[];
  files: RadarFile[];
  /** Leave it out and the component keeps the picks itself */
  resolved?: RadarPicks;
  defaultResolved?: RadarPicks;
  /** A way was picked for a file. null: it is open again */
  onResolve?: (path: string, agentId: string | null) => void;
  /** Gets the picks. Return a promise and the button waits for it. Without it there is no button */
  onMerge?: (picks: RadarPicks) => void | Promise<unknown>;
  /** It is merged. Nothing can be picked any more */
  merged?: boolean;
  /** Path of the open file. Starts with the first conflict */
  openPath?: string | null;
  onOpenChange?: (path: string | null) => void;
  /** Rows before it scrolls */
  visibleRows?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

/** Agents that changed a file. One that changed it in two places is one side, not two */
const sidesOf = (f: RadarFile) => [...new Set(f.edits.map((e) => e.agentId))];
export const isConflict = (f: RadarFile) => sidesOf(f).length > 1;
/** Who is kept in a file. A pick for somebody who has no edit in there any more doesn't count */
const keptIn = (f: RadarFile, picks: RadarPicks) => (Object.hasOwn(picks, f.path) && sidesOf(f).includes(picks[f.path]) ? picks[f.path] : null);
const list = (names: string[]) => (names.length > 2 ? `${names.length} agents` : names.join(" and "));

/** What is between the branches and the merge. No `reason`: nothing */
export function mergeState(files: readonly RadarFile[], agents: readonly RadarAgent[], picks: RadarPicks): { left: number; reason?: string } {
  const left = files.filter((f) => isConflict(f) && !keptIn(f, picks)).length;
  const writing = new Set(files.flatMap((f) => f.edits.filter((e) => e.active).map((e) => e.agentId)));
  const busy = agents.filter((a) => a.status !== "waiting" && (writing.has(a.id) || (a.status && !isOver(a.status)))).map((a) => a.name);
  const stuck = agents.filter((a) => a.status === "waiting").map((a) => a.name);
  const parts = [
    left ? `${plural(left, "conflict")} left` : "",
    busy.length ? `${list(busy)} ${busy.length > 1 ? "are" : "is"} still working` : "",
    stuck.length ? `${list(stuck)} ${stuck.length > 1 ? "wait" : "waits"} for you` : "",
  ].filter(Boolean);
  if (!parts.length) return files.length ? { left } : { left, reason: "Nothing to merge yet" };
  return { left, reason: parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0] };
}

const linesOf = (e: RadarEdit) => (!e.lines ? "Changed" : e.lines[0] === e.lines[1] ? `${e.lines[0]}` : `${e.lines[0]}–${e.lines[1]}`);
const cutPath = (path: string) => { const at = path.lastIndexOf("/") + 1; return [path.slice(at), path.slice(0, at).replace(/\/$/, "")]; };

/** The row that folds the calm files */
const REST = "\0rest";

export function ConflictRadar({ agents, files, resolved, defaultResolved = {}, onResolve, onMerge, merged, openPath: openProp, onOpenChange, visibleRows = 8, loading, title = "Parallel work", className }: ConflictRadarProps) {
  const uid = useId();
  const [picks, setPicks] = useControllable<RadarPicks>(resolved, defaultResolved);
  const conflicts = useMemo(() => files.filter(isConflict), [files]);
  const calm = useMemo(() => files.filter((f) => !isConflict(f)), [files]);
  // undefined: nobody has chosen yet, so the first conflict that is not settled is open. It stays open when it is settled
  const [chosen, setChosen] = useControllable<string | null | undefined>(openProp, undefined, (p) => p !== undefined && onOpenChange?.(p));
  const [begun, setBegun] = useState<string | null>(null);
  if (!begun && conflicts.length) setBegun((conflicts.find((f) => !keptIn(f, picks)) ?? conflicts[0]).path);
  const openPath = chosen === undefined ? (merged ? null : begun) : chosen;
  const open = files.find((f) => f.path === openPath);
  const [last, setLast] = useState(open);
  if (open && last !== open) setLast(open);

  const [unfolded, setUnfolded] = useState(false);
  const folds = conflicts.length > 0 && calm.length > 0;
  const rows = useMemo(() => [...conflicts.map((f) => f.path), ...(folds ? [REST] : []), ...(!folds || unfolded ? calm.map((f) => f.path) : [])], [conflicts, calm, folds, unfolded]);
  const byPath = useMemo(() => new Map(files.map((f) => [f.path, f])), [files]);

  const root = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const narrow = isNarrow(width);
  const [atPath, setAtPath] = useState<string | null>(null);
  const at = Math.max(0, rows.indexOf(atPath ?? openPath ?? ""));
  const slots = useRowWindow(box, rows.length, TABLE_ROW, [at]);
  const land = useLanding(() => box.current?.querySelector<HTMLElement>(`[data-index="${at}"] button`));
  const { busy, error, run } = useAction(root);

  const failed = merged ? undefined : error?.text;
  const state = mergeState(files, agents, picks);
  const next = open && conflicts.find((f) => f !== open && !keptIn(f, picks));
  const reason = merged ? undefined : state.reason;
  const says = merged ? "Merged" : (reason ?? (conflicts.length ? "All conflicts are settled" : "No conflicts"));

  function pick(path: string, agentId: string | null) {
    const { [path]: _, ...rest } = picks;
    setPicks(agentId === null ? rest : { ...rest, [path]: agentId });
    onResolve?.(path, agentId);
  }
  function show(path: string) {
    setChosen(path);
    setAtPath(path);
    slots.show(rows.indexOf(path));
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const to: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1, PageDown: at + slots.page, PageUp: at - slots.page };
    if (to[e.key] === undefined) return;
    e.preventDefault();
    const i = Math.min(rows.length - 1, Math.max(0, to[e.key]));
    setAtPath(rows[i]);
    slots.show(i);
    land();
    if (open && rows[i] !== REST) setChosen(rows[i]);
  }

  const [first, each] = narrow ? [132, 108] : [240, 104];
  const wide = first + agents.length * each;
  return (
    <section
      ref={root} className={cx("ds-radar", className)} aria-labelledby={uid} aria-busy={loading || undefined}
      onKeyDown={(e) => { if (e.key !== "Escape" || !open || e.defaultPrevented) return; e.preventDefault(); setAtPath(open.path); setChosen(null); land(); }}
    >
      <Style name="conflict-radar">{css}</Style>
      <TableStyle />
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {files.length > 0 && <span>{plural(files.length, "file")}, {conflicts.length ? plural(conflicts.length, "conflict") : "no conflicts"}</span>}
      </header>
      {files.length > 0 ? (
        <div className="ds-radar__body" style={{ height: TABLE_HEAD + Math.min(visibleRows, conflicts.length + (folds ? 1 + (unfolded ? calm.length : 0) : calm.length)) * TABLE_ROW }}>
          <div className="ds-table" ref={box} onScroll={slots.onScroll} style={{ "--cols": `${first}px repeat(${agents.length}, minmax(${each}px, 1fr))`, "--wide": `${Math.max(wide, width)}px` } as CSSProperties}>
            <div className="ds-table__in" style={{ minWidth: wide }}>
              <table role="table" aria-labelledby={uid} aria-rowcount={rows.length + 1}>
                <thead role="rowgroup">
                  <tr role="row" aria-rowindex={1}>
                    <th role="columnheader" scope="col">File</th>
                    {agents.map((a) => (
                      <th key={a.id} role="columnheader" scope="col" title={[a.name, a.branch].filter(Boolean).join("\n")}>
                        <AgentMark id={a.id} color={a.color} working={a.status === "running"} /><span>{a.name}</span>{a.status === "waiting" && <StatusGlyph status="waiting" size={12} title="Needs you" />}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody role="rowgroup" onKeyDown={onKeyDown}>
                  {slots.slots.map((slot) => {
                    if (typeof slot !== "number") return <RowGap key={`gap${slot.from}`} height={slot.rows * TABLE_ROW} />;
                    const path = rows[slot];
                    const stop = { tabIndex: slot === at ? 0 : -1, onFocus: () => setAtPath(path) };
                    const f = byPath.get(path);
                    if (!f) return (
                      <tr key={REST} role="row" aria-rowindex={slot + 2} data-index={slot} className="ds-radar__rest">
                        <th role="rowheader" scope="row" aria-colspan={agents.length + 1}>
                          <button type="button" className="ds-table__open" {...stop} aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)}>
                            <span>{calm.length} without a conflict</span><em>{unfolded ? "Hide" : "Show"}</em>
                          </button>
                        </th>
                      </tr>
                    );
                    const sides = sidesOf(f);
                    const clash = sides.length > 1;
                    const kept = keptIn(f, picks);
                    const [name, dir] = cutPath(path);
                    return (
                      <tr key={path} role="row" aria-rowindex={slot + 2} data-index={slot} data-clash={clash || undefined} data-on={path === openPath || undefined}>
                        <th role="rowheader" scope="row">
                          {clash && <StatusGlyph status={kept ? "done" : "waiting"} size={14} />}
                          <button type="button" className="ds-table__open" {...stop} aria-expanded={path === openPath} aria-controls={path === openPath ? `${uid}-ways` : undefined} title={path} onClick={() => setChosen(path === openPath ? null : path)}>
                            <span>{name}</span>{dir && !narrow && <em>{dir}</em>}{clash && <Hidden>{kept ? `, settled, ${agents.find((a) => a.id === kept)?.name ?? kept} is kept` : `, conflict of ${sides.length} agents`}</Hidden>}
                          </button>
                        </th>
                        {agents.map((a) => {
                          const own = f.edits.filter((e) => e.agentId === a.id);
                          if (!own.length) return <td key={a.id} role="cell"><Hidden>No change</Hidden></td>;
                          const live = own.some((e) => e.active);
                          return (
                            <td key={a.id} role="cell" title={own.map((e) => [e.lines ? `Lines ${linesOf(e)}` : "Changed", e.summary].filter(Boolean).join(": ")).join("\n")}>
                              <span className="ds-radar__edit" data-side={!clash ? "calm" : !kept ? "open" : kept === a.id ? "kept" : "out"} data-live={live || undefined}>
                                {kept === a.id && clash && <Check />}<span><Hidden>{own[0].lines ? "Lines " : ""}</Hidden>{linesOf(own[0])}{own.length > 1 && ` +${own.length - 1}`}</span>
                              </span>
                              <Hidden>{live ? ", still writing" : ""}{kept && clash ? (kept === a.id ? ", kept" : ", not kept") : ""}</Hidden>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : loading ? <Outline /> : <p className="ds-table__empty">No file is changed yet. Files show up here as the agents work, the ones two of them touch first.</p>}
      <Fold open={!!open} id={`${uid}-ways`}>
        {last && <Ways file={last} agents={agents} kept={keptIn(last, picks)} locked={!!merged || !!busy} onPick={(id) => pick(last.path, id)} next={next ? () => show(next.path) : undefined} />}
      </Fold>
      {files.length > 0 && (
        <footer className="ds-table__foot">
          <p id={`${uid}-why`} data-bad={failed ? "" : undefined} role={failed ? "alert" : undefined}>{!failed && <StatusGlyph status={reason ? (state.left || agents.some((a) => a.status === "waiting") ? "waiting" : "running") : "done"} />}{failed ?? says}</p>
          {onMerge && !merged && (
            // Not `disabled`: it can be reached and then says what is missing
            <Button size="sm" className="ds-radar__merge" aria-disabled={!!reason || undefined} aria-describedby={`${uid}-why`} loading={!!busy} onClick={() => { if (!reason) void run("merge", () => onMerge(Object.fromEntries(conflicts.map((f) => [f.path, keptIn(f, picks)!]))), { fallback: "It could not be merged. Nothing was changed." }); }}>Merge</Button>
          )}
        </footer>
      )}
      <Announce>{files.length ? says : ""}</Announce>
    </section>
  );
}

/** Each way of a file in full. With two or more of them one is picked, by hand only: the arrow keys look, Space decides */
function Ways({ file, agents, kept, locked, onPick, next }: { file: RadarFile; agents: RadarAgent[]; kept: string | null; locked: boolean; onPick: (id: string | null) => void; next?: () => void }) {
  const heading = useId();
  const sides = sidesOf(file);
  const clash = sides.length > 1;
  const start = Math.max(0, sides.indexOf(kept ?? ""));
  const keys = useRoving(sides.length, { onActivate: (i) => !locked && onPick(sides[i]) });
  const [touched, setTouched] = useState(false);
  const stop = touched ? keys.current : start;
  return (
    <div className="ds-radar__open">
      <div className="ds-radar__top">
        <p id={heading} title={file.path}>{file.path}</p>
        {clash && kept && !locked && <Button size="sm" variant="ghost" onClick={() => onPick(null)}>Undo</Button>}
        {clash && kept && next && <Button size="sm" variant="secondary" onClick={next}>Next conflict</Button>}
      </div>
      <ul role={clash ? "radiogroup" : undefined} aria-labelledby={heading} aria-disabled={(clash && locked) || undefined}>
        {sides.map((id, i) => {
          const agent = agents.find((a) => a.id === id);
          const own = file.edits.filter((e) => e.agentId === id);
          const { onFocus, ...rest } = keys.item(i);
          const radio = { role: "radio", "aria-checked": kept === id, className: "ds-radar__way", "data-kept": kept === id || undefined, "data-out": (kept && kept !== id) || undefined, ...rest, tabIndex: i === stop ? 0 : -1, onFocus: () => { onFocus(); setTouched(true); }, onClick: () => !locked && onPick(id) };
          return (
            <li key={id} role={clash ? "presentation" : undefined}>
              <div {...(clash ? radio : { className: "ds-radar__way" })}>
                {clash && <i aria-hidden="true">{kept === id && <Check />}</i>}
                <AgentMark id={id} color={agent?.color} />
                <span title={agent?.branch}>{agent?.name ?? "Unknown"}</span>
                <div>{own.map((e, k) => <p key={k}>{e.summary && `${e.summary} `}<span>{e.lines ? `${e.lines[0] === e.lines[1] ? "Line" : "Lines"} ${linesOf(e)}` : "Changed"}{e.active && ", still writing"}</span></p>)}</div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const Check = () => <svg width={12} height={12} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.8 6.3 5 8.5l4.2-4.8" /></svg>;
const Outline = () => <Loading label="Loading files" style={{ display: "block" }}><div className="ds-table__wait">{[42, 58, 36, 50].map((w) => <Skeleton key={w} line={TABLE_ROW} width={`${w}%`} height={10} />)}</div></Loading>;

const css = `
.ds-radar { container-type: inline-size; overflow: clip; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-radar p { margin: 0; }
.ds-radar > header { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 40px; padding: 0 16px; }
.ds-radar > header > span { flex: none; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-radar h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-radar__body { border-top: 0.5px solid var(--ds-border); }
.ds-radar tbody tr { --row: var(--ds-surface); }
.ds-radar .ds-table tbody tr[data-index] { overflow: clip; background: var(--row); }
.ds-radar tbody tr[data-index]:hover { --row: var(--ds-subtle-solid); }
.ds-radar tbody tr[data-on] { --row: var(--ds-subtle-strong-solid); }
/* The file stays while the agents scroll by. Its button still reaches over all of the row */
.ds-radar tr > th:first-child { position: sticky; z-index: 2; inset-inline-start: 0; gap: 8px; border-inline-end: 0.5px solid var(--ds-border); }
.ds-radar thead th:first-child { background: var(--ds-subtle-solid); }
.ds-radar tbody th:first-child { overflow: visible; background: var(--row); }
.ds-radar .ds-table__open::after { inset-inline-end: auto; width: var(--wide); }
.ds-radar .ds-table__open > em { flex: 0 9 auto; }
.ds-radar thead th { gap: 6px; }
/* In line with the words in the cells, which have a chip around them */
.ds-radar thead th:not(:first-child) { padding-inline-start: 14px; }
.ds-radar thead th > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-radar td { font-variant-numeric: tabular-nums; }
.ds-radar__edit { display: inline-flex; align-items: center; gap: 4px; min-width: 0; height: 20px; padding: 0 6px; border-radius: var(--ds-radius-sm); font-size: 12px; line-height: 16px; }
.ds-radar__edit > svg { flex: none; }
.ds-radar__edit > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-radar__edit[data-side="calm"], .ds-radar__edit[data-side="out"] { color: var(--ds-muted); }
.ds-radar__edit[data-side="open"] { background: var(--ds-warning-soft); color: var(--ds-warning); }
.ds-radar__edit[data-side="kept"] { background: var(--ds-success-soft); color: var(--ds-success); }
.ds-radar__edit[data-live]::after { content: ""; flex: none; width: 5px; height: 5px; margin-inline-start: 2px; border-radius: 50%; background: var(--ds-blue); animation: ds-radar-live 1.6s ease-in-out infinite; }
@keyframes ds-radar-live { 50% { opacity: 0.3; } }
.ds-radar tr.ds-radar__rest > th:first-child { grid-column: 1 / -1; justify-self: start; border: 0; color: var(--ds-muted); }
.ds-radar__rest .ds-table__open > span { flex: none; }

.ds-radar__open { padding: 8px 8px 10px; border-top: 0.5px solid var(--ds-border); }
.ds-radar__top { display: flex; align-items: center; gap: 4px; min-height: 28px; padding-inline-start: 8px; }
.ds-radar__top > p { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.ds-radar ul { list-style: none; display: grid; gap: 2px; margin: 4px 0 0; padding: 0; }
.ds-radar__way { box-sizing: border-box; display: flex; align-items: flex-start; gap: 10px; padding: 6px 8px; border-radius: var(--ds-radius); }
.ds-radar__way[role="radio"] { cursor: pointer; }
.ds-radar__way[role="radio"]:hover { background: var(--ds-subtle); }
.ds-radar__way[data-kept] { background: var(--ds-subtle-strong); }
.ds-radar__way:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-radar ul[aria-disabled] .ds-radar__way { cursor: default; }
.ds-radar__way > * { flex: none; }
.ds-radar__way > i { display: grid; place-items: center; box-sizing: border-box; width: 16px; height: 16px; margin-block: 2px; border: 1.5px solid var(--ds-border-strong); border-radius: 50%; }
.ds-radar__way[data-kept] > i { border-color: var(--ds-primary); background: var(--ds-primary); color: var(--ds-on-primary); }
.ds-radar__way > span:not(:has(svg)) { width: 88px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-radar__way > :is(svg, .ds-mark) { margin-block: 2px; }
.ds-radar__way > div { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-radar__way > div span { color: var(--ds-muted); font-size: 12px; line-height: 16px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.ds-radar__way[data-out] { color: var(--ds-muted); }
.ds-radar .ds-table__foot { min-height: 44px; padding-block: 8px; }
.ds-radar footer > p { display: flex; align-items: center; gap: 10px; min-width: 0; color: var(--ds-ink); font-size: 13px; }
.ds-radar footer > p[data-bad] { color: var(--ds-danger); }
.ds-radar__merge[aria-disabled]:not([data-loading]) { color: var(--ds-muted); background: var(--ds-subtle-strong); box-shadow: none; cursor: default; }
@container (max-width: 440px) { .ds-radar__way { flex-wrap: wrap; } .ds-radar__way > div { flex: 1 0 100%; box-sizing: border-box; padding-inline-start: 26px; } }
@media (prefers-reduced-motion: reduce) { .ds-radar__edit[data-live]::after { animation: none; } }
`;
