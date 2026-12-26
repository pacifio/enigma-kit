"use client";

import { SearchIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { agentColor, AgentMark, Announce, ChartError, cx, findMatch, fitLabel, formatNumber, formatCount, listed, Marked, NodeDetails, placeTiles, plural, rankBy, SMALL_TILES, Style, TileMap, useControllable, useGlide, useRoving, useSize, type MapTile, type PlacedTile, type Rect } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";
import { TextField } from "./text-field-clean";

/*
 * Repo Map – a codebase as tiles as large as their lines, with the agents that work on it.
 * Built for this kit from specs/components/repo-map.md.
 *
 * The map is laid out once per list of files. An edit changes the lines of a file, but not its tile: a map that moves
 * under the agents can't be learned. So places are kept until a file comes or goes, and everything that happens in
 * between is color. Thousands of files don't fit as tiles anyone could hit, so small ones share a tile per folder, and
 * the list below finds every one of them.
 */

export type RepoEdit = { /** Id of the agent */ agent: string; added?: number; removed?: number };
export type RepoFile = { /** "src/lib/auth.ts". Given twice, the last one counts */ path: string; lines: number; /** Oldest first. The last one's agent colors the tile */ edits?: RepoEdit[] };
export type RepoAgent = {
  id: string;
  name: string;
  color?: string;
  /** Path of the file it is in now */
  file?: string;
  /** What it does there. "edit" without it */
  action?: "edit" | "read";
  /** "Adding token refresh" */
  task?: string;
};

export type RepoMapProps = {
  files: RepoFile[];
  /** Always in the same order, their colors come from it */
  agents?: RepoAgent[];
  title?: string;
  branch?: string;
  /** How many levels of folders make a group: 2 is "src/components" */
  depth?: number;
  /** The file whose card is open */
  openPath?: string | null;
  defaultOpenPath?: string | null;
  onOpenChange?: (path: string | null) => void;
  /** The agent whose files stay clear while the rest fades */
  agentId?: string | null;
  defaultAgentId?: string | null;
  onAgentChange?: (id: string | null) => void;
  /** Of the map, in px. Below 480px there is no map: every folder gets a row with a bar instead */
  height?: number;
  /** Files listed before "12 more" */
  rows?: number;
  loading?: boolean;
  /** What failed, as a sentence. What is still known stays */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/* ---------- The map ---------- */

const lines = (f: { lines: number }) => (Number.isFinite(f.lines) && f.lines > 0 ? f.lines : 0);
const TOP = "Top level";
export const baseOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const folderOf = (path: string, depth = 2) => path.split("/").slice(0, -1).slice(0, Math.max(1, depth)).join("/") || TOP;
// Not the kernel's SMALL_TILES: there is one per folder here, and its NUL can't be found with a selector
const REST = "\u0001";

export type RepoFolder = { name: string; lines: number; paths: string[] };
export type RepoPlan = { folders: (RepoFolder & { rect: Rect; label?: string })[]; tiles: (PlacedTile & { folder: string })[] };

/** Largest first */
export function repoFolders(files: RepoFile[], depth = 2): RepoFolder[] {
  const by = new Map<string, RepoFolder>();
  for (const f of files) {
    const name = folderOf(f.path, depth);
    const folder = by.get(name) ?? { name, lines: 0, paths: [] };
    folder.lines += lines(f);
    folder.paths.push(f.path);
    by.set(name, folder);
  }
  return [...by.values()].sort((a, b) => b.lines - a.lines);
}

/** Folders first, then the files inside each. `held` keeps the order from one list of files to the next */
export function layoutRepo(files: RepoFile[], width: number, height: number, depth = 2, held = new Map<string, string[]>()): RepoPlan {
  const hold = (key: string) => held.get(key) ?? held.set(key, []).get(key)!;
  const size = new Map(files.map((f) => [f.path, lines(f)]));
  const all = new Map(repoFolders(files, depth).map((f) => [f.name, f]));
  const plan: RepoPlan = { folders: [], tiles: [] };
  for (const placed of placeTiles([...all.values()].map((f) => ({ id: f.name, value: f.lines })), { x: 0, y: 0, width, height }, { gap: 4, fold: 36, thin: 28, most: 24, held: hold(REST) })) {
    if (placed.id === SMALL_TILES) {
      plan.tiles.push({ ...placed, id: REST, folder: "", ids: placed.ids.flatMap((name) => all.get(name)!.paths.filter((p) => size.get(p))) });
      continue;
    }
    const { rect } = placed;
    const folder = all.get(placed.id)!;
    const label = rect.height >= 52 ? fitLabel([folder.name, baseOf(folder.name)], rect) : undefined;
    plan.folders.push({ ...folder, rect, label });
    const strip = label ? 20 : 1;
    const area = { x: rect.x + 1, y: rect.y + strip, width: rect.width - 2, height: rect.height - strip - 1 };
    for (const t of placeTiles(folder.paths.map((id) => ({ id, value: size.get(id)! })), area, { fold: 11, most: 60, held: hold(folder.name) })) plan.tiles.push({ ...t, id: t.id === SMALL_TILES ? REST + folder.name : t.id, folder: folder.name });
  }
  return plan;
}

const editing = (a: RepoAgent) => a.action !== "read";
/** Two in one file, and at least one of them writes: two readers don't get in each other's way */
export const collides = (inside: RepoAgent[] = []) => inside.length > 1 && inside.some(editing);
const churn = (edits: RepoEdit[] = []) => edits.reduce((s, e) => ({ added: s.added + (e.added ?? 0), removed: s.removed + (e.removed ?? 0) }), { added: 0, removed: 0 });
const delta = ({ added, removed }: { added: number; removed: number }) => [added && `+${formatCount(added)}`, removed && `−${formatCount(removed)}`].filter(Boolean).join(" ");

const MAP_FROM = 480;
/** No list on a screen helps past this: the search does */
const MOST = 200;
const MARK = 20;
const QUIET = "color-mix(in srgb, var(--ds-slate) 55%, var(--ds-surface))";
type Scope = { id: string; label: string; paths: Set<string> };

export function RepoMap({
  files, agents = [], title = "Repository", branch, depth = 2, openPath: openProp, defaultOpenPath = null, onOpenChange, agentId: agentProp, defaultAgentId = null, onAgentChange, height = 360, rows = 6, loading, error, onRetry, className,
}: RepoMapProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const space = useRef<HTMLDivElement>(null);
  const marks = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const clicked = useRef<{ path: string; el: HTMLElement } | null>(null);
  const { width } = useSize(space);
  const [openPath, setOpenPath] = useControllable<string | null>(openProp, defaultOpenPath, onOpenChange);
  const [agentId, setAgentId] = useControllable<string | null>(agentProp, defaultAgentId, onAgentChange);
  const [at, setAt] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope | null>(null);
  const [whole, setWhole] = useState(false);
  const [allFolders, setAllFolders] = useState(false);
  const [over, setOver] = useState(false);

  const byPath = useMemo(() => new Map(files.map((f) => [f.path, f])), [files]);
  // The same files as before keep their places, whatever happened to their lines. Only a size that was missing counts
  const laid = useRef<RepoFile[]>([]);
  const held = useRef(new Map<string, string[]>());
  if (laid.current.length !== byPath.size || laid.current.some((f) => !byPath.has(f.path) || (!lines(f) && lines(byPath.get(f.path)!)))) laid.current = [...byPath.values()];
  const drawnFiles = laid.current;
  const narrow = width > 0 && width < MAP_FROM;
  const plan = useMemo(() => (width >= MAP_FROM ? layoutRepo(drawnFiles, width + 4, height + 4, depth, held.current) : { folders: [], tiles: [] }), [drawnFiles, width, height, depth]);
  const folders = useMemo(() => repoFolders([...byPath.values()], depth), [byPath, depth]);
  const tileOf = useMemo(() => new Map(plan.tiles.flatMap((t) => t.ids.map((id) => [id, t]))), [plan]);

  const color = (id: string) => { const i = agents.findIndex((a) => a.id === id); return i < 0 ? "var(--ds-slate)" : agents[i].color ?? agentColor(i); };
  const nameOf = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  const inside = new Map<string, RepoAgent[]>();
  for (const a of agents) if (a.file && byPath.has(a.file)) inside.set(a.file, [...(inside.get(a.file) ?? []), a]);
  const clashes = [...inside].filter(([, who]) => collides(who)).map(([path]) => path);
  const touched = useMemo(() => {
    const by = new Map<string, Set<string>>();
    for (const f of byPath.values()) for (const e of f.edits ?? []) by.set(e.agent, (by.get(e.agent) ?? new Set()).add(f.path));
    return by;
  }, [byPath]);
  const picked = agents.find((a) => a.id === agentId);
  const theirs = (path: string) => !picked || !!touched.get(picked.id)?.has(path) || picked.file === path;

  const doing = (path: string) => (inside.get(path) ?? []).map((a) => `${a.name} ${editing(a) ? "editing" : "reading"}`);
  const say = (f: RepoFile) => [f.path, lines(f) ? plural(f.lines, "line") : f.lines === 0 ? "empty, not in the map" : "size unknown, not in the map", collides(inside.get(f.path)) && "conflict", listed(doing(f.path)), delta(churn(f.edits))].filter(Boolean).join(", ");
  // A shared tile says that something goes on inside, fainter than a file that is one color for good reason
  const alive = new Set([...inside.keys()].map((path) => tileOf.get(path)));
  const paint = (t: PlacedTile) => {
    const alone = t.ids.length === 1;
    const busy = alone ? inside.get(t.id) : alive.has(t as (typeof plan.tiles)[number]) ? t.ids.flatMap((id) => inside.get(id) ?? []) : undefined;
    const clash = busy && (alone ? collides(busy) : clashes.some((path) => tileOf.get(path) === t));
    const last = alone ? byPath.get(t.id)?.edits?.at(-1)?.agent : undefined;
    const writer = busy?.find(editing)?.id ?? last;
    const c = clash ? "var(--ds-warning)" : writer === undefined ? QUIET : alone ? color(writer) : `color-mix(in srgb, ${color(writer)} 45%, ${QUIET})`;
    return t.ids.some(theirs) ? c : `color-mix(in srgb, ${c} 25%, var(--ds-surface))`;
  };
  const tiles = plan.tiles.map((t): MapTile => {
    if (t.id.startsWith(REST)) {
      const what = t.folder ? "small file" : "file";
      const n = t.ids.length;
      return { id: t.id, rect: t.rect, words: [t.folder ? `${n} small files` : `${n} files in small folders`, `${n} files`], name: `${plural(n, what)} in ${t.folder || "small folders"}, ${formatCount(t.value)} lines${clashes.some((c) => tileOf.get(c) === t) ? ", conflict" : ""}. Opens them in the list`, color: paint(t) };
    }
    const f = byPath.get(t.id)!;
    const base = baseOf(t.id);
    return { id: t.id, rect: t.rect, words: [base, base.replace(/(.)\.[^.]+$/, "$1")], note: delta(churn(f.edits)) || undefined, name: say(f), color: paint(t) };
  });
  // Marks that share a tile stand side by side, from its lower right corner. In a tile too small for that they stand in its middle
  const seats = new Map<string, number>();
  const spots = agents.flatMap((agent) => {
    const tile = agent.file === undefined ? undefined : tileOf.get(agent.file);
    if (!tile) return [];
    const nth = seats.get(tile.id) ?? 0;
    seats.set(tile.id, nth + 1);
    const { x, y, width: w, height: h } = tile.rect;
    const tight = Math.min(w, h) < MARK + 8;
    const left = (tight ? x + (w - MARK) / 2 : x + w - MARK - 4) - nth * (MARK - 5);
    return [{ agent, left: Math.max(0, Math.min(width - MARK, left)), top: Math.max(0, Math.min(height - MARK, tight ? y + (h - MARK) / 2 : y + h - MARK - 4)) }];
  });
  useGlide(marks);

  /* The list: what was asked for, or what is going on */
  const q = query.trim();
  const pool = useMemo(() => {
    let some = [...byPath.values()];
    if (scope) some = some.filter((f) => scope.paths.has(f.path));
    if (agentId !== null) some = some.filter((f) => touched.get(agentId)?.has(f.path) || agents.some((a) => a.id === agentId && a.file === f.path));
    if (q) return rankBy(some, q, (f) => ({ label: baseOf(f.path), more: f.path }), (a, b) => lines(b) - lines(a));
    const active = some.filter((f) => f.edits?.length || agents.some((a) => a.file === f.path));
    if (!scope && agentId === null && active.length) some = active;
    const weight = (f: RepoFile) => { const who = agents.filter((a) => a.file === f.path); return collides(who) ? 3 : who.length ? 2 : f.edits?.length ? 1 : 0; };
    const sum = (f: RepoFile) => { const c = churn(f.edits); return c.added + c.removed; };
    return some.map((f) => ({ f, w: weight(f), s: sum(f) })).sort((a, b) => b.w - a.w || b.s - a.s || lines(b.f) - lines(a.f)).map((x) => x.f);
  }, [byPath, scope, agentId, agents, touched, q]);
  const active = !q && !scope && !picked && pool.some((f) => f.edits?.length || inside.has(f.path));
  // Files don't change places under somebody's pointer
  const ranks = useRef({ key: "", order: new Map<string, number>() });
  const key = `${q}\n${scope?.id}\n${agentId}`;
  if (!over || ranks.current.key !== key) ranks.current = { key, order: new Map(pool.map((f, i) => [f.path, i])) };
  const order = ranks.current.order;
  const ranked = over ? [...pool].sort((a, b) => (order.get(a.path) ?? Infinity) - (order.get(b.path) ?? Infinity)) : pool;
  const room = whole ? MOST : rows;
  const shown = ranked.length <= room + 1 ? ranked : ranked.slice(0, room);
  const keys = useRoving(shown.length);
  useGlide(list);
  const sum = churn(pool.flatMap((f) => f.edits ?? []));
  const heading = q ? (pool.length ? plural(pool.length, "match", "matches") : "No match") : scope ? scope.label : picked ? `${plural(pool.length, "file")} of ${picked.name}` : active ? plural(pool.length, "active file") : "Largest files";

  const show = (next: Scope | null) => { setScope(next); setQuery(""); setWhole(false); if (next) setAgentId(null); };
  const openTile = (id: string, el: HTMLElement) => {
    const t = plan.tiles.find((x) => x.id === id);
    if (t && id.startsWith(REST)) return show(scope?.id === id ? null : { id, label: t.folder ? `${plural(t.ids.length, "small file")} in ${t.folder}` : `${plural(t.ids.length, "file")} in small folders`, paths: new Set(t.ids) });
    open(id, el);
  };
  const open = (path: string, el: HTMLElement) => { clicked.current = { path, el }; setOpenPath(openPath === path ? null : path); };
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented || openPath !== null || (!scope && !picked && !query)) return;
    e.preventDefault();
    show(null);
    setAgentId(null);
  };

  // Keeps its words while it fades out
  const last = useRef<string | null>(null);
  if (openPath !== null) last.current = openPath;
  const anchor = useMemo(() => ({ get current() { const c = clicked.current; return c && c.path === last.current && c.el.isConnected ? c.el : root.current?.querySelector<HTMLElement>(`[data-tile="${CSS.escape(last.current ?? "")}"]`) ?? root.current; } }), []);
  const file = last.current === null ? undefined : byPath.get(last.current);
  const each = new Map<string, RepoEdit[]>();
  for (const e of file?.edits ?? []) each.set(e.agent, [...(each.get(e.agent) ?? []), e]);

  // Says who moved where, a conflict before anything else
  const [said, setSaid] = useState("");
  const places = useRef<Map<string, string | undefined>>(new Map(agents.map((a) => [a.id, a.file])));
  useEffect(() => {
    const moved = agents.filter((a) => a.file && places.current.has(a.id) && places.current.get(a.id) !== a.file);
    places.current = new Map(agents.map((a) => [a.id, a.file]));
    if (!moved.length) return;
    const crash = moved.find((a) => collides(agents.filter((b) => b.file === a.file)));
    setSaid(crash ? `Conflict: ${listed(agents.filter((b) => b.file === crash.file).map((b) => b.name))} are in ${baseOf(crash.file!)}` : listed(moved.map((a) => `${a.name} is ${editing(a) ? "editing" : "reading"} ${baseOf(a.file!)}`)));
  }, [agents]);

  const waiting = loading && !byPath.size;
  const empty = !byPath.size;
  const most = folders[0]?.lines || 1;
  const someFolders = allFolders || folders.length <= 9 ? folders : folders.slice(0, 8);
  const scoped = !!scope || !!picked;

  return (
    // check-ok: keyboard – only Escape, for whatever has the focus inside
    <section ref={root} className={cx("ds-rmap", className)} aria-labelledby={uid} aria-busy={loading || undefined} onKeyDown={onEscape}>
      <Style name="repo-map">{css}</Style>
      <header>
        <h3 id={uid} title={title}>{title}</h3>
        {clashes.length > 0 && <Badge tone="warning">{plural(clashes.length, "conflict")}</Badge>}
        {branch && <code title={branch}>{branch}</code>}
        {!empty && <span className="ds-rmap__total">{plural(byPath.size, "file")}</span>}
      </header>
      <ChartError text={error} onRetry={onRetry} />
      {agents.length > 0 && !empty && (
        <div className="ds-rmap__agents" role="group" aria-label="Agents">
          {agents.map((a) => {
            const count = touched.get(a.id)?.size ?? 0;
            return (
              <button key={a.id} type="button" aria-pressed={a.id === agentId} title={[a.name, a.task].filter(Boolean).join(": ")} onClick={() => { setScope(null); setWhole(false); setAgentId(a.id === agentId ? null : a.id); }}>
                <AgentMark id={a.id} color={color(a.id)} working={!!a.file && editing(a)} />
                <span>{a.name}</span>
                <small>{count ? `${count} changed` : a.file ? (editing(a) ? "editing" : "reading") : "idle"}</small>
              </button>
            );
          })}
        </div>
      )}
      <div ref={space} style={waiting && !narrow ? { height } : undefined}>
        {waiting ? !narrow && <Skeleton height={height} /> : !empty && width > 0 && (narrow ? (
          <ul className="ds-rmap__folders" aria-label={`${title}, folders by size`}>
            {someFolders.map((f) => {
              const here = agents.filter((a) => a.file !== undefined && byPath.has(a.file) && folderOf(a.file, depth) === f.name);
              return (
                <li key={f.name}>
                  <button type="button" aria-pressed={scope?.id === f.name} onClick={() => show(scope?.id === f.name ? null : { id: f.name, label: `${plural(f.paths.length, "file")} in ${f.name}`, paths: new Set(f.paths) })}>
                    <span className="ds-rmap__name" title={f.name}>{f.name}</span>
                    {here.map((a) => <AgentMark key={a.id} id={a.id} name={a.name} color={color(a.id)} working={editing(a)} size={14} />)}
                    <span className="ds-rmap__lines">{formatCount(f.lines)}</span>
                    <b style={{ width: `calc((100% - 16px) * ${f.lines / most})` }} />
                  </button>
                </li>
              );
            })}
            {someFolders.length < folders.length && <li><button type="button" className="ds-rmap__more" onClick={() => setAllFolders(true)}>{folders.length - someFolders.length} more folders</button></li>}
          </ul>
        ) : (
          <div className="ds-rmap__map" style={{ height }}>
            <div className="ds-rmap__under" aria-hidden="true">{plan.folders.map((f) => <div key={f.name} style={{ left: f.rect.x, top: f.rect.y, width: f.rect.width, height: f.rect.height }}>{f.label}</div>)}</div>
            <TileMap tiles={tiles} label={`${title}, map`} height={height} at={at} onAt={setAt} openId={openPath ?? scope?.id} onOpen={openTile} />
            <div className="ds-rmap__marks" ref={marks} aria-hidden="true">
              {spots.map(({ agent, left, top }) => <span key={agent.id} data-glide={agent.id} data-dim={(picked && picked.id !== agent.id) || undefined} style={{ left, top }}><AgentMark id={agent.id} color={color(agent.id)} working={editing(agent)} size={14} /></span>)}
            </div>
          </div>
        ))}
      </div>
      {waiting ? <div className="ds-rmap__wait">{[46, 38, 60].map((w) => <Skeleton key={w} line={28} width={`${w}%`} />)}</div> : empty ? !error && <p className="ds-rmap__empty">No files yet. Once a repository is read, every file becomes a tile.</p> : (
        <>
          <div className="ds-rmap__head">
            <h4>{heading}</h4>
            {delta(sum) && <span>{delta(sum)}</span>}
            {scoped && <Button size="sm" variant="ghost" onClick={() => { show(null); setAgentId(null); }}>Show all</Button>}
            <TextField className="ds-rmap__find" size="sm" type="search" clearable placeholder="Find a file" aria-label="Find a file" value={query} onChange={(e) => { setQuery(e.target.value); setWhole(false); }} prefix={<HugeiconsIcon icon={SearchIcon} size={14} strokeWidth={1.5} aria-hidden="true" />} />
          </div>
          {!pool.length ? <p className="ds-rmap__none">{q ? `Nothing here matches “${q}”.` : picked ? `${picked.name} hasn't touched a file yet.` : "These files are gone."}</p> : (
            <ul ref={list} className="ds-rmap__list" data-long={whole || undefined} aria-label={heading} onPointerEnter={() => setOver(true)} onPointerLeave={() => { setOver(false); setAt(null); }} onFocus={() => setOver(true)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(false)}>
              {shown.map((f, i) => {
                const { onFocus, ...rove } = keys.item(i);
                const who = inside.get(f.path) ?? [];
                const by = f.edits?.at(-1)?.agent;
                const base = baseOf(f.path);
                const dir = f.path.slice(0, -base.length - 1);
                const tile = tileOf.get(f.path)?.id ?? null;
                return (
                  <li key={f.path} data-glide={f.path}>
                    <button type="button" {...rove} data-at={(at !== null && at === f.path) || openPath === f.path || undefined} aria-label={say(f)} aria-haspopup="dialog" aria-expanded={openPath === f.path} onFocus={() => { onFocus(); setAt(tile); }} onBlur={() => setAt(null)} onPointerEnter={() => setAt(tile)} onClick={(e) => open(f.path, e.currentTarget)}>
                      <span className="ds-rmap__who">{who.length ? who.slice(0, 2).map((a) => <AgentMark key={a.id} id={a.id} color={color(a.id)} working={editing(a)} size={14} />) : <i data-none={by === undefined || undefined} style={{ background: by === undefined ? undefined : color(by) }} />}</span>
                      <span className="ds-rmap__file" title={f.path}><span>{q && findMatch(base, q) ? <Marked text={base} query={q} /> : base}</span><small>{dir}</small></span>
                      {collides(who) && <Badge tone="warning">{plural(who.length, "agent")}</Badge>}
                      <span className="ds-rmap__delta">{delta(churn(f.edits))}</span>
                      <span className="ds-rmap__lines">{Number.isFinite(f.lines) ? formatCount(f.lines) : "–"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {shown.length < pool.length && (whole ? <p className="ds-rmap__none">{formatCount(pool.length - shown.length)} more. Search to find them.</p> : <button type="button" className="ds-rmap__more" onClick={() => setWhole(true)}>{formatCount(pool.length - shown.length)} more</button>)}
        </>
      )}
      <NodeDetails
        open={width > 0 && openPath !== null && !!file} onClose={() => setOpenPath(null)} anchor={anchor} title={file ? baseOf(file.path) : ""} note={file && file.path.slice(0, -baseOf(file.path).length - 1)}
        rows={file && [{ label: "Lines", value: Number.isFinite(file.lines) ? formatNumber(file.lines) : "–" }, ...[...each].map(([id, edits]) => ({ label: nameOf(id), value: delta(churn(edits)) || "changed" }))]}
      >
        {file && (inside.get(file.path) ?? []).map((a) => <p key={a.id} className="ds-rmap__now"><AgentMark id={a.id} color={color(a.id)} working={editing(a)} size={14} /><span>{a.name} is {editing(a) ? "editing" : "reading"} it{a.task && `: ${a.task}`}</span></p>)}
        {file && collides(inside.get(file.path)) && <p className="ds-rmap__clash">Their changes may overwrite each other.</p>}
      </NodeDetails>
      <Announce>{said}</Announce>
    </section>
  );
}

const css = `
.ds-rmap { container-type: inline-size; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-rmap header { display: flex; align-items: center; gap: 8px; min-height: 24px; margin-bottom: 8px; }
.ds-rmap :is(h3, h4) { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-rmap h3 { flex: 0 1 auto; }
.ds-rmap header code { flex: 1 1 48px; min-width: 48px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 400 12px/16px var(--ds-font-mono); color: var(--ds-muted); }
.ds-rmap header .ui-bdgc { flex: none; }
.ds-rmap__total { flex: none; margin-inline-start: auto; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-rmap p { margin: 0; }
.ds-rmap__agents { display: flex; flex-wrap: wrap; gap: 4px; margin: 0 -8px 8px; }
.ds-rmap__agents button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 6px; max-width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-rmap__agents button:hover { background: var(--ds-subtle); }
.ds-rmap__agents button[aria-pressed="true"] { background: var(--ds-accent-soft); }
.ds-rmap__agents span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-rmap__agents small { flex: none; font-size: 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-rmap :is(.ds-rmap__agents, .ds-rmap__list, .ds-rmap__folders) button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
/* The gap around the outer folders hangs over, so the map lines up with the text */
.ds-rmap__map { position: relative; margin: -2px; padding-bottom: 4px; }
.ds-rmap__under > div { position: absolute; box-sizing: border-box; padding: 3px 7px; overflow: hidden; white-space: nowrap; border-radius: var(--ds-radius-sm); background: var(--ds-subtle); font-size: 11px; line-height: 16px; color: var(--ds-muted); transition: left var(--ds-dur-5) var(--ds-ease), top var(--ds-dur-5) var(--ds-ease), width var(--ds-dur-5) var(--ds-ease), height var(--ds-dur-5) var(--ds-ease); }
.ds-rmap__marks { position: absolute; inset: 0; pointer-events: none; }
.ds-rmap__marks > span { position: absolute; display: grid; place-items: center; width: 20px; height: 20px; border-radius: var(--ds-radius-sm); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; transition: opacity var(--ds-dur-2) ease; }
.ds-rmap__marks > span[data-dim] { opacity: 0.35; }
.ds-rmap__head { display: flex; align-items: center; gap: 8px; min-height: 28px; margin-top: 12px; }
.ds-rmap__head > :is(span, button) { flex: none; }
.ds-rmap__head > span { font-size: 12px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-rmap__head > .ds-rmap__find { flex: none; width: 168px; margin-inline-start: auto; }
.ds-rmap :is(.ds-rmap__list, .ds-rmap__folders) { list-style: none; margin: 4px -8px 0; padding: 0; }
.ds-rmap__list[data-long] { max-height: 336px; overflow-y: auto; }
.ds-rmap :is(.ds-rmap__list, .ds-rmap__folders) button:not(.ds-rmap__more) { all: unset; position: relative; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-rmap__list button[data-at], .ds-rmap__folders button:not(.ds-rmap__more):hover { background: var(--ds-subtle); }
.ds-rmap__folders button[aria-pressed="true"]:not(.ds-rmap__more) { background: var(--ds-accent-soft); }
.ds-rmap__who { flex: none; display: flex; justify-content: center; gap: 2px; min-width: 14px; }
.ds-rmap__who i { width: 8px; height: 8px; border-radius: 2px; }
.ds-rmap__who i[data-none] { background: var(--ds-border-strong); }
.ds-rmap__file { flex: 1; display: flex; align-items: baseline; gap: 8px; min-width: 0; white-space: nowrap; }
.ds-rmap__file > * { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-rmap__file > span { flex: 0 1 auto; }
.ds-rmap__file > small { flex: 1 100 0; font-size: 12px; color: var(--ds-muted); }
.ds-rmap__list .ui-bdgc { flex: none; }
.ds-rmap__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-rmap__delta { flex: none; color: var(--ds-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.ds-rmap__lines { flex: none; min-width: 40px; text-align: end; font-variant-numeric: tabular-nums; }
/* Narrow: the bar under a folder says what its tiles would */
.ds-rmap .ds-rmap__folders button:not(.ds-rmap__more) { height: 40px; padding-bottom: 8px; }
.ds-rmap__folders b { position: absolute; inset-inline-start: 8px; bottom: 5px; height: 4px; min-width: 3px; border-radius: 2px; background: var(--ds-slate); }
.ds-rmap__more { all: unset; margin: 4px 0 0 18px; padding: 2px 4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); font-variant-numeric: tabular-nums; cursor: pointer; }
.ds-rmap__folders .ds-rmap__more { margin-inline-start: 4px; }
.ds-rmap__more:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-rmap__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-rmap .ds-rmap__none { padding: 4px 0; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-rmap .ds-rmap__empty { padding: 16px 0 8px; text-align: center; text-wrap: balance; color: var(--ds-muted); }
.ds-rmap__wait { margin-top: 12px; }
.ds-rmap .ds-rmap__now { display: flex; gap: 6px; margin-top: 8px; font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-rmap__now > span { min-width: 0; }
.ds-rmap .ds-rmap__clash { margin-top: 8px; font-size: 12px; line-height: 16px; color: var(--ds-warning); }
@container (max-width: 479px) { .ds-rmap__head { flex-wrap: wrap; } .ds-rmap__head > .ds-rmap__find { flex: 1 0 100%; width: auto; } .ds-rmap__list .ds-rmap__file > small { display: none; } }
@media (pointer: coarse) { .ds-rmap__agents button { height: 36px; } .ds-rmap .ds-rmap__list button { height: 36px; } .ds-rmap .ds-rmap__folders button:not(.ds-rmap__more) { height: 44px; } .ds-rmap__more { padding-block: 8px; } }
@media (prefers-reduced-motion: reduce) { .ds-rmap :is(.ds-rmap__under > div, .ds-rmap__marks > span) { transition: none; } }
`;
