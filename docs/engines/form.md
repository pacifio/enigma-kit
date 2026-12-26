# Inputs and forms

Things people type into, pick from and set.

Copy from the bundled MIT components: `popover-clean` for anything that opens (it places itself, flips, closes on Escape and gives focus back), `select-clean` for a list with typing ahead, `form-field-clean` for label, hint and error, `date-picker-clean` for a calendar grid. Don't write another popover.

## Skeleton: a field with suggestions

```tsx
"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { plural, Style, useControllable } from "@/kernel";
import { Popover } from "@/components/ui/popover-clean";

type Option = { id: string; label: string };

/** Best match first: the start of the label, then the start of a word, then anywhere */
export function rank(options: Option[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return options;
  const score = (o: Option) => {
    const l = o.label.toLowerCase();
    if (l.startsWith(q)) return 0;
    if (l.split(/[\s/._-]+/).some((w) => w.startsWith(q))) return 1;
    return l.includes(q) ? 2 : 3;
  };
  return options.map((o, i) => ({ o, i, s: score(o) })).filter((x) => x.s < 3).sort((a, b) => a.s - b.s || a.i - b.i).map((x) => x.o);
}

export function Suggest({ options, label, value: valueProp, onChange }: { options: Option[]; label: string; value?: string | null; onChange?: (id: string | null) => void }) {
  const uid = useId();
  const [value, setValue] = useControllable<string | null>(valueProp, null, onChange);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const found = useMemo(() => rank(options, query), [options, query]);
  const pick = (o: Option | undefined) => {
    if (!o) return;
    setValue(o.id);
    setQuery(o.label);
    setOpen(false);
  };
  function onKeyDown(e: KeyboardEvent) {
    // Enter that ends a Japanese or Chinese composition belongs to the keyboard, not to us
    if (e.nativeEvent.isComposing) return;
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (move) {
      e.preventDefault();
      setOpen(true);
      if (found.length) setAt((i) => (open ? (i + move + found.length) % found.length : 0));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      pick(found[at]);
    }
  }
  return (
    <div className="ds-suggest">
      <Style name="suggest">{css}</Style>
      <label htmlFor={uid}>{label}</label>
      {/* Focus stays in the field; the screen reader follows aria-activedescendant */}
      <input
        id={uid} role="combobox" autoComplete="off" aria-expanded={open} aria-controls={`${uid}-list`} aria-autocomplete="list" aria-activedescendant={open && found[at] ? `${uid}-${found[at].id}` : undefined}
        value={query} onChange={(e) => { setQuery(e.target.value); setOpen(true); setAt(0); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
      />
      <Popover open={open} onClose={() => setOpen(false)} focusOnOpen={false} role="presentation">
        <ul id={`${uid}-list`} role="listbox" aria-label={label}>
          {found.map((o, i) => (
            <li key={o.id} id={`${uid}-${o.id}`} role="option" aria-selected={o.id === value} data-at={i === at || undefined} onPointerMove={() => setAt(i)} onPointerDown={(e) => { e.preventDefault(); pick(o); }}>{o.label}</li>
          ))}
        </ul>
        {!found.length && <p>Nothing found for “{query}”</p>}
      </Popover>
      <span role="status">{open && query ? plural(found.length, "result") : ""}</span>
    </div>
  );
}
const css = `
.ds-suggest { position: relative; display: grid; gap: 6px; font: 400 13px/20px var(--ds-font); }
.ds-suggest input { height: 32px; padding: 0 10px; font: inherit; color: var(--ds-ink); background: var(--ds-surface); border: 1px solid var(--ds-border); border-radius: var(--ds-radius); }
.ds-suggest input:focus-visible { outline: none; border-color: var(--ds-border-strong); }
.ds-suggest ul { list-style: none; margin: 0; padding: 0; }
.ds-suggest li { padding: 4px 8px; border-radius: var(--ds-radius-sm); cursor: pointer; }
.ds-suggest [data-at] { background: var(--ds-subtle-strong); }
.ds-suggest [role="status"] { position: absolute; clip-path: inset(50%); }
`;
```

## Rules

- **Old results stay until new ones arrive.** An async list that empties on every key flickers and loses the place.
- **A field complains when people leave it**, not while they type. The message says how to fix it and disappears as soon as it is right.
- **Nothing is lost.** Drafts survive a reload, going back keeps every step, a failed save keeps the text.
- **Money is integer cents**, added first and rounded once. Dates without a time are calendar dates, not timestamps.
- **A stored secret is never shown again.** Its last four characters, Replace, and Remove.
- **The save bar appears when something changed**, names it, and has Discard.
- Everything that opens goes to the top layer through `Popover` or `Dialog`, so no card cuts it off.
- 16px text in fields on touch screens, or iOS zooms the page.

## Traps

- `click` on an option: the field loses focus first and closes the list. Use `pointerdown` with `preventDefault`.
- A shortcut that fires while someone types in another field.
- A placeholder as the only label.

## The 11 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 30 | [Combobox](../../specs/components/combobox.md) | 1 | L | `useControllable`, `useRoving`, `Announce` |
| 31 | [Command Menu](../../specs/components/command-menu.md) | 1 | L | `useRoving`, `useControllable`, `Announce` |
| 32 | [Model Picker](../../specs/components/model-picker.md) | 1 | L | `useControllable`, `useRoving`, `formatDuration`, `Fold` |
| 33 | [Chat Composer](../../specs/components/chat-composer.md) | 1 | XL | `useControllable`, `useRoving` |
| 64 | [Date Range Picker](../../specs/components/date-range-picker.md) | 2 | L | `useControllable`, `useRoving` |
| 65 | [Dropzone](../../specs/components/dropzone.md) | 2 | L | `formatDuration`, `formatPercent`, `StatusGlyph`, `useGlide`, `Announce` |
| 66 | [Stepper Form](../../specs/components/stepper-form.md) | 2 | L | `useSize`, `useControllable`, `prefersReducedMotion`, `Announce` |
| 112 | [Integration Settings](../../specs/components/integration-settings.md) | 3 | M | `useControllable`, `Fold` |
| 113 | [Prompt Library](../../specs/components/prompt-library.md) | 3 | L | `useControllable`, `useRoving` |
| 150 | [Integration Picker](../../specs/components/integration-picker.md) | 4 | M | `useRoving`, `useControllable` |
| 151 | [Billing Schedule](../../specs/components/billing-schedule.md) | 4 | L | `useControllable`, `formatCost` |
