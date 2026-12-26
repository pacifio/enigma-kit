"use client";

import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { useMemo, useRef, useState } from "react";
import { allot, Announce, Chevron, cx, Fold, formatCount, formatPercent, Style, toggled, useControllable, type ContextPart, type Run } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";

/*
 * Context Window – what fills the model's memory right now, and what could go.
 * Built for this kit from specs/components/context-window.md; the worked example for the "Cell fields" family.
 *
 * The number is the message, the field is its picture and the list is its content. Every cell stands for the same
 * number of tokens. allot() hands them out, so the field always adds up and even a tiny part can be seen.
 */

export type ContextWindowProps = {
  /** `limit` in tokens and the parts that fill it. Parts of one kind become one row that opens */
  context: NonNullable<Run["context"]>;
  /** The model whose window this is */
  model?: string;
  /** Offers to take out single files, memories and results. A promise keeps the row busy; a rejection shows its reason */
  onRemove?: (part: ContextPart) => void | Promise<unknown>;
  /** Offers to summarize the chat. Its cells shimmer until the promise settles */
  onCompact?: () => void | Promise<unknown>;
  open?: string[];
  defaultOpen?: string[];
  onOpenChange?: (kinds: string[]) => void;
  cells?: number;
  title?: string;
  className?: string;
};

type Kind = ContextPart["kind"];
const KINDS: Record<Kind, { label: string; color: string; canRemove?: boolean }> = {
  system: { label: "System prompt", color: "var(--ds-slate)" },
  tools: { label: "Tools", color: "var(--ds-teal)" },
  memory: { label: "Memory", color: "var(--ds-purple)", canRemove: true },
  files: { label: "Files", color: "var(--ds-blue)", canRemove: true },
  results: { label: "Tool results", color: "var(--ds-cyan)", canRemove: true },
  chat: { label: "Conversation", color: "var(--ds-pink)" },
};
const ORDER = Object.keys(KINDS) as Kind[];

/** One group per kind in a fixed order, so the field keeps its picture while parts come and go */
export function groupContext(parts: ContextPart[]) {
  return ORDER.map((kind) => {
    const mine = parts.filter((p) => p.kind === kind);
    return { kind, parts: [...mine].sort((a, b) => b.tokens - a.tokens), tokens: mine.reduce((s, p) => s + Math.max(0, p.tokens || 0), 0) };
  }).filter((g) => g.parts.length);
}

export function ContextWindow({ context, model, onRemove, onCompact, open: openProp, defaultOpen = [], onOpenChange, cells = 200, title = "Context", className }: ContextWindowProps) {
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [at, setAt] = useState<Kind | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);

  const { limit } = context;
  const groups = useMemo(() => groupContext(context.parts), [context.parts]);
  const used = groups.reduce((s, g) => s + g.tokens, 0);
  const share = limit > 0 ? used / limit : 0;
  const left = limit - used;
  const owners = useMemo(() => {
    const counts = allot([...groups.map((g) => g.tokens), Math.max(0, left)], cells);
    return [...groups.map((g) => g.kind), null].flatMap((k, i) => Array.from({ length: counts[i] }, () => k));
  }, [groups, left, cells]);

  async function run(id: string, action: (() => void | Promise<unknown>) | undefined) {
    if (locked.current || !action) return;
    locked.current = true;
    setError(null);
    try {
      const result = action();
      if (result instanceof Promise) {
        setBusy(id);
        await result;
      }
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "That didn't work. Nothing was changed.");
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }

  const room = left < 0 ? `${formatCount(-left)} over` : `${formatCount(left)} left`;
  return (
    <section className={cx("ds-ctx", className)} aria-label={title} onPointerLeave={() => setAt(null)}>
      <Style name="context-window">{css}</Style>
      <header>
        <h3>{title}</h3>
        {model && <span className="ds-ctx__model">{model}</span>}
      </header>
      <p className="ds-ctx__sum">
        <strong>{formatCount(used)}</strong> of {formatCount(limit)} tokens
        {/* From 95% the percentage no longer helps, the room that is left does */}
        <Badge tone={share >= 0.95 ? "danger" : share >= 0.8 ? "warning" : "neutral"}>{share >= 0.95 ? room : `${formatPercent(share)} full`}</Badge>
      </p>
      <div className="ds-ctx__field" role="img" aria-label={`${formatPercent(share)} of the window is used`}>
        {owners.map((k, i) => <i key={i} data-dim={(at !== null && k !== at) || undefined} data-busy={(busy === "compact" && k === "chat") || undefined} style={k ? { background: KINDS[k].color } : undefined} onPointerEnter={() => setAt(k)} />)}
      </div>
      {groups.length ? (
        <ul>
          {groups.map((g) => {
            const { label, color, canRemove } = KINDS[g.kind];
            const opens = g.parts.length > 1 || (canRemove && !!onRemove);
            const shown = open.includes(g.kind);
            const body = (
              <>
                <i style={{ background: color }} />
                <span className="ds-ctx__name">{label}</span>
                {opens && <Chevron open={shown} />}
                <span className="ds-ctx__count">{formatCount(g.tokens)}</span>
                <span className="ds-ctx__share">{formatPercent(limit > 0 ? g.tokens / limit : 0)}</span>
              </>
            );
            return (
              <li key={g.kind} data-at={at === g.kind || undefined} onPointerEnter={() => setAt(g.kind)}>
                {opens ? (
                  <button type="button" className="ds-ctx__row" aria-expanded={shown} onClick={() => setOpen(toggled(open, g.kind))} onFocus={() => setAt(g.kind)} onBlur={() => setAt(null)}>{body}</button>
                ) : <div className="ds-ctx__row">{body}</div>}
                {opens && (
                  <Fold open={shown}>
                    <ul>
                      {g.parts.map((p) => (
                        <li key={p.id} className="ds-ctx__part">
                          <span title={p.label}>{p.label}</span>
                          <span className="ds-ctx__count">{formatCount(p.tokens)}</span>
                          {canRemove && onRemove && <IconButton size="sm" icon={Cancel01Icon} label={`Take ${p.label} out`} disabled={busy !== null} onClick={() => run(p.id, () => onRemove(p))} />}
                        </li>
                      ))}
                    </ul>
                  </Fold>
                )}
              </li>
            );
          })}
        </ul>
      ) : <p className="ds-ctx__empty">Nothing in here yet. The window fills as you add files and talk.</p>}
      {error && <p className="ds-ctx__error" role="alert">{error}</p>}
      {onCompact && groups.some((g) => g.kind === "chat") && (
        <footer>
          {share >= 0.8 && <span>Older messages can become a short summary.</span>}
          <Button size="sm" variant="secondary" loading={busy === "compact"} disabled={busy !== null && busy !== "compact"} onClick={() => run("compact", onCompact)}>Summarize the conversation</Button>
        </footer>
      )}
      <Announce>{share >= 0.95 ? `Context is almost full, ${room}` : share >= 0.8 ? "Context is over 80% full" : ""}</Announce>
    </section>
  );
}

