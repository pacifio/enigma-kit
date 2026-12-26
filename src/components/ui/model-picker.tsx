"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, Idea01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Announce, cx, Fold, formatCost, formatDuration, Hidden, Style, useControllable, useGlide, useRoving, formatDay } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Popover } from "./popover-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";
import { Switch } from "./switch-clean";

/*
 * Model Picker – which model answers, and what that choice costs in time and money.
 * Built for this kit from specs/components/model-picker.md.
 *
 * The three meters stand in one place and belong to the model someone points at, so comparing is moving up and down.
 * A blue notch stays where the chosen model is. What was hard is honesty: every meter says its number or a word, a
 * number nobody measured isn't made up, and the date of the facts is printed.
 */

export type Effort = "low" | "medium" | "high";
/** What rides along with the model. Leave webSearch out and it isn't offered */
export type ModelSettings = { thinking?: boolean; effort?: Effort; webSearch?: boolean };

export type ModelOption = {
  id: string;
  name: string;
  /** Two or three words: "Everyday work" */
  description?: string;
  /** Who makes it. Models with the same group are listed under it */
  group?: string;
  /** 1 to 5, more is more: 5 is the fastest, the best, the most expensive */
  speed: number;
  quality: number;
  cost: number;
  /** Time until the first word, measured, in ms */
  firstWordMs?: number;
  /** The same with thinking on, per effort */
  thinkingMs?: Partial<Record<Effort, number>>;
  /** USD per million tokens it writes */
  pricePerM?: number;
  /** It can think longer before it answers */
  thinking?: boolean;
  /** One word next to the name, such as "New" */
  badge?: string;
  /** Why it can't be picked, and what to do: "Not in your plan. Ask an admin" */
  unavailable?: string;
};

export type ModelPickerProps = {
  models: ModelOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  settings?: ModelSettings;
  defaultSettings?: ModelSettings;
  onSettingsChange?: (settings: ModelSettings) => void;
  /** The day someone last checked these facts, as "2026-12-01" */
  checkedOn?: string;
  loading?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Turns around by itself where there is no room */
  side?: "top" | "bottom";
  align?: "start" | "end";
  disabled?: boolean;
  className?: string;
};

const EFFORTS: { value: Effort; label: string }[] = [{ value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }];
const WORDS = {
  speed: ["Slowest", "Slow", "Average", "Fast", "Fastest"],
  quality: ["Simple", "Fair", "Good", "Strong", "Strongest"],
  cost: ["Lowest", "Low", "Average", "High", "Highest"],
};
const word = (scale: string[], v: number) => scale[Math.min(5, Math.max(1, Math.round(v))) - 1];

/** The three facts as a share of the bar and in words. A number that isn't known becomes a word, never a guess */
export function facts(m: ModelOption, { thinking, effort = "medium" }: ModelSettings = {}) {
  const thinks = !!thinking && !!m.thinking;
  const ms = thinks ? m.thinkingMs?.[effort] : m.firstWordMs;
  const share = (v: number) => Math.min(1, Math.max(0, v / 5));
  return [
    { label: "Speed", share: share(m.speed), text: ms !== undefined ? `${formatDuration(ms)} to start` : thinks ? "Slower while thinking" : word(WORDS.speed, m.speed) },
    { label: "Quality", share: share(m.quality), text: word(WORDS.quality, m.quality) },
    { label: "Cost", share: share(m.cost), text: m.pricePerM !== undefined ? `${formatCost(m.pricePerM)} per 1M tokens` : word(WORDS.cost, m.cost) },
  ];
}

