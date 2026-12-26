"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { agentColor, AgentMark, cx, DiagramHead, formatDate, formatRough, Hidden, Style, useControllable, useGlide, useNow, usePassed, BoardCard, BoardColumn, BoardColumns, BoardGrip, BoardVoice, useBoard, type Agent, type Board } from "@/kernel";
import { Button } from "./button-clean";
import { Kbd } from "./kbd-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { Switch } from "./switch-clean";

/*
 * Delegate Board – tasks on one side, agents on the other, and who is busy until when.
 * Built for this kit from specs/components/delegate-board.md.
 *
 * The time you see while a card is in the air is not a second calculation: the board is drawn as if the card had been
 * dropped, so the preview can't promise anything else. Auto uses the same preview. It shows for a second what it is
 * about to do, and does nothing that a person couldn't stop or take back in that time.
 */

export type DelegateAgent = Agent & {
  /** What it does right now, and until when, in epoch ms */
  current?: { title: string; until: number };
};
export type DelegateTask = {
  id: string;
  title: string;
  /** Ms it will probably take */
  estimate: number;
  /** Who has it. Without it nobody does */
  agentId?: string;
};
export type DelegateMode = "auto" | "manual";

export type DelegateBoardProps = {
  agents: DelegateAgent[];
  /** In the order they should be done, also within the queue of one agent */
  tasks: DelegateTask[];
  /** Change `agentId`; null means nobody again. Return a promise and the task waits in its new place, or goes back if it fails. Without it the board can only be read */
  onAssign?: (taskId: string, agentId: string | null) => void | Promise<unknown>;
  /** auto hands out one task a second, always to whoever is free first */
  mode?: DelegateMode;
  defaultMode?: DelegateMode;
  onModeChange?: (mode: DelegateMode) => void;
  title?: string;
  /** Tasks without an agent before "more" */
  limit?: number;
  /** Epoch ms. Without it the board keeps its own clock */
  now?: number;
  loading?: boolean;
  className?: string;
};

/** When an agent will be free, epoch ms: what it does now, then its queue. `now` if it has nothing to do */
export function busyUntil(agent: DelegateAgent, tasks: readonly DelegateTask[], now: number): number {
  return tasks.reduce((at, t) => at + (t.agentId === agent.id ? Math.max(0, t.estimate || 0) : 0), Math.max(now, agent.current?.until ?? now));
}

/** What Auto does next: the first task nobody has, to whoever is free first. Null when there is nothing to do */
export function nextUp(agents: readonly DelegateAgent[], tasks: readonly DelegateTask[], now: number): { id: string; to: string } | null {
  const task = tasks.find((t) => !agents.some((a) => a.id === t.agentId));
  const [first] = agents.map((a) => ({ id: a.id, at: busyUntil(a, tasks, now) })).sort((a, b) => a.at - b.at);
  return task && first ? { id: task.id, to: first.id } : null;
}

const NOBODY = "nobody";
const QUEUE = 3;
const clock = (at: number) => formatDate(at, { hour: "numeric", minute: "2-digit" });
const until = (at: number, now: number) => (at - now < 1000 ? "Free" : `Busy until ${clock(at)}`);

