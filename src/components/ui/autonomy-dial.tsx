"use client";

import { SquareLock02Icon, SquareUnlock02Icon } from "@hugeicons/core-free-icons";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Announce, cx, plural, Style, toggled, useControllable, useGlide, useRoving, type Risk } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Autonomy Dial – how much an agent may do on its own, shown with its real actions.
 * Built for this kit from specs/components/autonomy-dial.md.
 *
 * A level is an abstract word until you see what it moves. So the dial sorts the agent's own actions into "Runs on its
 * own" and "Asks you first", and every one glides to its place. The rule behind it is `asksFirst`, exported and free
 * of React: use the same function where the agent acts, or the setting and the behavior drift apart.
 */

/** When the agent asks: before every action, before risky ones, or never */
export type AutonomyLevel = "always" | "risky" | "never";
export type AgentAction = {
  id: string;
  /** "Send emails" */
  label: string;
  /** Where or how much: "Up to $500 a day" */
  detail?: string;
  risk: Risk;
};

export type AutonomyDialProps = {
  actions: AgentAction[];
  level?: AutonomyLevel;
  defaultLevel?: AutonomyLevel;
  onLevelChange?: (level: AutonomyLevel) => void;
  /** Ids of actions that always ask, whatever the level */
  pinned?: string[];
  defaultPinned?: string[];
  onPinnedChange?: (ids: string[]) => void;
  /** Usually the agent's name */
  title?: string;
  subtitle?: ReactNode;
  /** Why a change couldn't be saved, and what applies now */
  error?: ReactNode;
  /** Actions per group before "12 more" */
  limit?: number;
  /** Its outline, while the actions are on their way */
  loading?: boolean;
  className?: string;
};

const LEVELS: { value: AutonomyLevel; label: string }[] = [
  { value: "always", label: "Always ask" },
  { value: "risky", label: "Ask if risky" },
  { value: "never", label: "Full auto" },
];
const RISK = { low: null, medium: { tone: "warning", label: "Medium risk" }, high: { tone: "danger", label: "High risk" } } as const;

/** The rule. A locked action always asks. Otherwise the level decides, and "risky" lets only low risk through */
export function asksFirst(action: Pick<AgentAction, "id" | "risk">, level: AutonomyLevel, pinned: readonly string[] = []): boolean {
  return pinned.includes(action.id) || level === "always" || (level === "risky" && action.risk !== "low");
}

/** Every action in exactly one of the two lists, in the order it came. An id that comes twice counts once */
export function groupActions<T extends Pick<AgentAction, "id" | "risk">>(actions: readonly T[], level: AutonomyLevel, pinned: readonly string[] = []): { alone: T[]; asks: T[] } {
  const seen = new Set<string>();
  const out = { alone: [] as T[], asks: [] as T[] };
  for (const a of actions) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    out[asksFirst(a, level, pinned) ? "asks" : "alone"].push(a);
  }
  return out;
}

