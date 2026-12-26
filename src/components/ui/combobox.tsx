"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, Cancel01Icon, PlusSignIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Announce, cx, plural, Style, toggled, useAction, useControllable, useGlide, useSize, Marked, rankBy, reveal, useSearch } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Button } from "./button-clean";
import { Popover } from "./popover-clean";
import { Skeleton } from "./skeleton-clean";
import { Spinner } from "./spinner-clean";

/*
 * Combobox – pick one or many from a list that is too long to scan, and create what is missing.
 * Built for this kit from specs/components/combobox.md.
 *
 * The focus never leaves the field; the highlighted row follows aria-activedescendant. What was hard is typing faster
 * than the server answers: the old results stay in place, but Enter picks nothing from them unless a person moved to
 * a row on purpose, only the answer to the last question counts, and "Create" waits until it is certain that the
 * thing doesn't exist.
 */

export type ComboboxOption = {
  value: string;
  label: string;
  /** Quiet text after the label: a role, an email, a path. Searched as well */
  hint?: string;
  /** A picture's address, or true for the initials */
  avatar?: string | true;
  /** 16px, in place of the avatar: an icon, a logo, an AgentMark */
  icon?: ReactNode;
  /** Options with the same group are listed under it */
  group?: string;
  /** Other words that should find it */
  keywords?: string;
  disabled?: boolean;
};