export function DelegateBoard({ agents, tasks, onAssign, mode: modeProp, defaultMode = "manual", onModeChange, title = "Delegate", limit = 6, now: nowProp, loading, className }: DelegateBoardProps) {
  const [mode, setMode] = useControllable(modeProp, defaultMode, onModeChange);
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [all, setAll] = useState<readonly string[]>([]);
  const now = useNow(true, 10_000, nowProp);
  const owner = (t: DelegateTask) => (agents.some((a) => a.id === t.agentId) ? t.agentId! : NOBODY);

  const give = (list: readonly DelegateTask[], id: string, to: string) => list.map((t) => (t.id === id ? { ...t, agentId: to === NOBODY ? undefined : to } : t));
  const board = useBoard({
    root, columns: [{ id: NOBODY, title: "Unassigned" }, ...agents.map((a) => ({ id: a.id, title: a.name }))], cards: tasks.map((t) => ({ id: t.id, title: t.title, column: owner(t) })),
    onMove: onAssign && ((id, to) => onAssign(id, to === NOBODY ? null : to)),
    note: (id, to) => { const a = agents.find((x) => x.id === to); return a && until(busyUntil(a, give(real, id, to), now), now); },
    fallback: () => root.current?.querySelector<HTMLElement>(`[data-column="${NOBODY}"] [data-part="grip"]`) ?? heading.current,
  });
  useGlide(root, { enabled: board.held?.by !== "pointer" });

  // As the board stands, moves on their way included, and as it would stand after the one in the air
  const real = tasks.map((t) => ({ ...t, agentId: board.columnOf(t.id) ?? t.agentId }));
  const auto = mode === "auto" && !!onAssign;
  const next = auto && !board.held && !tasks.some((t) => board.moving(t.id)) ? nextUp(agents, real, now) : null;
  const ahead = board.held ? (board.target === null ? null : { id: board.held.id, to: board.target }) : next;
  const after = ahead ? give(real, ahead.id, ahead.to) : real;
  // Trying again every second what has just failed helps nobody
  const failed = !!board.error;
  useEffect(() => { if (failed && auto) setMode("manual"); }, [failed, auto, setMode]);

  function onKeyDown(e: KeyboardEvent) {
    const agent = /^[1-9]$/.test(e.key) && agents[Number(e.key) - 1];
    const card = (e.target as Element).closest<HTMLElement>("[data-card]");
    if (!agent || !card || e.altKey || e.ctrlKey || e.metaKey || (e.target as Element).closest("[popover], input, textarea")) return;
    e.preventDefault();
    board.putBack();
    void board.move(card.dataset.card!, agent.id);
  }

  const loose = real.filter((t) => owner(t) === NOBODY);
  const looseShown = all.includes(NOBODY) ? loose : loose.slice(0, limit);
  const free = agents.filter((a) => busyUntil(a, real, now) - now < 1000);
  const first = [...agents].sort((a, b) => busyUntil(a, real, now) - busyUntil(b, real, now))[0];
  const summary = !agents.length || loading ? "" : auto ? (loose.length ? "Goes to whoever is free first" : "New tasks go to whoever is free first") : free.length > 1 ? `${free.length} agents are free` : free.length ? `${free[0].name} is free` : `${first.name} is free first`;
  // The card in the air covers the agent it is held over, so it says itself what would come of it
  const leads = (id: string) => (board.held?.id === id && ahead ? (ahead.to === NOBODY ? "Back to nobody" : `${board.placeOf(ahead.to)}, ${until(busyUntil(agents.find((a) => a.id === ahead.to)!, after, now), now).replace("Busy", "busy")}`) : undefined);
  const fold = (id: string, hidden: number) => hidden > 0 && <Button size="sm" variant="ghost" className="ds-deleg__more" onClick={() => setAll([...all, id])}>{hidden} more</Button>;

  return (
    <section className={cx("ds-deleg", className)} aria-label={title} aria-busy={loading || undefined} onKeyDown={onKeyDown}>
      <Style name="delegate-board">{css}</Style>
      <DiagramHead title={title} headingRef={heading} summary={summary}>
        {onAssign && <Switch size="sm" label="Auto" checked={auto} onChange={(e) => (board.clearError(), setMode(e.target.checked ? "auto" : "manual"))} />}
      </DiagramHead>
      <BoardColumns ref={root} template="minmax(0, 1fr) minmax(0, 1.35fr)">
        <BoardColumn board={board} id={NOBODY} title="Unassigned" count={loose.length || undefined}>
          {loading ? <Bones rows={3} height={48} /> : !loose.length ? <p className="ds-deleg__none">{tasks.length ? "Everything is handed out." : "Nothing to hand out. New tasks show up here."}</p> : (
            <div className="ds-deleg__list" role="list" aria-label="Unassigned">
              {looseShown.map((t) => (
                <BoardCard key={t.id} role="listitem" board={board} id={t.id} className="ds-deleg__task" data-next={ahead?.id === t.id || undefined}>
                  <div className="ds-deleg__row"><BoardGrip board={board} id={t.id} menuTitle="Give it to" verb="Hand out" /><span className="ds-deleg__text"><span title={t.title}>{t.title}</span><span data-changes={board.held?.id === t.id && !!ahead || undefined}>{leads(t.id) ?? `About ${formatRough(t.estimate)}`}</span></span></div>
                </BoardCard>
              ))}
            </div>
          )}
          {fold(NOBODY, loose.length - looseShown.length)}
        </BoardColumn>
        <div className="ds-deleg__agents">
          <header className="ds-column__head"><h4>Agents</h4></header>
          {loading ? <Bones rows={3} height={72} /> : !agents.length ? <p className="ds-deleg__none">No agents yet. The tasks wait until there is one.</p> : agents.map((a, i) => {
            const queue = real.filter((t) => t.agentId === a.id);
            const shown = all.includes(a.id) ? queue : queue.slice(0, QUEUE);
            const at = busyUntil(a, after, now);
            const changes = at !== busyUntil(a, real, now);
            return (
              <section key={a.id} className="ds-deleg__agent" aria-label={a.name} data-column={a.id} data-target={ahead?.to === a.id || undefined}>
                <div className="ds-deleg__who">
                  <AgentMark id={a.id} color={a.color ?? agentColor(i)} working={!!a.current && a.current.until > now} />
                  <span className="ds-deleg__name" title={a.name}>{a.name}</span>{a.model && <span className="ds-deleg__model">{a.model}</span>}
                  <span className="ds-deleg__until" data-changes={changes || undefined}>{until(at, now)}</span>
                  {onAssign && i < 9 && <Kbd size="sm" aria-hidden="true">{String(i + 1)}</Kbd>}
                </div>
                {a.current && a.current.until > now && <p className="ds-deleg__now" title={a.current.title}><Hidden>Now: </Hidden>{a.current.title}</p>}
                {shown.length > 0 && (
                  <div className="ds-deleg__queue" role="list" aria-label={`Queue of ${a.name}`}>
                    {shown.map((t) => (
                      <BoardCard key={t.id} role="listitem" board={board} id={t.id} className="ds-deleg__queued">
                        <div className="ds-deleg__row"><BoardGrip board={board} id={t.id} menuTitle="Give it to" verb="Hand out" /><span className="ds-deleg__name" title={t.title}>{t.title}</span><span className="ds-deleg__time" data-changes={board.held?.id === t.id && !!ahead || undefined}>{leads(t.id) ?? formatRough(t.estimate)}</span></div>
                      </BoardCard>
                    ))}
                  </div>
                )}
                {fold(a.id, queue.length - shown.length)}
              </section>
            );
          })}
        </div>
      </BoardColumns>
      {next && <Hand key={`${next.id} ${next.to}`} onHand={() => void board.move(next.id, next.to)} />}
      <BoardVoice board={board} />
    </section>
  );
}

