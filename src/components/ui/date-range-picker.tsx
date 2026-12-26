"use client";

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, ArrowLeft01Icon, ArrowRight01Icon, Calendar03Icon } from "@hugeicons/core-free-icons";
import { Announce, cx, plural, Style, useControllable, useGlide, useNow, useRoving, useSize, localDay, addDays, countDays, monthOf, addMonths, shiftMonth, clampDay, weeksOf, monthName, longDay, shortDay, weekdayName, formatDay, formatRange, parseDay, weekdayOf, type Day, type DayRange } from "@/kernel";
import { Button } from "./button-clean";
import { FormField } from "./form-field-clean";
import { IconButton } from "./icon-button-clean";
import { Popover } from "./popover-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { TextField } from "./text-field-clean";

/*
 * Date Range Picker – the period a report is about, and the one it is compared with.
 * Built for this kit from specs/components/date-range-picker.md.
 *
 * A date here is a day in a calendar, written "2026-12-26", never a moment: a timestamp turns into the day before as
 * soon as somebody opens the report in another time zone. "Last 30 days" stays those words when it is saved, and is
 * worked out again from today each time. What was hard is that a click, the arrow keys and typing all have to end in
 * the same draft, and that nothing under the pointer moves while someone is between the first day and the last.
 */

export type RangePreset = { id: string; label: string; range: (today: Day) => DayRange };
/** Save it as it is. With a preset it keeps up with the date, with two days it doesn't */
export type DateRangeValue = ({ preset: string } | DayRange) & { /** The same number of days before it, or the same days a year earlier */ compare?: "previous" | "year" };
export type ResolvedRange = { range: DayRange; compare: DayRange | null };

export type DateRangePickerProps = {
  /** null: nothing chosen yet */
  value?: DateRangeValue | null;
  /** Default: the last 30 days */
  defaultValue?: DateRangeValue | null;
  /** On Apply: what to save, and the days it means right now */
  onChange?: (value: DateRangeValue, days: ResolvedRange) => void;
  /** Default: Today … Year to date */
  presets?: RangePreset[];
  /** false hides the comparison */
  comparable?: boolean;
  /** Days outside can't be chosen. Default for max: today; null for no end */
  min?: Day;
  max?: Day | null;
  /** 0 for Sunday, 1 for Monday */
  weekStartsOn?: 0 | 1;
  /** The day the presets count from. Default: today where the person is, also after midnight */
  today?: Day;
  /** Above the field. Use aria-label where there is no room for one */
  label?: ReactNode;
  "aria-label"?: string;
  placeholder?: string;
  /** A quiet line under the field. The error takes its place */
  hint?: ReactNode;
  error?: ReactNode;
  disabled?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

const LAST_30: DateRangeValue = { preset: "last-30", compare: "previous" };
/** Below this the panel shows one month, with the presets in a row above it */
const TWO_MONTHS_FROM = 480;

export function DateRangePicker({
  value: valueProp, defaultValue = LAST_30, onChange, presets = RANGE_PRESETS, comparable = true, min, max: maxProp, weekStartsOn = 1, today: todayProp,
  label, "aria-label": ariaLabel, placeholder = "Choose dates", hint, error, disabled = false, open: openProp, defaultOpen = false, onOpenChange, className,
}: DateRangePickerProps) {
  const now = useNow(todayProp === undefined, 60_000);
  const today = todayProp ?? localDay(now);
  const max = maxProp === undefined ? today : (maxProp ?? undefined);
  const uid = useId();
  const field = useRef<HTMLButtonElement>(null);
  // Open from the start (a restored view) leaves the focus where it is
  const opened = useRef(false);
  const [value, setValue] = useControllable<DateRangeValue | null>(valueProp, defaultValue, (next) => next && onChange?.(next, resolveRange(next, today, presets, { min, max })!));
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);

  const days = value && resolveRange(value, today, presets, { min, max });
  const preset = value && "preset" in value ? presets.find((p) => p.id === value.preset)?.label : undefined;
  const says = days ? `${preset ? `${preset}, ` : ""}${formatRange(days.range)}${comparable && days.compare ? `, compared with ${formatRange(days.compare)}` : ""}` : placeholder;
  return (
    <div className={cx("ds-range", className)}>
      <Style name="date-range-picker">{css}</Style>
      <FormField label={label} hint={hint} error={error} disabled={disabled}>
        {({ labelId, ...control }) => (
          <button
            {...control} ref={field} type="button" className="ds-range__field" data-open={open || undefined} aria-haspopup="dialog" aria-expanded={open}
            aria-label={ariaLabel ? `${ariaLabel}, ${says}` : undefined} aria-labelledby={!ariaLabel && label != null ? `${labelId} ${uid}` : undefined}
            onClick={() => {
              opened.current = true;
              setOpen(!open);
            }}
          >
            <HugeiconsIcon icon={Calendar03Icon} size={16} strokeWidth={1.5} aria-hidden="true" />
            <span id={uid} className="ds-range__value" title={says}>
              {preset && <span>{preset}</span>}
              <span className={preset ? "ds-range__quiet" : undefined} data-empty={!days || undefined}>{days ? formatRange(days.range) : placeholder}</span>
              {comparable && days?.compare && <span className="ds-range__quiet">vs {formatRange(days.compare)}</span>}
            </span>
            <HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={1.8} aria-hidden="true" />
          </button>
        )}
      </FormField>
      <Popover open={open && !disabled} onClose={() => setOpen(false)} anchor={field} focusOnOpen={false} unstyled className="ds-range__panel" style={presets.length ? undefined : { width: 504 }} aria-label={typeof label === "string" ? label : (ariaLabel ?? "Date range")}>
        <Panel
          value={value} presets={presets} comparable={comparable} min={min} max={max} today={today} weekStartsOn={weekStartsOn} focus={opened.current}
          onCancel={() => setOpen(false)}
          onApply={(next) => {
            // Applying what is already there changes nothing, so nobody hears about it
            if (JSON.stringify(next) !== JSON.stringify(value)) setValue(next);
            setOpen(false);
          }}
        />
      </Popover>
    </div>
  );
}

