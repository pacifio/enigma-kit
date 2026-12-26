"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Announce, Chevron, cx, Fold, formatCost, formatCount, formatDuration, Hidden, keepColors, plural, STATUS, StatusGlyph, Style, toggled, useControllable, useNow, useRoving, type RunStatus } from "@/kernel";
import { Avatar, AvatarGroup } from "./avatar-clean";
import { Badge } from "./badge-clean";
import { Card } from "./card-clean";
import { ThinkingLoader } from "./thinking-loader-clean";
import type { ThinkingSource } from "./thinking-state";

/*
 * Reasoning Summary – how one answer came about: the time per kind of work, the models, the sources.
 * Built for this kit from specs/components/reasoning-summary.md.
 *
 * Folded it is the same line as thinking-state, because both stand in the same thread. The time in that line is the
 * sum of the segments, not a clock of its own, so the bar, the kinds and the headline can't disagree. It says what
 * was done and never shows the reasoning itself.
 */

export type ReasonStep = {
  id: string;
  /** search, read, analyze, code, test, write – or one of your own, see `kinds` */
  kind: string;
  /** What it did: "Compared the limits of three plans" */
  title: string;
  /** The same while it happens */
  doing?: string;
  /** How long it took. Leave it out while it runs and pass startedAt */
  ms?: number;
  /** Epoch ms, for the running step */
  startedAt?: number;
  /** Left out: done. `queued` and `skipped` are not shown, they didn't happen */
  status?: RunStatus;
  /** Id of the model that did it */
  model?: string;
};
export type ReasonModel = {
  id: string;
  name: string;
  /** What it was there for: "Researching" */
  role?: string;
  effort?: "low" | "medium" | "high" | "max";
  tokensIn?: number;
  tokensOut?: number;
  /** US dollars */
  cost?: number;
  /** Why it was picked */
  note?: string;
  /** Url of its picture. Without one its initials show */
  logo?: string;
};
export type ReasonSource = ThinkingSource & { logo?: string };
export type ReasonKind = { label: string; color?: string };

export type ReasoningSummaryProps = {
  /** In order */
  steps: ReasonStep[];
  status?: Extract<RunStatus, "running" | "done" | "failed" | "stopped">;
  models?: ReasonModel[];
  sources?: ReasonSource[];
  /** When there were more than you pass */
  sourceCount?: number;
  /** Ms it will likely take in all. The bar keeps that room while it runs */
  estimate?: number;
  /** Names and colors for kinds of your own */
  kinds?: Record<string, ReasonKind>;
  /** Epoch ms. Without it a running step counts by itself */
  now?: number;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Why it failed */
  error?: string;
  className?: string;
};