/** What the level means for these very actions. The highest one names the worst it can do now, the riskiest first */
export function levelSentence(level: AutonomyLevel, alone: readonly AgentAction[]): string {
  if (level === "always") return "It asks before every action, even harmless ones.";
  if (level === "risky") return "Low-risk actions just happen. It asks before anything that could do harm.";
  const risky = [...alone.filter((a) => a.risk === "high"), ...alone.filter((a) => a.risk === "medium")].map((a) => `“${a.label}”`);
  if (!alone.length) return "Nothing would stop it, but every action is locked. It still asks each time.";
  if (!risky.length) return "It does all of this without asking.";
  const named = risky.length > 3 ? [...risky.slice(0, 2), `${risky.length - 2} more risky actions`] : risky;
  return `It does all of this without asking, including ${named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named.at(-1)}` : named[0]}.`;
}

export function AutonomyDial({
  actions, level: levelProp, defaultLevel = "risky", onLevelChange, pinned: pinnedProp, defaultPinned = [], onPinnedChange,
  title = "Agent permissions", subtitle = "What it may do without asking you", error, limit = 8, loading, className,
}: AutonomyDialProps) {
  const uid = useId();
  const [level, setLevel] = useControllable(levelProp, defaultLevel, onLevelChange);
  const [pinned, setPinned] = useControllable(pinnedProp, defaultPinned, onPinnedChange);
  const [more, setMore] = useState({ alone: false, asks: false });
  const groups = useRef<HTMLDivElement>(null);
  // The lock that was just pressed. Its row moves to the other list, and the focus has to go with it
  const follow = useRef<string | null>(null);

  const { alone, asks } = groupActions(actions, level, pinned);
  const cut = { alone: more.alone ? alone : alone.slice(0, limit), asks: more.asks ? asks : asks.slice(0, limit) };
  const keys = useRoving(cut.alone.length + cut.asks.length);
  useGlide(groups);
  useLayoutEffect(() => {
    if (!follow.current) return;
    groups.current?.querySelector<HTMLElement>(`[data-lock="${CSS.escape(follow.current)}"]`)?.focus();
    follow.current = null;
  });

  function lock(action: AgentAction, button: HTMLElement) {
    const next = toggled(pinned, action.id);
    const after = groupActions(actions, level, next);
    const to = asksFirst(action, level, next) ? "asks" : "alone";
    // Never move something into the part that is folded away
    if (after[to].findIndex((a) => a.id === action.id) >= limit) setMore((m) => ({ ...m, [to]: true }));
    if (document.activeElement === button) follow.current = action.id;
    setPinned(next);
  }

  const list = (which: "alone" | "asks", heading: string, empty: string, offset: number) => {
    const all = which === "alone" ? alone : asks;
    return (
      <section aria-labelledby={`${uid}-${which}`}>
        <h4 id={`${uid}-${which}`} data-glide={`:${which}`}>{heading}</h4>
        {all.length ? (
          <ul>
            {cut[which].map((a, i) => {
              const risk = RISK[a.risk];
              const locked = pinned.includes(a.id);
              return (
                <li key={a.id} data-glide={a.id}>
                  <span className="ds-dial__label">{a.label}{a.detail && <span className="ds-dial__quiet">{` ${a.detail}`}</span>}</span>
                  {risk && <Badge tone={risk.tone}>{risk.label}</Badge>}
                  <IconButton
                    size="sm" pressed={locked} data-lock={a.id} icon={locked ? SquareLock02Icon : SquareUnlock02Icon}
                    label={`Always ask: ${a.label}`} title={locked ? "Always asks. Click to unlock" : "Lock it, so it always asks"} onClick={(e) => lock(a, e.currentTarget)} {...keys.item(offset + i)}
                  />
                </li>
              );
            })}
          </ul>
        ) : <p className="ds-dial__none" data-glide={`:${which}-none`}>{empty}</p>}
        {all.length > limit && <Button size="sm" variant="ghost" aria-expanded={more[which]} onClick={() => setMore({ ...more, [which]: !more[which] })}>{more[which] ? "Show less" : `${all.length - limit} more`}</Button>}
      </section>
    );
  };

  return (
    <section className={cx("ds-dial", className)} aria-labelledby={`${uid}-t`} data-level={level}>
      <Style name="autonomy-dial">{css}</Style>
      <header>
        <h3 id={`${uid}-t`}>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
      </header>
      {loading ? (
        <Loading className="ds-dial__loading" label="Loading what the agent can do">
          <Skeleton height={28} radius={7} />
          <div><Skeleton line={20} width="94%" /><Skeleton line={20} width="38%" /></div>
          <div>{[62, 48, 70, 54].map((w) => <Skeleton key={w} line={36} width={`${w}%`} />)}</div>
        </Loading>
      ) : !actions.length ? (
        <p className="ds-dial__empty">No actions yet. They show up here as soon as the agent has a tool it can use.</p>
      ) : (
        <>
          <div className="ds-dial__level">
            <SegmentedControl aria-label="How much it may do alone" variant="tray" fullWidth value={level} onChange={setLevel} options={LEVELS} />
            <p>{levelSentence(level, alone)}</p>
            {error && <p className="ds-dial__error" role="alert">{error}</p>}
          </div>
          <div className="ds-dial__groups" ref={groups}>
            {list("alone", "Runs on its own", "Nothing. It waits for you every time.", 0)}
            {list("asks", "Asks you first", "Nothing. It never stops to ask.", cut.alone.length)}
          </div>
        </>
      )}
      <Announce>{`${LEVELS.find((l) => l.value === level)!.label}: ${alone.length} ${alone.length === 1 ? "runs on its" : "run on their"} own, ${plural(asks.length, "asks", "ask")} first.${level === "never" ? ` ${levelSentence(level, alone)}` : ""}`}</Announce>
    </section>
  );
}

const css = `
.ds-dial {
  font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); outline: 1px solid transparent;
  border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); container-type: inline-size;
}
.ds-dial > header { padding: 12px 16px; }
.ds-dial h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; }
.ds-dial p { margin: 0; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-dial__level { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 0 16px 12px; border-bottom: 0.5px solid var(--ds-border); }
/* Room for two lines at every level, so the lists stay where they are when the sentence gets longer */
.ds-dial__level > p:only-of-type { min-height: 40px; }
.ds-dial[data-level="never"] .ds-dial__level > p:not(.ds-dial__error) { color: var(--ds-ink); }
.ds-dial .ds-dial__error { padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-dial__groups { position: relative; padding: 4px 4px 8px; }
.ds-dial h4 { margin: 0; padding: 8px 12px 2px; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--ds-muted); }
.ds-dial section + section h4 { padding-top: 12px; }
.ds-dial ul { list-style: none; margin: 0; padding: 0; }
.ds-dial li { display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 36px; padding: 6px 8px 6px 12px; border-radius: var(--ds-radius); }
.ds-dial li:hover { background: var(--ds-subtle); }
.ds-dial__label { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-dial__quiet { color: var(--ds-muted); }
.ds-dial .ds-dial__none { padding: 8px 12px; }
.ds-dial__groups section > button { margin-inline-start: 4px; }
.ds-dial__loading { display: grid; gap: 12px; padding: 0 16px 12px; }
.ds-dial .ds-dial__empty { padding: 20px 24px 32px; text-align: center; }
`;