/* ---------- The panel. It lives as long as it is open, so its draft is gone after Cancel ---------- */

/** `first` is the first day alone: the last one is still to come */
export type RangeDraft = { preset: string } | DayRange | { first: Day } | null;
type Side = "start" | "end";

function Panel({ value, presets, comparable, min, max, today, weekStartsOn, focus, onApply, onCancel }: {
  value: DateRangeValue | null; presets: RangePreset[]; comparable: boolean; min?: Day; max?: Day; today: Day; weekStartsOn: 0 | 1; focus: boolean;
  onApply: (value: DateRangeValue) => void; onCancel: () => void;
}) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const count = width > 0 && width < TWO_MONTHS_FROM ? 1 : 2;

  const [draft, setDraft] = useState<RangeDraft>(() => (!value ? null : "preset" in value ? { preset: value.preset } : { start: value.start, end: value.end }));
  const [compare, setCompare] = useState<"off" | "previous" | "year">(value?.compare ?? "off");
  /** What someone is typing, until it is a date */
  const [typed, setTyped] = useState<{ start?: string; end?: string }>({});
  const [wrong, setWrong] = useState<{ side: Side; text: string } | null>(null);
  const [pointed, setPointed] = useState<Day | null>(null);

  const limits = { min, max };
  const daysOf = (d: RangeDraft) => (d && !("first" in d) ? resolveRange({ ...d, compare: comparable && compare !== "off" ? compare : undefined }, today, presets, limits) : null);
  const days = daysOf(draft);
  const first = draft && "first" in draft ? draft.first : undefined;
  const range = days?.range ?? null;

  /** The last of the months on show */
  const [month, setMonth] = useState(() => monthOf(range?.end ?? first ?? clampDay(today, min, max)));
  const [at, setAt] = useState<Day>(() => range?.end ?? clampDay(today, min, max));
  const months = Array.from({ length: count }, (_, i) => addMonths(month, i - count + 1));
  const shows = (d: Day) => months.includes(monthOf(d));
  /** Leaves the months alone when the day is on show already: nobody looks for a day that just moved */
  const bring = (d: Day) => {
    if (shows(d)) return;
    setMonth(d < months[0] ? addMonths(monthOf(d), count - 1) : monthOf(d));
  };

  function change(next: RangeDraft, show?: Day) {
    setDraft(next);
    setTyped({});
    setWrong(null);
    setPointed(null);
    const end = show ?? daysOf(next)?.range.end;
    if (end) {
      setAt(end);
      bring(end);
    }
  }

  /* Typing */
  const shown = (side: Side): Day | undefined => (first !== undefined ? (side === "start" ? first : undefined) : range?.[side]);
  const textOf = (side: Side) => typed[side] ?? (shown(side) ? formatDay(shown(side)!) : "");
  function check(side: Side, text: string): { day: Day } | { problem: string } {
    const day = parseDay(text, max ?? today);
    if (!day) return { problem: `Write the ${side} like ${formatDay(today)} or ${today}.` };
    if (max && day > max) return { problem: `${formatDay(max)} is the last day you can choose.` };
    if (min && day < min) return { problem: `${formatDay(min)} is the first day you can choose.` };
    const start = shown("start");
    if (side === "end" && start && day < start) return { problem: `The end is before the start, ${formatDay(start)}.` };
    return { day };
  }
  /** Takes over what was typed. False when it isn't a date, undefined when nothing changed */
  function commit(side: Side): RangeDraft | false | undefined {
    const text = typed[side];
    if (text === undefined) return undefined;
    if (!text.trim() || (shown(side) && text === formatDay(shown(side)!))) {
      setTyped((t) => ({ ...t, [side]: undefined }));
      setWrong((w) => (w?.side === side ? null : w));
      return undefined;
    }
    const found = check(side, text);
    if ("problem" in found) {
      setWrong({ side, text: found.problem });
      return false;
    }
    // A start after the end begins a new range, the same as a click does
    const next: RangeDraft = side === "end" ? { start: shown("start") ?? found.day, end: found.day } : range && found.day <= range.end ? { start: found.day, end: range.end } : { first: found.day };
    change(next, found.day);
    return next;
  }
  const input = (side: Side) => root.current?.querySelector<HTMLInputElement>(`[data-side="${side}"] input`);
  const box = (side: Side) => (
    <div data-side={side}>
      <TextField
        label={side === "start" ? "Start" : "End"} placeholder={`Such as ${shortDay(today)}`} autoComplete="off" spellCheck={false} value={textOf(side)}
        error={wrong?.side === side} aria-describedby={wrong?.side === side ? `${uid}-says` : undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const text = e.target.value;
          setTyped((t) => ({ ...t, [side]: text }));
          // The complaint goes as soon as it is right, and only comes back when the field is left
          if (wrong?.side === side && "day" in check(side, text)) setWrong(null);
        }}
        onBlur={() => commit(side)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          const next = commit(side);
          if (next === false) return;
          if (side === "start") input("end")?.focus();
          else apply(next === undefined ? draft : next);
        }}
      />
    </div>
  );

  function apply(d = draft) {
    // Not ready yet: go to what is missing instead of a button that does nothing
    if (wrong) return input(wrong.side)?.focus();
    if (!d) return input("start")?.focus();
    if ("first" in d) return input("end")?.focus();
    onApply({ ...d, ...(comparable && compare !== "off" ? { compare } : {}) });
  }

  /* The days */
  const moving = useRef(focus);
  useLayoutEffect(() => {
    if (!moving.current) return;
    moving.current = false;
    root.current?.querySelector<HTMLElement>(`[data-day="${at}"]`)?.focus({ preventScroll: true });
  });
  function onGridKey(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const side = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    const weekday = (weekdayOf(at) - weekStartsOn + 7) % 7;
    const to: Record<string, Day | undefined> = {
      ArrowLeft: addDays(at, -side), ArrowRight: addDays(at, side), ArrowUp: addDays(at, -7), ArrowDown: addDays(at, 7),
      PageUp: shiftMonth(at, e.shiftKey ? -12 : -1), PageDown: shiftMonth(at, e.shiftKey ? 12 : 1), Home: addDays(at, -weekday), End: addDays(at, 6 - weekday),
    };
    const next = to[e.key];
    if (!next) return;
    e.preventDefault();
    const day = clampDay(next, min, max);
    moving.current = true;
    setAt(day);
    setPointed(day);
    bring(day);
  }
  const canBack = !min || months[0] > monthOf(min);
  const canGo = !max || month < monthOf(max);
  const turn = (by: 1 | -1) => {
    if (by < 0 ? !canBack : !canGo) return;
    setMonth(addMonths(month, by));
    const day = clampDay(shiftMonth(at, by), min, max);
    setAt(day);
  };
  const track = useRef<HTMLDivElement>(null);
  useGlide(track);
  // Tab always finds a day, also when the arrows above have turned past the last one it stood on
  const stop = shows(at) ? at : (months.map((m) => clampDay(m, min, max)).find(shows) ?? months[0]);

  const until = first !== undefined && pointed && pointed >= first ? pointed : first;
  const drawn: DayRange | null = first !== undefined ? { start: first, end: until! } : range;
  const other = first === undefined ? days?.compare : null;

  // In a row the chosen preset may lie outside: only the row scrolls, not the page
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (count === 1 && chosen) row.current!.scrollLeft = chosen.offsetLeft - (row.current!.clientWidth - chosen.offsetWidth) / 2;
  }, [count]);
  const roving = useRoving(presets.length, { orientation: "both" });
  const name = range && `${plural(countDays(range), "day")}${draft && "preset" in draft ? ", moving along with the date" : ""}`;
  return (
    <div ref={root} className="ds-range__body" data-narrow={count === 1 || undefined} data-bare={!presets.length || undefined}>
      {presets.length > 0 && <div ref={row} className="ds-range__presets" role="group" aria-label="Ranges">
        {presets.map((p, i) => (
          <button key={p.id} type="button" {...roving.item(i)} aria-pressed={!!draft && "preset" in draft && draft.preset === p.id} title={p.label} onClick={() => change({ preset: p.id })}>
            <span>{p.label}</span>
          </button>
        ))}
      </div>}
      <div className="ds-range__main">
        <div className="ds-range__typed">{box("start")}{box("end")}</div>
        <div className="ds-range__months">
          <span className="ds-range__turn" data-to="back"><IconButton size="sm" icon={ArrowLeft01Icon} label="Previous month" aria-disabled={!canBack || undefined} onClick={() => turn(-1)} /></span>
          <span className="ds-range__turn" data-to="on"><IconButton size="sm" icon={ArrowRight01Icon} label="Next month" aria-disabled={!canGo || undefined} onClick={() => turn(1)} /></span>
          <div ref={track} className="ds-range__track" onKeyDown={onGridKey} onPointerLeave={() => setPointed(null)}>
            {months.map((m) => (
              <Month
                key={m} month={m} weekStartsOn={weekStartsOn} today={today} min={min} max={max} stop={stop} range={drawn} open={first !== undefined} other={other ?? null}
                onPoint={(d) => first !== undefined && d !== pointed && setPointed(d)}
                onFocusDay={(d) => {
                  if (d !== at) setAt(d);
                }}
                onPick={(d) => change(pickDay(draft, d), d)}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="ds-range__foot" data-short={!comparable || undefined}>
        <p key={wrong ? "wrong" : "says"} id={`${uid}-says`} className="ds-range__says" role={wrong ? "alert" : undefined} data-wrong={wrong ? "" : undefined}>
          {wrong ? wrong.text : first !== undefined ? `Starts ${formatDay(first)}. Choose the last day.` : range ? (
            <>
              <span>{name}.</span>
              {other && <span><i aria-hidden="true" />Compared with {formatRange(other)}{countDays(other) !== countDays(range) ? `, ${plural(countDays(other), "day")}` : ""}.</span>}
            </>
          ) : "Choose a range, or its first day."}
        </p>
        {comparable && (
          <SegmentedControl
            aria-label="Compare with" size="sm" variant="tray" fullWidth={count === 1} value={compare} onChange={setCompare}
            options={[{ value: "off", label: "No comparison" }, { value: "previous", label: "Period before" }, { value: "year", label: "Year before" }]}
          />
        )}
        <div className="ds-range__do">
          <Button variant="secondary" onClick={onCancel}>Cancel</Button>
          <Button onClick={() => apply()}>Apply</Button>
        </div>
      </div>
      <Announce wait={400}>{first !== undefined ? `Starts ${formatDay(first)}. Choose the last day.` : range ? `${formatRange(range)}, ${plural(countDays(range), "day")}` : ""}</Announce>
      <Announce wait={400}>{months.map(monthName).join(" and ")}</Announce>
    </div>
  );
}

function Month({ month, weekStartsOn, today, min, max, stop, range, open, other, onPoint, onFocusDay, onPick }: {
  month: Day; weekStartsOn: 0 | 1; today: Day; min?: Day; max?: Day; stop: Day; range: DayRange | null; open: boolean; other: DayRange | null;
  onPoint: (d: Day) => void; onFocusDay: (d: Day) => void; onPick: (d: Day) => void;
}) {
  const weeks = weeksOf(month, weekStartsOn);
  const last = addDays(addMonths(month, 1), -1);
  const within = (r: DayRange | null, d: Day) => !!r && d >= r.start && d <= r.end;
  return (
    <div role="grid" aria-label={monthName(month)} data-glide={month} className="ds-range__month">
      <p aria-hidden="true">{monthName(month)}</p>
      <div role="row" className="ds-range__week">
        {weeks[1].map((d) => <span key={d} role="columnheader" aria-label={weekdayName(d!, "long")}>{weekdayName(d!, "short").slice(0, 2)}</span>)}
      </div>
      {weeks.map((week, w) => (
        <div key={w} role="row" className="ds-range__week">
          {week.map((d, i) => {
            if (!d) return <span key={i} role="gridcell" />;
            const chosen = within(range, d);
            const end = chosen && (d === range!.start || d === range!.end);
            const off = (!!min && d < min) || (!!max && d > max);
            // Where a band is rounded: at its own ends, and where a week or the month breaks it
            const band = chosen ? range! : other;
            return (
              <span
                key={d} role="gridcell" aria-selected={chosen} data-band={chosen ? (open ? "open" : "range") : within(other, d) ? "other" : undefined}
                data-from={d === band?.start || i === 0 || d === month || undefined} data-to={d === band?.end || i === 6 || d === last || undefined}
              >
                <button
                  type="button" data-day={d} data-end={end || undefined} tabIndex={d === stop ? 0 : -1} aria-disabled={off || undefined} aria-current={d === today ? "date" : undefined}
                  aria-label={`${longDay(d)}${end ? (d === range!.start ? (range!.end === d && !open ? ", the only day" : ", first day") : ", last day") : ""}`}
                  onPointerEnter={() => !off && onPoint(d)} onFocus={() => onFocusDay(d)} onClick={() => !off && onPick(d)}
                >
                  {Number(d.slice(8))}
                </button>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/* ---------- What a range means ---------- */

export const RANGE_PRESETS: RangePreset[] = [
  { id: "today", label: "Today", range: (t) => ({ start: t, end: t }) },
  { id: "yesterday", label: "Yesterday", range: (t) => ({ start: addDays(t, -1), end: addDays(t, -1) }) },
  { id: "last-7", label: "Last 7 days", range: (t) => ({ start: addDays(t, -6), end: t }) },
  { id: "last-30", label: "Last 30 days", range: (t) => ({ start: addDays(t, -29), end: t }) },
  { id: "this-month", label: "This month", range: (t) => ({ start: monthOf(t), end: t }) },
  { id: "last-month", label: "Last month", range: (t) => ({ start: addMonths(t, -1), end: addDays(monthOf(t), -1) }) },
  { id: "this-year", label: "Year to date", range: (t) => ({ start: `${t.slice(0, 4)}-01-01`, end: t }) },
];

/** A saved value as days, worked out for `today`. null when its preset no longer exists or none of it can be chosen */
export function resolveRange(value: DateRangeValue, today: Day, presets: RangePreset[] = RANGE_PRESETS, { min, max }: { min?: Day; max?: Day } = {}): ResolvedRange | null {
  const raw = "preset" in value ? presets.find((p) => p.id === value.preset)?.range(today) : { start: value.start, end: value.end };
  if (!raw || (max && raw.start > max) || (min && raw.end < min)) return null;
  const range = { start: clampDay(raw.start, min), end: clampDay(raw.end, undefined, max) };
  const compare =
    value.compare === "previous" ? { start: addDays(range.start, -countDays(range)), end: addDays(range.start, -1) }
    : value.compare === "year" ? { start: shiftMonth(range.start, -12), end: shiftMonth(range.end, -12) }
    : null;
  return { range, compare };
}

/** A click on a day: the first one, or the last. A day before the first one begins again from there */
export function pickDay(draft: RangeDraft, day: Day): RangeDraft {
  return draft && "first" in draft && day >= draft.first ? { start: draft.first, end: day } : { first: day };
}

const css = `
.ds-range { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-range__field {
  display: flex; align-items: center; gap: 8px; box-sizing: border-box; width: 100%; min-width: 0; height: 32px; margin: 0; padding: 0; padding-inline: 10px 8px; border: 0; font: inherit; color: inherit; text-align: start; cursor: pointer;
  border-radius: var(--ds-radius); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; transition: box-shadow 140ms ease;
}
.ds-range__field:hover:not(:disabled) { box-shadow: 0 0 0 0.5px var(--ds-border-strong), 0 1px 2px 0 var(--ds-subtle-strong); }
.ds-range__field[data-open] { box-shadow: 0 0 0 1px var(--ds-border-strong), 0 1px 2px 0 var(--ds-subtle-strong); }
.ds-range__field[aria-invalid] { box-shadow: 0 0 0 1px color-mix(in srgb, var(--ds-red) 55%, transparent), 0 1px 2px 0 var(--ds-subtle-strong); }
.ds-range__field:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-range__field:disabled { cursor: not-allowed; }
.ds-range__field > svg { flex: none; color: var(--ds-muted); }
.ds-range__field > svg:last-child { transition: transform var(--ds-dur-3) var(--ds-ease); }
.ds-range__field[data-open] > svg:last-child { transform: rotate(180deg); }
/* One line high: a part that doesn't fit wraps out of sight as a whole instead of ending in half a date */
.ds-range__value { flex: 1; display: flex; flex-wrap: wrap; column-gap: 8px; min-width: 0; height: 20px; overflow: hidden; font-variant-numeric: tabular-nums; }
.ds-range__value > * { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-range__quiet { color: var(--ds-muted); }
/* check-ok: contrast – a real placeholder; the label says what the field is */
.ds-range__value > [data-empty] { color: var(--ds-placeholder); }

.ds-range__panel { width: 640px; box-sizing: border-box; overflow: hidden auto; overscroll-behavior: contain; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); border-radius: var(--ds-radius-lg); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; }
.ds-range__body { display: grid; grid-template-columns: 136px minmax(0, 1fr); }
.ds-range__body[data-bare] { grid-template-columns: minmax(0, 1fr); }
.ds-range__presets { position: relative; display: flex; flex-direction: column; gap: 1px; min-width: 0; padding: 8px; border-inline-end: 0.5px solid var(--ds-border); overflow: hidden auto; scrollbar-width: thin; contain: size; min-height: 100%; }
.ds-range__presets button { flex: none; display: flex; align-items: center; min-width: 0; min-height: 28px; margin: 0; padding: 4px 8px; border: 0; border-radius: var(--ds-radius-sm); background: none; font: inherit; color: var(--ds-muted); text-align: start; cursor: pointer; transition: background-color var(--ds-dur-1) ease, color var(--ds-dur-1) ease; }
.ds-range__presets button > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-range__presets button:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-range__presets button[aria-pressed="true"] { background: var(--ds-subtle-strong); color: var(--ds-ink); font-weight: 500; }
.ds-range__presets button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-range__main { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; padding: 12px; }
.ds-range__typed { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }

.ds-range__months { position: relative; min-width: 0; }
.ds-range__track { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 24px; overflow: clip; overflow-clip-margin: 2px; }
.ds-range__month { min-width: 0; animation: ds-range-in var(--ds-dur-4) ease; }
.ds-range__month > p { margin: 0 0 4px; font-weight: 500; line-height: 24px; text-align: center; }
.ds-range__turn { position: absolute; z-index: 1; top: 0; inset-inline-start: 0; }
.ds-range__turn[data-to="on"] { inset-inline: auto 0; }
.ds-range__turn:dir(rtl) svg { transform: scaleX(-1); }
.ds-range__turn [aria-disabled] { opacity: 0.35; cursor: default; background: none; }
.ds-range__week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.ds-range__week > [role="columnheader"] { font-size: 11px; line-height: 24px; text-align: center; color: var(--ds-muted); }
.ds-range__week > [role="gridcell"] { display: grid; height: 32px; padding-block: 1px; box-sizing: border-box; background-clip: content-box; }
.ds-range__week button { position: relative; min-width: 0; margin: 0; padding: 0; border: 0; border-radius: var(--ds-radius); background: none; font: inherit; font-variant-numeric: tabular-nums; color: inherit; cursor: pointer; transition: background-color var(--ds-dur-1) ease; }
.ds-range__week button:hover:not([aria-disabled], [data-end]) { background: var(--ds-subtle-strong); }
.ds-range__week button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
/* check-ok: contrast – days that can't be chosen, as in every calendar */
.ds-range__week button[aria-disabled] { color: var(--ds-placeholder); cursor: default; }
.ds-range__week button[aria-current]::after { content: ""; position: absolute; inset-inline-start: calc(50% - 2px); bottom: 3px; width: 4px; height: 4px; border-radius: 50%; background: var(--ds-accent); }
/* The background is clipped to the content box, so neighbors above and below stay apart; the radius belongs to that box */
.ds-range__week [data-band]::before { content: ""; grid-area: 1 / 1; background: var(--ds-subtle-strong); }
.ds-range__week [data-band] > button { grid-area: 1 / 1; }
.ds-range__week [data-band="open"]::before { background: var(--ds-subtle); }
.ds-range__week [data-band="other"]::before { background: var(--ds-accent-soft); }
.ds-range__week [data-from]::before { border-start-start-radius: var(--ds-radius); border-end-start-radius: var(--ds-radius); }
.ds-range__week [data-to]::before { border-start-end-radius: var(--ds-radius); border-end-end-radius: var(--ds-radius); }
.ds-range__week button[data-end] { background: var(--ds-primary); color: var(--ds-on-primary); font-weight: 500; }
.ds-range__week button[data-end]:focus-visible { outline-offset: 1px; z-index: 1; }

.ds-range__foot { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 10px 12px; padding: 10px 12px 12px; border-top: 0.5px solid var(--ds-border); position: sticky; bottom: 0; z-index: 1; background: var(--ds-overlay); }
.ds-range__foot > :nth-child(2):not(.ds-range__do) { justify-self: start; }
.ds-range__says { grid-column: 1 / -1; display: flex; flex-wrap: wrap; column-gap: 12px; min-height: 16px; margin: 0; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-range__says[data-wrong] { color: var(--ds-danger); }
.ds-range__says i { display: inline-block; width: 10px; height: 10px; margin-inline-end: 6px; border-radius: 3px; background: color-mix(in srgb, var(--ds-accent) 30%, var(--ds-overlay)); vertical-align: -1px; }
.ds-range__foot[data-short] { padding-top: 12px; }
.ds-range__foot[data-short] > .ds-range__says { grid-column: 1; align-self: center; }
.ds-range__do { grid-column: 2; display: flex; gap: 8px; }

/* One month, the presets as a row above it */
.ds-range__body[data-narrow] { grid-template-columns: minmax(0, 1fr); }
[data-narrow] > .ds-range__presets { flex-direction: row; gap: 4px; contain: none; min-height: 0; border-inline-end: 0; border-bottom: 0.5px solid var(--ds-border); overflow: auto hidden; scrollbar-width: none; }
[data-narrow] > .ds-range__presets button > span { overflow: visible; }
[data-narrow] .ds-range__typed { gap: 12px; }
[data-narrow] > .ds-range__foot { grid-template-columns: minmax(0, 1fr); }
[data-narrow] > .ds-range__foot > :nth-child(2):not(.ds-range__do) { justify-self: stretch; }
[data-narrow] .ds-range__says { min-height: 32px; align-content: start; }
[data-narrow] .ds-range__do { grid-column: 1; }
[data-narrow] .ds-range__do > * { flex: 1; }
@media (pointer: coarse) {
  .ds-range__field { height: 38px; font-size: 16px; }
  .ds-range__week > [role="gridcell"] { height: 40px; }
  .ds-range__presets button { min-height: 36px; }
}
@keyframes ds-range-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .ds-range__month { animation: none; } .ds-range__field > svg:last-child { transition: none; } }
`;