const KINDS: Record<string, Required<ReasonKind>> = {
  search: { label: "Searching", color: "var(--ds-blue)" },
  read: { label: "Reading", color: "var(--ds-teal)" },
  analyze: { label: "Analyzing", color: "var(--ds-purple)" },
  code: { label: "Coding", color: "var(--ds-cyan)" },
  test: { label: "Testing", color: "var(--ds-amber)" },
  write: { label: "Writing", color: "var(--ds-pink)" },
};
const OVER = { done: "Worked for", failed: "Failed after", stopped: "Stopped after" };
const BARE = { done: "Finished thinking", failed: "Thinking failed", stopped: "Stopped thinking" };
const FEW = 8;
const web = (href: string | undefined) => (href && /^https?:\/\//i.test(href) ? href : undefined);

type Timed = ReasonStep & { status: RunStatus; took: number };
export type Segment = { id: string; ids: string[]; kind: string; ms: number };

/** The steps that happened with their time, and the sum of them: the only total there is */
export function timeSteps(steps: ReasonStep[], now: number, over = false): { steps: Timed[]; total: number; kinds: { id: string; ms: number }[] } {
  const timed = steps
    .filter((s) => s.status !== "queued" && s.status !== "skipped")
    .map((s): Timed => {
      const raw = s.ms ?? (s.startedAt !== undefined && s.status === "running" && !over ? now - s.startedAt : 0);
      return { ...s, status: s.status === "running" && over ? "stopped" : (s.status ?? "done"), took: Number.isFinite(raw) ? Math.max(0, raw) : 0 };
    });
  const kinds = new Map<string, number>();
  for (const s of timed) kinds.set(s.kind, (kinds.get(s.kind) ?? 0) + s.took);
  return { steps: timed, total: timed.reduce((t, s) => t + s.took, 0), kinds: [...kinds].map(([id, ms]) => ({ id, ms })) };
}

/** One segment per step. Neighbors too thin to see share one, in the color of the longest, and no time gets lost */
// kernel? – slices() in context-compaction does the same with tokens
export function segments(steps: { id: string; kind: string; took: number }[], whole: number, thinnest = 0.012): Segment[] {
  const out: (Segment & { top: number })[] = [];
  for (const s of steps) {
    if (!s.took) continue;
    const last = out[out.length - 1];
    if (last && s.took / whole < thinnest && last.ms / whole < thinnest) {
      last.ids.push(s.id);
      last.ms += s.took;
      if (s.took > last.top) Object.assign(last, { top: s.took, kind: s.kind });
    } else out.push({ id: s.id, ids: [s.id], kind: s.kind, ms: s.took, top: s.took });
  }
  return out.map(({ top: _, ...s }) => s);
}

export function ReasoningSummary({ steps: all, status = "running", models = [], sources = [], sourceCount, estimate, kinds: own, now: nowProp, open: openProp, defaultOpen = false, onOpenChange, error, className }: ReasoningSummaryProps) {
  const uid = useId();
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  // What stands out: everything of a kind, everything one model did, or a single step
  const [at, setAt] = useState<{ by: "kind" | "model" | "id"; id: string } | null>(null);
  const [unfolded, setUnfolded] = useState<string[]>([]);
  const [whole, setWhole] = useState(false);
  const working = status === "running";
  const now = useNow(working && all.some((s) => s.status === "running" && s.ms === undefined), 1000, nowProp);
  const { steps, total, kinds } = timeSteps(all, now, !working);

  // Kinds nobody has named keep the color they got first
  const colors = useRef(new Map(Object.entries(KINDS).map(([id, k]) => [id, k.color])));
  keepColors(colors.current, kinds.map((k) => k.id));
  const look = (id: string) => ({ label: own?.[id]?.label ?? KINDS[id]?.label ?? id, color: own?.[id]?.color ?? colors.current.get(id) });

  const kindKeys = useRoving(kinds.length, { columns: 2 });
  const modelKeys = useRoving(models.length);

  const current = steps.findLast((s) => s.status === "running");
  // Only what still grows is shown without tenths. Cutting them everywhere would lose a second or two against the sum
  const time = (ms: number, by: "kind" | "model", id: string) => formatDuration(ms, current?.[by] === id);
  const doing = open || !current ? "Thinking" : (current.doing ?? current.title);
  const result = working ? "" : total ? `${OVER[status]} ${formatDuration(total)}` : BARE[status];
  // Under a second there is nothing to break down
  const opens = steps.length > 0 && (working || total >= 1000);
  const shown = open;

  // While it runs, the rest of the estimate stays free. Past the estimate, or without one, a little room is left anyway
  const room = working ? Math.max((estimate ?? 0) - total, (total || 1000) * 0.08) : 0;
  const bar = segments(steps, total + room);
  const byId = new Map(steps.map((s) => [s.id, s]));
  const isLit = (s: Timed) => at !== null && (at.by === "id" ? s.id : s[at.by]) === at.id;
  const point = (by: "kind" | "model" | "id", id: string) => ({ onPointerEnter: () => setAt({ by, id }), onPointerLeave: () => setAt(null) });
  const folds = (id: string) => ({ open: unfolded.includes(id), onToggle: () => setUnfolded(toggled(unfolded, id)) });

  const count = Math.max(sourceCount ?? 0, sources.length);
  const list = whole || steps.length <= FEW + 1 ? steps : steps.slice(0, FEW);
  const head = working ? (
    <>
      <span className="ds-reason__label"><ThinkingLoader variant="plain" phases={[doing]} phase={0} /></span>
      {total >= 1000 && <span className="ds-reason__clock">{formatDuration(total, true)}</span>}
    </>
  ) : (
    <><StatusGlyph status={status} /><span className="ds-reason__over">{result}</span></>
  );

  return (
    <section className={cx("ds-reason", className)} aria-label="How this answer came about">
      <Style name="reasoning-summary">{css}</Style>
      {opens ? (
        <button type="button" className="ds-reason__head" aria-expanded={shown} aria-controls={`${uid}-body`} onClick={() => setOpen(!open)}>{head}<Chevron open={shown} /></button>
      ) : (
        <div className="ds-reason__head">{head}</div>
      )}
      {error && status === "failed" && <p className="ds-reason__error">{error}</p>}
      {opens && <Fold open={shown} id={`${uid}-body`}>
        <Card className="ds-reason__card">
          <div className="ds-reason__bar" role="img" aria-label={kinds.map((k) => `${look(k.id).label} ${time(k.ms, "kind", k.id)}`).join(", ")}>
            {bar.map((s) => (
              <i key={s.id} data-dim={(at !== null && !s.ids.some((id) => isLit(byId.get(id)!))) || undefined} style={{ flexGrow: s.ms, background: look(s.kind).color }} {...point("id", s.ids[0])} />
            ))}
            {room > 0 && <i className="ds-reason__room" style={{ flexGrow: room }} />}
          </div>
          <ul className="ds-reason__kinds" aria-label="Time per kind of work">
            {kinds.map((k, i) => {
              const { ref, onFocus, ...rove } = kindKeys.item(i);
              const { label, color } = look(k.id);
              return (
                <li key={k.id}>
                  <div role="group" ref={ref} {...rove} className="ds-reason__kind" aria-label={`${label}, ${time(k.ms, "kind", k.id)}`} data-at={(at?.by === "kind" && at.id === k.id) || undefined} onFocus={() => { onFocus(); setAt({ by: "kind", id: k.id }); }} onBlur={() => setAt(null)} {...point("kind", k.id)}>
                    <i style={{ background: color }} /><span className="ds-reason__name" title={label}>{label}</span><span className="ds-reason__time">{time(k.ms, "kind", k.id)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          {models.length > 0 && (
            <ul className="ds-reason__part" aria-label="Models">
              {models.map((m, i) => {
                const { ref, onFocus, onKeyDown, ...rove } = modelKeys.item(i);
                const ms = steps.reduce((t, s) => t + (s.model === m.id ? s.took : 0), 0);
                const facts = [m.effort && `${m.effort[0].toUpperCase()}${m.effort.slice(1)} effort`, m.tokensIn !== undefined && `${formatCount(m.tokensIn)} tokens read`, m.tokensOut !== undefined && `${formatCount(m.tokensOut)} written`, m.cost !== undefined && formatCost(m.cost)].filter(Boolean).join(" · ");
                return (
                  <li key={m.id} {...point("model", m.id)}>
                    <Part
                      {...folds(m.id)} hit={{ ...rove, ref, onKeyDown, onFocus: () => { onFocus(); setAt({ by: "model", id: m.id }); }, onBlur: () => setAt(null) }}
                      line={<><Avatar name={m.name} src={m.logo} shape="square" size={20} aria-label="" aria-hidden /><span className="ds-reason__name" title={m.name}>{m.name}</span>{m.role && <span className="ds-reason__role" title={m.role}>{m.role}</span>}</>}
                      end={ms > 0 ? time(ms, "model", m.id) : undefined}
                    >
                      {(facts || m.note) && <div className="ds-reason__facts">{facts && <p>{facts}</p>}{m.note && <p>{m.note}</p>}</div>}
                    </Part>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="ds-reason__part">
            {count > 0 && (
              <Part {...folds("sources")} line={<><AvatarGroup size={20} max={3} aria-hidden>{sources.slice(0, 3).map((s) => <Avatar key={s.id} name={s.label} src={s.logo} shape="square" />)}</AvatarGroup><span className="ds-reason__name">{plural(count, "source")}</span></>}>
                {sources.length > 0 && (
                  <ul className="ds-reason__list" tabIndex={sources.length > FEW ? 0 : undefined} aria-label="Sources">
                    {sources.map((s) => {
                      const href = web(s.href);
                      const text = <><span className="ds-reason__name">{s.label}</span>{s.title && <span className="ds-reason__role" title={s.title}>{s.title}</span>}</>;
                      return <li key={s.id}>{href ? <a href={href} target="_blank" rel="noreferrer">{text}<Hidden> (opens in a new tab)</Hidden></a> : text}</li>;
                    })}
                    {count > sources.length && <li className="ds-reason__rest">{count - sources.length} more that aren't listed here</li>}
                  </ul>
                )}
              </Part>
            )}
            <Part {...folds("steps")} line={<span className="ds-reason__name">{plural(steps.length, "step")}</span>}>
              <ol className="ds-reason__list ds-reason__steps">
                {list.map((s) => (
                  <li key={s.id} data-at={isLit(s) || undefined} {...point("id", s.id)}>
                    <i style={{ background: look(s.kind).color }} /><Hidden>{look(s.kind).label}: </Hidden>
                    <span className="ds-reason__name" title={s.title}>{s.status === "running" ? (s.doing ?? s.title) : s.title}</span>
                    {s.status !== "done" && s.status !== "running" && <Badge tone={STATUS[s.status].tone}>{STATUS[s.status].label}</Badge>}
                    <span className="ds-reason__time">{formatDuration(s.took, s.status === "running")}</span>
                  </li>
                ))}
              </ol>
              {steps.length > FEW + 1 && <button type="button" className="ds-reason__more" aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? "Show fewer" : `${steps.length - list.length} more`}</button>}
            </Part>
          </div>
        </Card>
      </Fold>}
      <Announce>{working ? (current ? (current.doing ?? current.title) : "Thinking") : result}</Announce>
    </section>
  );
}

/** A line that opens what is below it. Escape closes it again, from anywhere inside. With nothing inside it is only a line */
function Part({ open, onToggle, line, end, hit, children }: { open: boolean; onToggle: () => void; line: ReactNode; end?: ReactNode; hit?: { tabIndex: number; ref: (el: HTMLElement | null) => void; onKeyDown: (e: KeyboardEvent) => void; onFocus: () => void; onBlur: () => void }; children?: ReactNode }) {
  const button = useRef<HTMLButtonElement>(null);
  const { ref, onKeyDown, ...rest } = hit ?? {};
  if (!children) return <div role="group" className="ds-reason__line" ref={ref} onKeyDown={onKeyDown} {...rest}>{line}<span className="ds-reason__time">{end}</span></div>;
  const escape = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !open) return;
    e.stopPropagation();
    onToggle();
    button.current?.focus();
  };
  return (
    // check-ok: keyboard – this only hears Escape from the controls inside
    <div onKeyDown={escape}>
      <button type="button" className="ds-reason__line" aria-expanded={open} onClick={onToggle} ref={(el) => { button.current = el; ref?.(el); }} onKeyDown={onKeyDown} {...rest}>
        {line}<Chevron open={open} /><span className="ds-reason__time">{end}</span>
      </button>
      <Fold open={open}>{children}</Fold>
    </div>
  );
}

const css = `
.ds-reason { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
/* The head of thinking-state, to the pixel: both stand in the same thread */
.ds-reason__head { appearance: none; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: fit-content; max-width: 100%; min-height: 28px; margin: 0; padding: 4px 8px 4px 12px; border: 0; border-radius: var(--ds-radius); background: none; font: inherit; color: var(--ds-muted); text-align: start; }
button.ds-reason__head { cursor: pointer; }
button.ds-reason__head:hover { color: var(--ds-ink); background: var(--ds-subtle); }
button.ds-reason__head:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-reason__label { flex: 0 1 auto; min-width: 0; display: flex; }
.ds-reason__label > span { gap: 8px; }
.ds-reason__clock { flex: none; font-variant-numeric: tabular-nums; }
.ds-reason__over { min-width: 0; font-weight: 500; font-variant-numeric: tabular-nums; }
.ds-reason__error { margin: 0 0 4px; padding-inline: 36px 8px; color: var(--ds-danger); overflow-wrap: anywhere; }
/* 2px around it, so the fold doesn't cut the shadow */
.ds-reason .ds-reason__card { gap: 0; margin: 4px 2px 3px; padding: 14px 16px 8px; font: inherit; }
.ds-reason__bar { display: flex; gap: 2px; height: 16px; }
.ds-reason__bar i { flex: 1 1 0; min-width: 2px; border-radius: 2px; transition: opacity var(--ds-dur-2) ease; }
.ds-reason__bar i[data-dim] { opacity: 0.25; }
.ds-reason__bar .ds-reason__room { background: var(--ds-subtle-strong); }
.ds-reason ul, .ds-reason ol { list-style: none; margin: 0; padding: 0; }
.ds-reason .ds-reason__kinds { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 16px; margin: 8px -8px; }
.ds-reason__kind { display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); }
.ds-reason__kind[data-at], .ds-reason__steps li[data-at] { background: var(--ds-subtle); }
.ds-reason__kind:focus-visible, .ds-reason__line:focus-visible, .ds-reason__list a:focus-visible, .ds-reason__list:focus-visible, .ds-reason__more:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-reason__kind > i, .ds-reason__steps i { flex: none; width: 8px; height: 8px; border-radius: 2px; }
.ds-reason__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-reason__time { flex: none; margin-inline-start: auto; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-reason .ds-reason__part { margin: 0 -8px; padding-block: 6px; border-top: 0.5px solid var(--ds-border); }
.ds-reason__part:last-child { padding-bottom: 0; }
.ds-reason__line { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 32px; padding: 0 8px; border-radius: var(--ds-radius); }
button.ds-reason__line { cursor: pointer; }
.ds-reason__line:hover { background: var(--ds-subtle); }
.ds-reason__line > svg { color: var(--ds-muted); }
/* The role gives way to the name, and nothing to the time */
.ds-reason__name:has(+ .ds-reason__role) { flex: none; max-width: 60%; }
.ds-reason__role { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); }
.ds-reason__facts { padding: 2px 8px 8px 36px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-reason__facts p { margin: 0; }
.ds-reason .ds-reason__list { max-height: 252px; padding: 2px 0 6px; overflow-y: auto; border-radius: var(--ds-radius); }
.ds-reason .ds-reason__steps { max-height: none; }
.ds-reason__list li, .ds-reason__list a { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ds-reason__list li { min-height: 28px; padding-inline: 8px; border-radius: var(--ds-radius); }
.ds-reason__list a { flex: 1; min-height: 28px; margin-inline: -8px; padding-inline: 8px; border-radius: var(--ds-radius); color: inherit; text-decoration: none; }
.ds-reason__list a:hover { background: var(--ds-subtle); }
.ds-reason__list a .ds-reason__name { text-decoration: underline var(--ds-border-strong); text-underline-offset: 3px; }
.ds-reason__list a:hover .ds-reason__name { text-decoration-color: currentColor; }
.ds-reason__rest { color: var(--ds-muted); }
.ds-reason__more { all: unset; margin-block-end: 6px; margin-inline-start: 20px; padding: 2px 4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-reason__more:hover { background: var(--ds-subtle); color: var(--ds-ink); }
@container (max-width: 260px) { .ds-reason .ds-reason__kinds { column-gap: 0; } .ds-reason__line .ds-reason__role { display: none; } }
@media (pointer: coarse) { .ds-reason__line, .ds-reason__kind { height: 36px; } }
@media (prefers-reduced-motion: reduce) { .ds-reason__bar i { transition: none; } }
`;