export function ModelPicker({
  models, value: valueProp, defaultValue = "", onChange, settings: settingsProp, defaultSettings = {}, onSettingsChange, checkedOn, loading = false,
  open: openProp, defaultOpen = false, onOpenChange, side = "bottom", align = "start", disabled, className,
}: ModelPickerProps) {
  const uid = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useControllable(valueProp, defaultValue, onChange);
  const [settings, setSettings] = useControllable(settingsProp, defaultSettings, onSettingsChange);
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  // Open from the start (a picture, a restored view) leaves the focus where it is
  const opened = useRef(!open);
  if (!open) opened.current = true;
  const chosen = models.find((m) => m.id === value);
  const thinks = !!settings.thinking && !!chosen?.thinking;
  const name = chosen?.name ?? (value || (loading ? "Loading models" : "Choose a model"));
  const effort = settings.effort ?? "medium";
  return (
    <span ref={anchor} className={cx("ds-model", className)}>
      <Style name="model-picker">{css}</Style>
      <Button
        variant="ghost" disabled={disabled} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${uid}-menu` : undefined}
        aria-label={`Model: ${name}${thinks ? `, thinking, ${effort} effort` : ""}`} onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          setOpen(true);
        }}
        iconRight={<HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={1.8} />}
      >
        <span className="ds-model__now">
          <span>{name}</span>
          {thinks && <HugeiconsIcon icon={Idea01Icon} size={14} strokeWidth={1.8} />}
        </span>
      </Button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} side={side} align={align} unstyled id={`${uid}-menu`} aria-label="Model" className="ds-model__menu">
        <Menu
          models={models} value={value} settings={settings} loading={loading} checkedOn={checkedOn} focus={opened.current}
          onPick={(id) => {
            setValue(id);
            setOpen(false);
          }}
          onSettings={(next) => setSettings({ ...settings, ...next })}
        />
      </Popover>
      <Announce>{chosen ? `${name} answers${thinks ? `, thinking with ${effort} effort` : ""}` : ""}</Announce>
    </span>
  );
}

function Menu({ models, value, settings, loading, checkedOn, focus, onPick, onSettings }: {
  models: ModelOption[]; value: string; settings: ModelSettings; loading: boolean; checkedOn?: string; focus: boolean;
  onPick: (id: string) => void; onSettings: (next: ModelSettings) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  // Sorted into groups first, so the arrow keys and the eye go the same way
  const names = [...new Set(models.map((m) => m.group ?? ""))];
  const rows = names.flatMap((g) => models.filter((m) => (m.group ?? "") === g));
  const chosen = rows.findIndex((m) => m.id === value);
  const [pointed, setPointed] = useState(value);
  const at = Math.max(0, rows.findIndex((m) => m.id === pointed));
  const shown = rows[at] as ModelOption | undefined;
  const pick = (i: number) => !rows[i].unavailable && onPick(rows[i].id);
  const roving = useRoving(rows.length, { onActivate: pick });
  useGlide(list, { duration: 160 });
  useEffect(() => {
    if (focus && rows.length) roving.focus(Math.max(0, chosen));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const canThink = models.some((m) => m.thinking);
  const current = rows[chosen] as ModelOption | undefined;
  const now = current ? facts(current, settings) : null;
  const row = (m: ModelOption, i: number): ReactNode => (
    <div
      key={m.id} role="option" className="ds-model__row" {...roving.item(i)} tabIndex={i === at ? 0 : -1} aria-selected={m.id === value} aria-disabled={!!m.unavailable || undefined}
      onFocus={() => setPointed(m.id)} onPointerMove={() => i !== at && setPointed(m.id)} onClick={() => pick(i)}
    >
      {i === at && <span className="ds-model__light" data-glide="light" />}
      <span className="ds-model__text" title={m.description ? `${m.name}, ${m.description}` : m.name}>
        <span>{m.name}</span>
        {m.description && <span className="ds-model__sub">{m.description}</span>}
      </span>
      {m.badge && <Badge>{m.badge}</Badge>}
      {m.id === value && <HugeiconsIcon className="ds-model__check" icon={Tick02Icon} size={14} strokeWidth={2} aria-hidden="true" />}
      {/* What the meters show to the eye */}
      <Hidden>{m.unavailable ?? facts(m, settings).map((f) => `${f.label}: ${f.text}`).join(", ")}</Hidden>
    </div>
  );
  return (
    <>
      <div ref={list} role="listbox" aria-label="Models" aria-busy={loading || undefined} className="ds-model__list" onPointerLeave={() => setPointed(list.current?.contains(document.activeElement) ? pointed : value)}>
        {names.map((g) => (
          <div key={g || "–"} role="group" aria-label={g || undefined}>
            {g && <p className="ds-model__group" aria-hidden="true">{g}</p>}
            {rows.map((m, i) => ((m.group ?? "") === g ? row(m, i) : null))}
          </div>
        ))}
        {loading && !rows.length && [120, 156, 104].map((w) => <div key={w} className="ds-model__row" aria-hidden="true"><Skeleton width={w} height={10} line /></div>)}
        {!loading && !rows.length && <p className="ds-model__empty">No models yet. They show up here once an admin has added one.</p>}
      </div>
      {shown && (
        <div className="ds-model__facts" aria-hidden="true">
          {facts(shown, settings).map((f, i) => (
            <div key={f.label} className="ds-model__fact">
              <span className="ds-model__sub">{f.label}</span>
              <span className="ds-model__bar">
                <span style={{ transform: `scaleX(${f.share})` }} />
                {now && shown.id !== value && <i style={{ insetInlineStart: `calc(${now[i].share * 100}% - 2px)` }} />}
              </span>
              <span className="ds-model__value">{f.text}</span>
            </div>
          ))}
          {/* Over the meters, at their height: nothing below it moves */}
          {shown.unavailable && <p className="ds-model__why">{shown.unavailable}</p>}
        </div>
      )}
      {(canThink || settings.webSearch !== undefined) && (
        <div className="ds-model__settings">
          {canThink && (
            <div>
              <Switch
                label="Think longer" size="sm" placement="end" description={current && !current.thinking ? `${current.name} always answers right away` : undefined}
                checked={!!settings.thinking && !!current?.thinking} disabled={!!current && !current.thinking} onChange={(e) => onSettings({ thinking: e.target.checked })}
              />
              <Fold open={!!settings.thinking && !!current?.thinking}>
                <div className="ds-model__effort">
                  <SegmentedControl aria-label="Effort" size="sm" variant="tray" fullWidth value={settings.effort ?? "medium"} options={EFFORTS} onChange={(effort) => onSettings({ effort })} />
                </div>
              </Fold>
            </div>
          )}
          {settings.webSearch !== undefined && <Switch label="Search the web" size="sm" placement="end" checked={settings.webSearch} onChange={(e) => onSettings({ webSearch: e.target.checked })} />}
        </div>
      )}
      {checkedOn && rows.length > 0 && <p className="ds-model__foot">Checked on {formatDay(checkedOn)}</p>}
    </>
  );
}

const css = `
.ds-model { display: inline-flex; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-model p { margin: 0; }
.ds-model__now { display: flex; align-items: center; gap: 6px; min-width: 0; }
.ds-model__now > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ds-model__now > svg { flex: none; }
.ds-model > button > span { min-width: 0; }
.ds-model__menu { display: flex; flex-direction: column; width: 304px; overflow: hidden auto; overscroll-behavior: contain; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); border-radius: var(--ds-radius-lg); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; }
.ds-model__menu > * { flex: none; }
/* The one part that gives way when there is little room: the meters have to stay in sight */
.ds-model__menu > .ds-model__list { flex: 0 1 auto; }
.ds-model__list { position: relative; max-height: 268px; box-sizing: border-box; padding: 4px; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-model__list:has(.ds-model__row) { min-height: 80px; }
.ds-model__group { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--ds-muted); }
.ds-model .ds-model__group { padding: 8px 8px 4px; }
.ds-model__row { position: relative; display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 32px; padding: 6px 8px; border-radius: calc(var(--ds-radius-lg) - 4px); cursor: pointer; user-select: none; outline: none; }
.ds-model__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-model__row > :not(.ds-model__light) { position: relative; }
.ds-model__row[aria-disabled] { color: var(--ds-muted); cursor: default; }
.ds-model__light { position: absolute; inset: 0; border-radius: inherit; background: var(--ds-subtle-strong); }
.ds-model__text { flex: 1; display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.ds-model__text > * { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-model__sub { flex: 0 1000 auto; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-model__check { flex: none; color: var(--ds-accent-ink); }
.ds-model .ds-model__empty { padding: 8px; color: var(--ds-muted); }

.ds-model__facts { position: relative; display: grid; gap: 6px; padding: 10px 12px; border-top: 0.5px solid var(--ds-border); }
.ds-model__fact { display: grid; grid-template-columns: 44px minmax(0, 1fr) 128px; align-items: center; gap: 8px; }
.ds-model__bar { position: relative; height: 4px; border-radius: 2px; background: var(--ds-subtle-strong); }
.ds-model__bar > span { position: absolute; inset: 0; border-radius: inherit; background: var(--ds-ink); transform-origin: 0 50%; transition: transform var(--ds-dur-3) var(--ds-ease); }
.ds-model__bar > span:dir(rtl) { transform-origin: 100% 50%; }
.ds-model__bar > i { position: absolute; inset-block: -3px; width: 2px; border-radius: 1px; background: var(--ds-accent); }
.ds-model__value { font-size: 12px; line-height: 16px; text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-model .ds-model__why { position: absolute; inset: 0.5px 0 0; display: grid; align-content: center; padding: 0 12px; background: var(--ds-overlay); color: var(--ds-muted); overflow-wrap: anywhere; }

.ds-model__settings { display: grid; gap: 8px; padding: 10px 12px; border-top: 0.5px solid var(--ds-border); }
.ds-model__effort { padding-top: 8px; }
.ds-model .ds-model__foot { padding: 8px 12px; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; color: var(--ds-muted); }
@media (pointer: coarse) { .ds-model__row { min-height: 44px; font-size: 15px; } }
@media (prefers-reduced-motion: reduce) { .ds-model__bar > span { transition: none; } }
`;