/** Long enough to read who gets what, and to press the switch */
const PAUSE = 1000;
/** Waits by itself, so the board isn't drawn ten times for one task */
function Hand({ onHand }: { onHand: () => void }) {
  const over = usePassed("hand", PAUSE);
  const hand = useRef(onHand);
  hand.current = onHand;
  useEffect(() => { if (over) hand.current(); }, [over]);
  return null;
}

const Bones = ({ rows, height }: { rows: number; height: number }) => (
  <Loading className="ds-deleg__list" label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} className="ds-bcard ds-deleg__bone" style={{ height }}><Skeleton width={16} height={16} radius={4} /><Skeleton width={`${56 - i * 8}%`} height={10} /></div>)}</Loading>
);

const css = `
.ds-deleg { min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-deleg .ds-diagram__end { align-self: center; }
.ds-deleg__none { margin: 0; padding: 8px 0; color: var(--ds-muted); }
.ds-deleg__list, .ds-deleg__agents { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 8px; min-width: 0; }
.ds-deleg__list { gap: 6px; }
.ds-deleg__agents > .ds-column__head { margin-bottom: -4px; }
.ds-deleg__row { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 12px 0 8px; }
.ds-deleg__text { flex: 1; min-width: 0; display: grid; }
.ds-deleg__text > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-deleg__text > :last-child { color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
/* Auto takes this one next */
.ds-deleg__task[data-next]:not([data-held]) { box-shadow: 0 0 0 2px var(--ds-accent); }
.ds-deleg__agent { box-sizing: border-box; min-width: 0; padding: 10px 12px; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; transition: box-shadow var(--ds-dur-1) ease; }
.ds-deleg__agent[data-target] { box-shadow: 0 0 0 2px var(--ds-accent); }
.ds-deleg__who { display: flex; align-items: center; gap: 8px; }
.ds-deleg__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-deleg__who > .ds-deleg__name { font-weight: 500; }
.ds-deleg__model { flex: 0 1000 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-deleg__until { flex: none; margin-inline-start: auto; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-deleg .ds-deleg__until[data-changes], .ds-deleg .ds-deleg__text > [data-changes], .ds-deleg .ds-deleg__time[data-changes] { color: var(--ds-accent-ink); font-weight: 500; }
.ds-deleg__now { margin: 0; padding-inline-start: 24px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-deleg__queue { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; margin: 8px -4px -2px; }
/* A card in a card: flat, until it is lifted */
.ds-deleg__queued:not([data-held]) { box-shadow: none; background: var(--ds-subtle-solid); }
.ds-deleg__queued .ds-deleg__row { min-height: 32px; padding: 0 10px 0 4px; gap: 4px; }
.ds-deleg__queued .ds-deleg__name { flex: 1; }
.ds-deleg__time { flex: none; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-deleg .ds-deleg__more { margin: 6px 0 0; }
.ds-deleg__bone { display: flex; align-items: center; gap: 10px; padding: 0 12px; }
/* No keys, no numbers */
@media (pointer: coarse) { .ds-deleg__who > kbd { display: none; } }
@media (prefers-reduced-motion: reduce) { .ds-deleg__agent { transition: none; } }
`;