export type ComboboxProps = {
  /** Above the field, and the name of its list. Use aria-label where there is no room for one */
  label?: string;
  "aria-label"?: string;
  /** The list. With onSearch: what is offered before anything is typed */
  options: ComboboxOption[];
  /** Pick many, shown as chips. Otherwise picking one closes the list */
  multiple?: boolean;
  /** Always a list, also with a single choice */
  value?: string[];
  defaultValue?: string[];
  onChange?: (value: string[], options: ComboboxOption[]) => void;
  /** Asks somewhere else on every change of the text. Late answers are dropped; `signal` says when to stop trying */
  onSearch?: (query: string, signal: AbortSignal) => Promise<ComboboxOption[]>;
  /** Offers to create what doesn't exist. Return the new option, or a promise of it. Without one the text is used */
  onCreate?: (text: string) => ComboboxOption | void | Promise<ComboboxOption | void>;
  /** Default: Create “…” */
  createLabel?: (text: string) => string;
  placeholder?: string;
  /** A quiet line under the field. The error takes its place */
  hint?: ReactNode;
  error?: ReactNode;
  /** The options themselves are still on their way */
  loading?: boolean;
  /** Shown when there are no options at all */
  emptyText?: string;
  disabled?: boolean;
  /** Emptying the text doesn't take a single choice away */
  required?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

type Row = { key: string; option?: ComboboxOption; create?: string };
const CREATE = "\u0000create";
/** Rows are drawn in steps of this many, more as someone scrolls or walks down */
const STEP = 60;

export function Combobox({
  label, "aria-label": ariaLabel, options, multiple = false, value: valueProp, defaultValue = [], onChange, onSearch, onCreate,
  createLabel = (text) => `Create “${text}”`, placeholder = multiple ? "Search and add…" : "Search…", hint, error, loading = false,
  emptyText = "There is nothing to choose from yet.", disabled = false, required = false, open: openProp, defaultOpen = false, onOpenChange, className,
}: ComboboxProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const composing = useRef(false);

  // Options that aren't in `options`: found by a search, or created a moment ago
  const [extra, setExtra] = useState<ComboboxOption[]>([]);
  const known = useMemo(() => new Map([...extra, ...options].map((o) => [o.value, o])), [extra, options]);
  const [value, setValue] = useControllable(valueProp, defaultValue, (next) => onChange?.(next, next.map(named)));
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  /** null: nobody is typing, and a single choice shows its name */
  const [typed, setTyped] = useState<string | null>(null);
  /** The row a person moved to. null: the first one, once the results fit the text */
  const [at, setAt] = useState<string | null>(null);
  /** The chip that Backspace would take away */
  const [armed, setArmed] = useState<string | null>(null);
  const [room, setRoom] = useState(STEP);
  const [said, setSaid] = useState("");
  const search = useSearch(onSearch);
  const { busy, error: failed, run, clearError } = useAction(root);

  function named(v: string): ComboboxOption {
    return known.get(v) ?? { value: v, label: v };
  }
  const chosen = value.map(named);
  const single = multiple ? undefined : chosen[0];
  const query = (typed ?? "").trim();
  const text = typed ?? single?.label ?? "";

  const rows = useMemo<Row[]>(() => {
    // Created ones are offered too, until the caller's own list has them
    const local = [...options, ...extra.filter((e) => !options.some((o) => o.value === e.value))];
    const found = onSearch && search.items ? search.items : rankOptions(local, query, !!onSearch);
    const out: Row[] = grouped(found).map((option) => ({ key: option.value, option }));
    const settled = !search.pending && !search.error && !loading;
    if (onCreate && query && settled && !exists([...local, ...(search.items ?? []), ...chosen], query)) out.push({ key: CREATE, create: query });
    return out;
  }, [options, extra, onSearch, onCreate, query, search, loading, value]); // eslint-disable-line react-hooks/exhaustive-deps

  const usable = (r: Row) => !r.option?.disabled;
  const stale = search.pending;
  const moved = at === null ? -1 : rows.findIndex((r) => r.key === at && usable(r));
  const active = moved >= 0 ? moved : stale ? -1 : rows.findIndex(usable);
  const shown = rows.slice(0, Math.max(room, active + STEP / 2));

  const { width } = useSize(box);
  // Only from row to row: a list that has just opened doesn't start with a movement
  const wasOpen = useRef(false);
  useGlide(list, { duration: 160, enabled: wasOpen.current });
  useLayoutEffect(() => void (wasOpen.current = open), [open]);
  // The highlighted row stays in sight – inside the list only, the page never scrolls because of it
  const key = rows[active]?.key;
  useLayoutEffect(() => {
    if (open) reveal(list.current, active);
  }, [open, active, key]);

  function show() {
    if (open || disabled) return;
    setAt(single?.value ?? null);
    setRoom(STEP);
    setOpen(true);
  }
  function ask(next: string | null) {
    setTyped(next);
    setAt(null);
    setRoom(STEP);
    clearError();
    search.ask((next ?? "").trim());
  }
  function close() {
    // Escape while composing belongs to the keyboard that is composing
    if (!composing.current) setOpen(false);
  }
  /** Someone goes elsewhere: unfinished text would look like a value, so it goes; an emptied field means "nobody" */
  function leave() {
    if (!multiple && typed === "" && !required && value.length) setValue([]);
    setArmed(null);
    if (typed !== null) ask(null);
    setOpen(false);
  }

  function choose(option: ComboboxOption) {
    if (!options.some((o) => o.value === option.value)) setExtra((x) => [...x.filter((o) => o.value !== option.value), option]);
    known.set(option.value, option);
    if (multiple) {
      const next = toggled(value, option.value);
      setValue(next);
      setSaid(`${option.label} ${next.includes(option.value) ? "added" : "removed"}. ${next.length} chosen`);
      if (typed) ask(null);
      // The highlight stays where it was, so several in a row can be picked
      setAt(option.value);
    } else {
      setValue([option.value]);
      setSaid(`${option.label} chosen`);
      if (typed !== null) ask(null);
      setOpen(false);
    }
  }
  function remove(v: string) {
    if (disabled) return;
    const next = value.filter((x) => x !== v);
    setArmed(null);
    setValue(next);
    setSaid(`${named(v).label} removed. ${next.length} chosen`);
  }
  function pick(r: Row | undefined) {
    if (!r || !usable(r) || busy) return;
    if (r.option) return choose(r.option);
    const wanted = r.create!;
    let made: ComboboxOption | void;
    run("create", async () => (made = await onCreate?.(wanted)), {
      done: () => choose(made ?? { value: wanted, label: wanted }),
      fallback: `“${wanted}” wasn't created. Try again.`,
    });
  }

  function move(by: 1 | -1) {
    if (!open) return show();
    if (!rows.some(usable)) return;
    let i = active;
    // From the field down to the first row, up to the last one, past the ones that can't be picked
    do i = i < 0 && by < 0 ? rows.length - 1 : (i + by + rows.length) % rows.length;
    while (!usable(rows[i]));
    setAt(rows[i].key);
    if (i >= room) setRoom(i + STEP);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    // Enter that ends a Japanese or Chinese composition belongs to the keyboard, not to us
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const chip = value.indexOf(armed ?? "");
    const back = getComputedStyle(e.currentTarget).direction === "rtl" ? "ArrowRight" : "ArrowLeft";
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setArmed(null);
      move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter" && open) {
      // Also with nothing to pick yet: Enter in an open list never sends the form around it
      e.preventDefault();
      pick(rows[active]);
    } else if (e.key === "Escape" && !open && (typed || (single && typed !== null))) {
      e.preventDefault();
      ask(null);
    } else if (multiple && !typed && value.length && (e.key === "Backspace" || (e.key === "Delete" && chip >= 0))) {
      e.preventDefault();
      if (chip >= 0) return remove(value[chip]);
      arm(value.length - 1);
    } else if (multiple && !typed && value.length && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      arm(chip < 0 ? (e.key === back ? value.length - 1 : -1) : chip + (e.key === back ? -1 : 1));
    }
  }
  function arm(i: number) {
    const v = value[Math.max(0, i)];
    if (i < 0 && armed === null) return;
    setArmed(i >= value.length ? null : v);
    if (i < value.length) setSaid(`${named(v).label}. Press Backspace to remove`);
  }

  const optionId = (r: Row) => `${uid}-${encodeURIComponent(r.key)}`;
  const message = error ?? hint;
  const sections = bySection(shown);
  return (
    <div ref={root} className={cx("ds-combo", className)} data-open={open || undefined} data-invalid={!!error || undefined} data-disabled={disabled || undefined}>
      <Style name="combobox">{css}</Style>
      {label && <label htmlFor={uid}>{label}</label>}
      {/* Not a tab stop. It takes a press beside the text, and what Popover gives back, on to the field */}
      <div
        ref={box} className="ds-combo__box" tabIndex={-1} data-chips={(multiple && value.length > 0) || undefined}
        onFocus={(e) => e.target === e.currentTarget && input.current?.focus({ preventScroll: true })}
      >
        <div className="ds-combo__line">
          {multiple && value.length > 0 && (
            <ul className="ds-combo__chips" aria-label={`Chosen${label ? ` for ${label}` : ""}`}>
              {chosen.map((o) => (
                <li key={o.value} className="ds-combo__chip" data-armed={o.value === armed || undefined} title={o.label}>
                  <Lead option={o} />
                  <span className="ds-combo__name">{o.label}</span>
                  {/* Not a tab stop either: Backspace and the arrow keys do the same from the field */}
                  <button type="button" tabIndex={-1} aria-label={`Remove ${o.label}`} disabled={disabled} onPointerDown={(e) => e.preventDefault()} onClick={() => remove(o.value)}>
                    <HugeiconsIcon icon={Cancel01Icon} size={12} strokeWidth={2} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {single && typed === null && <Lead option={single} />}
          <input
            ref={input} id={uid} type="text" role="combobox" autoComplete="off" autoCorrect="off" spellCheck={false}
            aria-label={ariaLabel} aria-expanded={open} aria-controls={`${uid}-list`} aria-autocomplete="list" aria-haspopup="listbox"
            aria-activedescendant={open && rows[active] ? optionId(rows[active]) : undefined}
            aria-invalid={!!error || undefined} aria-required={required || undefined} aria-describedby={message ? `${uid}-message` : undefined}
            disabled={disabled} placeholder={multiple && value.length ? undefined : placeholder} value={text}
            onChange={(e) => {
              setArmed(null);
              ask(e.target.value);
              show();
            }}
            onMouseDown={(e) => {
              // The name of a choice is there to be replaced: the first press selects all of it instead of placing the caret
              if (typed !== null || !single || open || e.button) return;
              e.preventDefault();
              e.currentTarget.focus({ preventScroll: true });
              e.currentTarget.select();
            }}
            onClick={show}
            onKeyDown={onKeyDown}
            onCompositionStart={() => (composing.current = true)} onCompositionEnd={() => (composing.current = false)}
            onBlur={(e) => {
              // Another window took over: whoever comes back finds the text as it was
              if (document.activeElement === e.currentTarget || root.current?.contains(e.relatedTarget)) return;
              leave();
            }}
          />
        </div>
        {stale || busy ? <Spinner size={14} /> : (
          <span className="ds-combo__chevron" aria-hidden="true" onPointerDown={(e) => {
            e.preventDefault();
            input.current?.focus({ preventScroll: true });
            if (open) setOpen(false);
            else show();
          }}>
            <HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={1.8} />
          </span>
        )}
      </div>

      <Popover open={open} onClose={close} anchor={box} offset={4} focusOnOpen={false} unstyled role="presentation" className="ds-combo__panel" style={{ width: width || undefined }}>
        <div
          ref={list} id={`${uid}-list`} role="listbox" aria-label={label ?? ariaLabel} aria-multiselectable={multiple || undefined} aria-busy={loading || stale || undefined}
          className="ds-combo__list" onPointerDown={(e) => e.preventDefault()}
          onScroll={(e) => {
            const el = e.currentTarget;
            if (shown.length < rows.length && el.scrollTop + el.clientHeight > el.scrollHeight - 200) setRoom(shown.length + STEP);
          }}
        >
          {sections.map((s) => (
            <div key={s.name || "–"} role="group" aria-label={s.name || undefined}>
              {s.name && <p className="ds-combo__group" aria-hidden="true">{s.name}</p>}
              {s.rows.map(([r, i]) => {
                const picked = !!r.option && value.includes(r.option.value);
                return (
                  <div
                    key={r.key} id={optionId(r)} role="option" tabIndex={-1} className="ds-combo__option" data-index={i} data-at={i === active || undefined}
                    aria-selected={picked} aria-disabled={!usable(r) || undefined} aria-setsize={rows.length} aria-posinset={i + 1}
                    onPointerMove={() => i !== active && usable(r) && setAt(r.key)} onClick={() => pick(r)}
                  >
                    {i === active && <span className="ds-combo__light" data-glide="light" />}
                    {r.option ? (
                      <>
                        <Lead option={r.option} />
                        <span className="ds-combo__text" title={r.option.hint ? `${r.option.label}, ${r.option.hint}` : r.option.label}>
                          <Marked text={r.option.label} query={query} />
                          {r.option.hint && <span className="ds-combo__hint">{r.option.hint}</span>}
                        </span>
                        <span className="ds-combo__check">{picked && <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2} />}</span>
                      </>
                    ) : (
                      <>
                        <span className="ds-combo__icon"><HugeiconsIcon icon={PlusSignIcon} size={14} strokeWidth={1.8} /></span>
                        <span className="ds-combo__text"><span>{createLabel(r.create!)}</span></span>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          {/* Real rows at their real height, until the first options are here */}
          {loading && !rows.length && [140, 104, 164].map((w) => (
            <div key={w} className="ds-combo__option" aria-hidden="true"><Skeleton width={w} height={10} line /></div>
          ))}
        </div>
        {!loading && !rows.length && !search.error && <p className="ds-combo__note">{stale ? "Searching…" : query ? `Nothing found for “${query}”` : emptyText}</p>}
        {search.error && (
          <div className="ds-combo__note" role="alert" onPointerDown={(e) => e.preventDefault()}>
            <span className="ds-combo__failed">{search.error}</span>
            <Button size="sm" variant="secondary" tabIndex={-1} onClick={() => search.ask(query)}>Try again</Button>
          </div>
        )}
        {failed && <p className="ds-combo__note" role="alert"><span className="ds-combo__failed">{failed.text}</span></p>}
      </Popover>

      {message && <p id={`${uid}-message`} className="ds-combo__message">{message}</p>}
      <Announce wait={300}>{said}</Announce>
      <Announce>{!open || !query ? "" : stale ? "Searching" : search.error ? "" : plural(rows.filter((r) => r.option).length, "result")}</Announce>
    </div>
  );
}

const Lead = ({ option: o }: { option: ComboboxOption }) =>
  o.icon ? <span className="ds-combo__icon" aria-hidden="true">{o.icon}</span>
  : o.avatar ? <Avatar aria-hidden="true" name={o.label} src={o.avatar === true ? undefined : o.avatar} size={20} />
  : null;

/* ---------- Finding ---------- */

const rankOptions = (options: ComboboxOption[], query: string, all: boolean) => (all ? options : rankBy(options, query, (o) => ({ label: o.label, more: `${o.hint ?? ""} ${o.keywords ?? ""}` })));

/** Same words, whatever the case and the spaces. An accent does make a difference here: Rose isn't Rosé */
const exists = (options: ComboboxOption[], text: string) => {
  const same = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  return options.some((o) => same(o.label) === same(text));
};

/** Members of a group next to each other, the group with the best match first */
function grouped(options: ComboboxOption[]): ComboboxOption[] {
  const groups = new Map<string, ComboboxOption[]>();
  for (const o of options) groups.set(o.group ?? "", [...(groups.get(o.group ?? "") ?? []), o]);
  return [...groups.values()].flat();
}
function bySection(rows: Row[]) {
  const out: { name: string; rows: [Row, number][] }[] = [];
  rows.forEach((r, i) => {
    const name = r.option?.group ?? "";
    if (out.at(-1)?.name !== name) out.push({ name, rows: [] });
    out.at(-1)!.rows.push([r, i]);
  });
  return out;
}

const css = `
.ds-combo { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-combo[data-disabled] { opacity: 0.55; }
.ds-combo > label { font-weight: 500; overflow-wrap: anywhere; }
.ds-combo p { margin: 0; }
.ds-combo__box {
  display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 32px; min-width: 0; padding-inline: 10px 8px; cursor: text;
  border-radius: var(--ds-radius); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent;
  transition: box-shadow 140ms ease;
}
.ds-combo__box:hover { box-shadow: 0 0 0 0.5px var(--ds-border-strong), 0 1px 2px 0 var(--ds-subtle-strong); }
.ds-combo__box:focus-within, .ds-combo[data-open] .ds-combo__box { box-shadow: 0 0 0 1px var(--ds-border-strong), 0 1px 2px 0 var(--ds-subtle-strong); }
.ds-combo[data-invalid] .ds-combo__box { box-shadow: 0 0 0 1px color-mix(in srgb, var(--ds-red) 55%, transparent), 0 1px 2px 0 var(--ds-subtle-strong); }
.ds-combo[data-disabled] .ds-combo__box { cursor: not-allowed; }
.ds-combo__line { flex: 1; display: flex; align-items: center; gap: 8px; min-width: 0; }
.ds-combo input { flex: 1 1 0; width: 0; min-width: 40px; height: 32px; margin: 0; padding: 0; border: 0; background: none; font: inherit; color: inherit; text-overflow: ellipsis; outline: none; }
/* The box around it shows the focus, as in every text field */
.ds-combo input:focus-visible { outline: none; }
/* check-ok: contrast – a real placeholder; the label says what the field is */
.ds-combo input::placeholder { color: var(--ds-placeholder); opacity: 1; }
.ds-combo input:disabled { cursor: not-allowed; }
.ds-combo__box > svg, .ds-combo__chevron { flex: none; color: var(--ds-muted); }
.ds-combo__chevron { display: grid; cursor: pointer; transition: transform var(--ds-dur-3) var(--ds-ease); }
.ds-combo[data-open] .ds-combo__chevron { transform: rotate(180deg); }

/* Chips wrap together with the field; more than a few lines of them scroll */
.ds-combo__box[data-chips] { align-items: flex-start; padding: 4px 8px 4px 4px; }
.ds-combo__box[data-chips] > :last-child { height: 24px; align-items: center; }
.ds-combo__box[data-chips] .ds-combo__line { flex-wrap: wrap; gap: 4px; max-height: 136px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-combo__box[data-chips] input { flex-basis: 72px; min-width: 72px; height: 24px; padding-inline-start: 4px; }
.ds-combo__chips { display: contents; list-style: none; }
.ds-combo__chip { display: flex; align-items: center; gap: 6px; box-sizing: border-box; min-width: 0; max-width: 100%; height: 24px; padding-inline: 8px 2px; border-radius: var(--ds-radius-sm); background: var(--ds-subtle-strong); transition: background-color var(--ds-dur-1) ease; }
.ds-combo__chip:has(> .ui-avtc) { padding-inline-start: 2px; }
.ds-combo__chip[data-armed] { color: var(--ds-on-primary); background: var(--ds-primary); }
.ds-combo__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-combo__chip button { position: relative; display: grid; place-items: center; flex: none; width: 20px; height: 20px; margin: 0; margin-inline-start: -4px; padding: 0; border: 0; border-radius: 4px; background: none; color: var(--ds-muted); cursor: pointer; }
.ds-combo__chip button::before { content: ""; position: absolute; inset: -2px; }
.ds-combo__chip button:hover { color: var(--ds-ink); background: var(--ds-subtle-strong); }
.ds-combo__chip button:focus-visible { outline: 2px solid var(--ds-focus); }
.ds-combo__chip[data-armed] button { color: inherit; }

.ds-combo__panel { display: flex; flex-direction: column; border-radius: var(--ds-radius-lg); background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; }
.ds-combo__list { position: relative; min-height: 0; max-height: 296px; box-sizing: border-box; padding: 4px; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-combo__list:empty { display: none; }
.ds-combo__group { padding: 8px 8px 4px !important; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--ds-muted); }
.ds-combo__option { position: relative; display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 32px; padding: 6px 8px; border-radius: calc(var(--ds-radius-lg) - 4px); cursor: pointer; user-select: none; outline: none; }
.ds-combo__option:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-combo__option > * { position: relative; }
.ds-combo__option[aria-disabled] { color: var(--ds-muted); cursor: default; }
.ds-combo__option[aria-disabled] > :first-child:not(.ds-combo__text) { opacity: 0.5; }
.ds-combo__light { position: absolute !important; inset: 0; border-radius: inherit; background: var(--ds-subtle-strong); }
.ds-combo__icon { display: grid; place-items: center; flex: none; width: 16px; height: 16px; color: var(--ds-muted); }
/* Names line up where agents stand next to people */
.ds-combo__list:has(.ui-avtc) .ds-combo__icon { width: 20px; }
.ds-combo__text { flex: 1; display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.ds-combo__text > * { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-combo__hint { flex: 0 1000 auto; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-combo__check { flex: none; width: 14px; height: 14px; }
.ds-combo__note { display: flex; align-items: center; gap: 12px; padding: 10px 12px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-combo__list:not(:empty) + .ds-combo__note { border-top: 0.5px solid var(--ds-border); }
.ds-combo__failed { flex: 1; min-width: 0; color: var(--ds-danger); }
.ds-combo__message { font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-combo[data-invalid] .ds-combo__message { color: var(--ds-danger); }
@media (pointer: coarse) {
  .ds-combo__box { min-height: 38px; }
  .ds-combo input { font-size: 16px; }
  .ds-combo__chip, .ds-combo__box[data-chips] input, .ds-combo__box[data-chips] > :last-child { height: 32px; }
  .ds-combo__chip button { width: 28px; height: 28px; }
  .ds-combo__option { min-height: 44px; font-size: 15px; }
}
@media (prefers-reduced-motion: reduce) { .ds-combo__chevron { transition: none; } }
`;