const css = `
.ds-ctx { container-type: inline-size; padding: 12px 16px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-ctx header { display: flex; align-items: baseline; gap: 8px; }
.ds-ctx h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-ctx__model { margin-inline-start: auto; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-ctx p { margin: 0; }
.ds-ctx__sum { display: flex; align-items: baseline; gap: 6px; margin-block: 4px 12px !important; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-ctx__sum strong { font-size: 20px; line-height: 24px; font-weight: 500; color: var(--ds-ink); }
.ds-ctx__sum > :last-child { margin-inline-start: auto; align-self: center; }
.ds-ctx__field { display: grid; grid-template-columns: repeat(40, minmax(0, 1fr)); gap: 2px; }
.ds-ctx__field i { aspect-ratio: 1; border-radius: 2px; background: var(--ds-subtle-strong); transition: opacity var(--ds-dur-2) ease, background-color var(--ds-dur-4) ease; }
.ds-ctx__field i[data-dim] { opacity: 0.25; }
.ds-ctx__field i[data-busy] { animation: ds-ctx-busy 1.2s ease-in-out infinite; }
@keyframes ds-ctx-busy { 50% { opacity: 0.35; } }
.ds-ctx ul { list-style: none; margin: 0; padding: 0; }
.ds-ctx > ul { margin: 10px -8px 0; }
.ds-ctx__row { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); }
button.ds-ctx__row { cursor: pointer; }
.ds-ctx__row > i { flex: none; width: 8px; height: 8px; border-radius: 2px; }
.ds-ctx__row > svg { color: var(--ds-muted); }
.ds-ctx li[data-at] > .ds-ctx__row { background: var(--ds-subtle); }
.ds-ctx__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-ctx__count { margin-inline-start: auto; font-variant-numeric: tabular-nums; }
.ds-ctx__share { width: 36px; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-ctx__part { display: flex; align-items: center; gap: 8px; min-height: 28px; padding: 0 8px 0 24px; color: var(--ds-muted); }
.ds-ctx__part > span:first-child { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-ctx__empty { padding: 16px 0; text-align: center; color: var(--ds-muted); }
.ds-ctx__error { margin-top: 8px !important; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-ctx footer { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; padding-top: 10px; border-top: 0.5px solid var(--ds-border); color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-ctx footer button { margin-inline-start: auto; }
@container (max-width: 280px) { .ds-ctx__field { grid-template-columns: repeat(25, minmax(0, 1fr)); } .ds-ctx footer button { width: 100%; } }
@media (prefers-reduced-motion: reduce) { .ds-ctx__field i { transition: none; } .ds-ctx__field i[data-busy] { animation: none; opacity: 0.5; } }
`;
