"use client";

import { Add01Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useLayoutEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { addDays, allot, Announce, Chevron, countDays, cx, Fold, formatNumber, formatDay, formatRange, monthOf, plural, shiftMonth, Style, useAction, useControllable, moneyIn, type Day } from "@/kernel";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { DatePicker } from "./date-picker-clean";
import { DropdownMenu } from "./dropdown-menu-clean";
import { IconButton } from "./icon-button-clean";
import { NumberInput } from "./number-input-clean";
import { Select } from "./select-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { Switch } from "./switch-clean";
import { TextField } from "./text-field-clean";

/*
 * Billing Schedule – one phase of a contract: products, how often they are billed, and every invoice that comes of it.
 * Built for this kit from specs/components/billing-schedule.md.
 *
 * What was hard is the cent. An invoice is added up as exact fractions, also for 17 of 31 days, and rounded once at
 * the end. The lines a customer reads are then handed out so that they add up to what is printed below them. Nothing
 * that is worked out is stored: the phase is what was typed, `invoicesOf` says the rest, here and on your server.
 */

export type Repeat = "once" | "month" | "quarter" | "year";
export type BillingItem = {
  id: string;
  name: string;
  /** For one of them and one period, in the smallest unit of the currency: 3333 is $33.33 */
  price: number;
  quantity: number;
  repeat: Repeat;
  /** At the start of each period, or once it is over */
  billed: "start" | "end";
};
export type BillingPhase = {
  name: string;
  start: Day;
  months: number;
  /** Invoices on the first of the month. A period that is cut off is charged by the day */
  firstOfMonth: boolean;
  items: BillingItem[];
  /** Percent off every invoice, with two digits at most: 12.5 */
  discount: number;
  /** What all invoices come to at least, in the smallest unit. 0 is none */
  minimum: number;
};
export type CatalogItem = Pick<BillingItem, "id" | "name" | "price" | "repeat"> & Partial<Pick<BillingItem, "billed">>;

export type BillingScheduleProps = {
  value?: BillingPhase;
  defaultValue?: BillingPhase;
  /** After every change. Only values that hold: a half-typed price stays in its field */
  onChange?: (phase: BillingPhase) => void;
  /** What "Add product" offers */
  catalog?: CatalogItem[];
  /** "EUR". Two currencies in one phase don't add up, so there is one */
  currency?: string;
  /** Return a promise and the button waits for it. Reject, and your words show next to it */
  onSave?: (phase: BillingPhase) => unknown;
  saveLabel?: string;
  title?: string;
  loading?: boolean;
  className?: string;
};

/* ---------- Counting ---------- */

const MONTHS: Record<Exclude<Repeat, "once">, number> = { month: 1, quarter: 3, year: 12 };
/** The first day that doesn't belong to the phase any more */
const stopOf = (p: Pick<BillingPhase, "start" | "months">) => shiftMonth(p.start, p.months);
/** Days from one day up to the other, which doesn't count */
const between = (from: Day, to: Day) => countDays({ start: from, end: to }) - 1;

export type BillingPeriod = { from: Day; /** The day after its last one */ to: Day; days: number; /** Days of the whole period. More than `days` when the phase cuts it off */ of: number };
/** The periods an item is charged for. The ones that the phase cuts off know by how much */
export function periodsOf(item: Pick<BillingItem, "repeat">, phase: Pick<BillingPhase, "start" | "months" | "firstOfMonth">): BillingPeriod[] {
  const { start, firstOfMonth } = phase;
  const stop = stopOf(phase);
  if (item.repeat === "once") return [{ from: start, to: stop, days: 1, of: 1 }];
  const step = MONTHS[item.repeat];
  const anchor = firstOfMonth ? monthOf(start) : start;
  const out: BillingPeriod[] = [];
  // Always counted from the anchor: from Jan 31 over Feb 28 on to Mar 31, not to Mar 28
  for (let k = 0; ; k++) {
    const a = shiftMonth(anchor, k * step);
    const b = shiftMonth(anchor, (k + 1) * step);
    if (a >= stop) return out;
    const from = a < start ? start : a;
    const to = b > stop ? stop : b;
    out.push({ from, to, days: between(from, to), of: between(a, b) });
  }
}

/** Numbers that never lose anything: 17 of 31 days of $33.33 */
type Exact = readonly [over: bigint, under: bigint];
const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a);
const plus = ([a, b]: Exact, [c, d]: Exact): Exact => {
  const [n, m] = [a * d + c * b, b * d];
  const g = gcd(n, m) || 1n;
  return [n / g, m / g];
};
/** Half a cent goes up. Nothing here is negative */
const round = ([a, b]: Exact) => Number((2n * a + b) / (2n * b));

export type InvoiceLine = { item: BillingItem; cents: number; /** Set when only a part of the period is charged */ part?: { days: number; of: number } };
export type Invoice = {
  day: Day;
  /** They add up to total + discount - topUp */
  lines: InvoiceLine[];
  discount: number;
  /** What was missing to the minimum, on the last one */
  topUp: number;
  total: number;
};
/** Every invoice of the phase by its day. Added up exactly and rounded once, at the end of each */
export function invoicesOf(phase: BillingPhase): Invoice[] {
  const byDay = new Map<Day, { item: BillingItem; exact: Exact; period: BillingPeriod }[]>();
  for (const item of phase.items) {
    for (const period of periodsOf(item, phase)) {
      const day = item.billed === "start" ? period.from : period.to;
      const list = byDay.get(day) ?? [];
      list.push({ item, period, exact: [BigInt(item.price) * BigInt(item.quantity) * BigInt(period.days), BigInt(period.of)] });
      byDay.set(day, list);
    }
  }
  const off = BigInt(Math.round(phase.discount * 100));
  const invoices = [...byDay].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, list]): Invoice => {
    const sum = list.reduce<Exact>((s, l) => plus(s, l.exact), [0n, 1n]);
    const before = round(sum);
    const total = round([sum[0] * (10_000n - off), sum[1] * 10_000n]);
    const cents = allot(list.map((l) => Number(l.exact[0]) / Number(l.exact[1])), before);
    return { day, total, discount: before - total, topUp: 0, lines: list.map((l, i) => ({ item: l.item, cents: cents[i], ...(l.period.days < l.period.of ? { part: { days: l.period.days, of: l.period.of } } : {}) })) };
  });
  const missing = phase.minimum - invoices.reduce((s, i) => s + i.total, 0);
  if (invoices.length && missing > 0) {
    // Only at the end is it known what is missing
    const stop = stopOf(phase);
    if (invoices[invoices.length - 1].day !== stop) invoices.push({ day: stop, lines: [], discount: 0, topUp: 0, total: 0 });
    const last = invoices[invoices.length - 1];
    last.topUp = missing;
    last.total += missing;
  }
  return invoices;
}

/** Invoices in a row that are the same but for their day */
export function sameInvoices(invoices: Invoice[]): Invoice[][] {
  const look = (i: Invoice) => JSON.stringify([i.total, i.discount, i.topUp, i.lines.map((l) => [l.item.id, l.cents, l.part])]);
  const out: Invoice[][] = [];
  for (const i of invoices) {
    const last = out[out.length - 1];
    if (last && look(last[0]) === look(i)) last.push(i);
    else out.push([i]);
  }
  return out;
}

/* ---------- Writing and reading money ---------- */

type Money = ReturnType<typeof moneyIn>;

/** The whole phase in sentences a customer could check */
export function phaseInWords(phase: BillingPhase, invoices: Invoice[], money: Pick<Money, "format">): string {
  if (!invoices.length) return "";
  const time = formatRange({ start: phase.start, end: addDays(stopOf(phase), -1) });
  const all = `${phase.name.trim() || "This phase"}, ${time}, costs ${money.format(invoices.reduce((s, i) => s + i.total, 0))}`;
  const [first, ...rest] = invoices;
  if (!rest.length) return `${all}, in one invoice on ${formatDay(first.day)}.`;
  const totals = rest.map((i) => i.total);
  const [low, high] = [Math.min(...totals), Math.max(...totals)];
  const last = formatDay(rest[rest.length - 1].day);
  const then = rest.length === 1 ? `The second is ${money.format(low)} on ${last}`
    : low === high ? `The ${rest.length} after it are ${money.format(low)} each, up to ${last}`
    : `The ${rest.length} after it are between ${money.format(low)} and ${money.format(high)}, up to ${last}`;
  return `${all} in ${invoices.length} invoices. The first is ${money.format(first.total)} on ${formatDay(first.day)}. ${then}.`;
}

/* ---------- The form ---------- */

const REPEATS = [{ value: "once", label: "Once" }, { value: "month", label: "Monthly" }, { value: "quarter", label: "Quarterly" }, { value: "year", label: "Yearly" }];
const BILLED = [{ value: "start", label: "At the start" }, { value: "end", label: "At the end" }];
const LENGTHS = [1, 3, 6, 12, 24, 36];
/** Kinds of invoices shown at once */
const FEW = 5;
const NOTHING: BillingPhase = { name: "", start: "2027-01-01", months: 12, firstOfMonth: false, items: [], discount: 0, minimum: 0 };

const toDate = (d: Day) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8)));
const toDay = (d: Date): Day => [String(d.getFullYear()).padStart(4, "0"), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");

/** 0 to 100 with two digits, or null */
export function readPercent(text: string): number | null {
  const t = text.replace(/[%\s]/g, "").replace(",", ".");
  if (!t) return 0;
  return /^\d{1,3}(\.\d{0,2})?$/.test(t) && Number(t) <= 100 ? Number(t) : null;
}

export function BillingSchedule({ value, defaultValue = NOTHING, onChange, catalog = [], currency = "USD", onSave, saveLabel = "Save schedule", title = "Billing schedule", loading, className }: BillingScheduleProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [phase, setPhase] = useControllable(value, defaultValue, onChange);
  const money = useMemo(() => moneyIn(currency), [currency]);
  const invoices = useMemo(() => invoicesOf(phase), [phase]);
  const kinds = useMemo(() => sameInvoices(invoices), [invoices]);
  const { busy, error, run, clearError } = useAction(root, heading);
  const [saved, setSaved] = useState(false);
  const [all, setAll] = useState(false);
  const [folded, setFolded] = useState<Record<string, boolean>>({});

  function edit(next: Partial<BillingPhase>) {
    clearError();
    setSaved(false);
    setPhase((p) => ({ ...p, ...next }));
  }
  const editItem = (id: string, next: Partial<BillingItem>) => edit({ items: phase.items.map((i) => (i.id === id ? { ...i, ...next } : i)) });

  /* ---- What is being typed. It is judged when somebody leaves the field, and stops being wrong as soon as it is right ---- */

  const [typed, setTyped] = useState<Record<string, { text: string; ok: boolean; judged: boolean }>>({});
  const [noItems, setNoItems] = useState(false);
  const goal = useRef<string | null>(null);
  useLayoutEffect(() => {
    const to = goal.current;
    goal.current = null;
    if (to) root.current?.querySelector<HTMLElement>(to)?.focus();
  });
  function field<T>(key: string, shown: string, read: (text: string) => T | null, apply: (value: T) => void, wrong: string) {
    const mine = typed[key];
    const drop = () => setTyped(({ [key]: _, ...rest }) => rest);
    const judge = () => {
      if (!mine) return;
      if (mine.ok) drop();
      else setTyped((t) => ({ ...t, [key]: { ...t[key], judged: true } }));
    };
    return {
      value: mine?.text ?? shown,
      error: mine?.judged ? wrong : undefined,
      autoComplete: "off",
      onChange: (e: { target: { value: string } }) => {
        const text = e.target.value;
        const got = read(text);
        setTyped((t) => ({ ...t, [key]: { text, ok: got !== null, judged: got === null && !!t[key]?.judged } }));
        if (got !== null) apply(got);
      },
      onBlur: judge,
      // Enter confirms a field. It doesn't send the whole phase
      onKeyDown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); judge(); } },
    };
  }
  const wrongs = Object.values(typed).filter((t) => t.judged).length;
  const named = (t: string) => (t.trim() ? t : null);

  function save() {
    if (!onSave || busy) return;
    // A name that was never touched is empty and wrong as well
    const all = { ...(phase.name.trim() ? {} : { name: { text: "", ok: false, judged: false } }), ...typed };
    if (Object.values(all).some((t) => !t.ok)) {
      setTyped(Object.fromEntries(Object.entries(all).map(([k, t]) => [k, { ...t, judged: !t.ok }])));
      goal.current = 'input[aria-invalid="true"]';
      return setSaved(false);
    }
    if (!phase.items.length) {
      setNoItems(true);
      goal.current = "[data-add]";
      return;
    }
    void run("save", () => onSave(phase), { done: () => setSaved(true), fallback: "That wasn't saved. Everything is still here, try again." });
  }

  function add(c: CatalogItem) {
    let n = phase.items.length + 1;
    while (phase.items.some((i) => i.id === `${c.id}-${n}`)) n++;
    setNoItems(false);
    edit({ items: [...phase.items, { id: `${c.id}-${n}`, name: c.name, price: c.price, repeat: c.repeat, billed: c.billed ?? "start", quantity: 1 }] });
  }
  function remove(id: string) {
    const at = phase.items.findIndex((i) => i.id === id);
    const next = phase.items[at + 1] ?? phase.items[at - 1];
    goal.current = next ? `[data-remove="${CSS.escape(next.id)}"]` : catalog.length ? "[data-add]" : "h3";
    setTyped(({ [`${id}:price`]: _, ...rest }) => rest);
    edit({ items: phase.items.filter((i) => i.id !== id) });
  }

  const frame = (children: React.ReactNode) => (
    <Card as="section" className={cx("ds-bill", className)} aria-labelledby={`${uid}-t`}>
      <Style name="billing-schedule">{css}</Style>
      {children}
    </Card>
  );
  const top = <header><h3 id={`${uid}-t`} ref={heading} tabIndex={-1}>{title}</h3></header>;
  if (loading) {
    return frame(
      <Loading label="Loading the schedule">
        {top}
        <div className="ds-bill__what">{[72, 40, 56].map((w) => <div key={w}><Skeleton line height={10} width={w} /><Skeleton height={32} radius={7} style={{ marginTop: 6 }} /></div>)}</div>
        <div className="ds-bill__items"><Skeleton height={32} radius={7} /><Skeleton height={32} radius={7} style={{ marginTop: 8 }} /></div>
        <div className="ds-bill__sums"><Skeleton line height={11} width="88%" /><Skeleton line height={11} width="52%" /></div>
      </Loading>,
    );
  }

  const lengths = [...new Set([...LENGTHS, phase.months])].sort((a, b) => a - b);
  const total = invoices.reduce((s, i) => s + i.total, 0);
  const shown = all ? kinds : kinds.slice(0, kinds.length > FEW + 1 ? FEW : undefined);
  return frame(
    <div ref={root}>
      {top}
      <div className="ds-bill__what">
        <TextField label="Phase" placeholder="Build-out" {...field("name", phase.name, named, (name) => edit({ name }), "Give the phase a name. It is on every invoice.")} />
        <DatePicker label="Starts on" locale="en-US" value={toDate(phase.start)} onChange={(d) => edit({ start: toDay(d) })} />
        <Select label="Runs for" options={lengths.map((n) => ({ value: String(n), label: plural(n, "month") }))} value={String(phase.months)} onChange={(n) => edit({ months: Number(n) })} />
        <Switch label="Invoices on the first of the month" description="Months that are cut off are charged by the day" checked={phase.firstOfMonth} onChange={(e) => edit({ firstOfMonth: e.target.checked })} />
      </div>
      <div className="ds-bill__items">
        {phase.items.length > 0 && (
          <>
            <div className="ds-bill__cols" aria-hidden="true"><span>Product</span><span>Quantity</span><span>Price</span><span>Repeats</span><span>Billed</span></div>
            <ul aria-label="Products">
              {phase.items.map((i) => (
                <li key={i.id} role="group" aria-label={i.name}>
                  <span title={i.name}>{i.name}</span>
                  <NumberInput aria-label={`Quantity of ${i.name}`} locale="en-US" min={1} max={999_999} value={i.quantity} onValueChange={(n) => n !== null && editItem(i.id, { quantity: Math.round(n) })} />
                  <TextField aria-label={`Price of ${i.name}`} inputMode="decimal" prefix={money.symbol} {...field(`${i.id}:price`, money.plain(i.price), money.read, (price) => editItem(i.id, { price }), `Write it like ${money.plain(3333)}`)} />
                  <Select aria-label={`${i.name} repeats`} options={REPEATS} value={i.repeat} onChange={(r) => editItem(i.id, { repeat: r as Repeat })} />
                  <Select aria-label={`${i.name} is billed`} options={BILLED} value={i.billed} onChange={(b) => editItem(i.id, { billed: b as BillingItem["billed"] })} />
                  <IconButton size="sm" icon={Cancel01Icon} label={`Remove ${i.name}`} data-remove={i.id} onClick={() => remove(i.id)} />
                </li>
              ))}
            </ul>
          </>
        )}
        {catalog.length > 0 && (
          <DropdownMenu
            aria-label="Products to add" items={catalog.map((c) => ({ label: c.name, description: `${money.format(c.price)}, ${REPEATS.find((r) => r.value === c.repeat)?.label.toLowerCase()}`, onSelect: () => add(c) }))}
            trigger={({ triggerProps }) => <Button size="sm" variant="secondary" data-add="" aria-describedby={noItems ? `${uid}-none` : undefined} icon={<HugeiconsIcon icon={Add01Icon} size={14} strokeWidth={1.8} />} {...triggerProps}>Add product</Button>}
          />
        )}
        {noItems && <p className="ds-bill__wrong" id={`${uid}-none`} role="alert">Add a product first. Without one there is nothing to bill.</p>}
      </div>
      <div className="ds-bill__terms">
        <TextField label="Discount on every invoice" optional inputMode="decimal" suffix="%" placeholder="0" {...field("discount", phase.discount ? String(phase.discount) : "", readPercent, (discount) => edit({ discount }), "Write a number from 0 to 100, like 12.5")} />
        <TextField label="Minimum for the phase" optional inputMode="decimal" prefix={money.symbol} placeholder={money.plain(0)} hint="What is missing is on the last invoice" {...field("minimum", phase.minimum ? money.plain(phase.minimum) : "", (t) => (t.trim() ? money.read(t) : 0), (minimum) => edit({ minimum }), `Write it like ${money.plain(120_000)}`)} />
      </div>
      <div className="ds-bill__sums" role="group" aria-label="Invoices">
        {!invoices.length ? <p className="ds-bill__quiet">No products yet. Every invoice shows up here once there is one.</p> : (
          <>
            {wrongs > 0 && <p className="ds-bill__quiet">{plural(wrongs, "field")} can't be read. This counts with what was there before.</p>}
            <p>{phaseInWords(phase, invoices, money)}</p>
            <ul>
              {shown.map((same, k) => {
                const [i] = same;
                // The first, and an amount that no product explains
                const open = !(folded[i.day] ?? (k > 0 && !i.topUp));
                const n = same.length;
                return (
                  <li key={i.day}>
                    <button type="button" aria-expanded={open} aria-controls={`${uid}-${i.day}`} onClick={() => setFolded((f) => ({ ...f, [i.day]: open }))}>
                      <Chevron open={open} />
                      <span>{n > 1 ? formatRange({ start: i.day, end: same[n - 1].day }) : formatDay(i.day)}{n > 1 && <small>{n} invoices</small>}</span>
                      <b>{money.format(i.total)}{n > 1 && <small>each</small>}</b>
                    </button>
                    <Fold open={open} id={`${uid}-${i.day}`}>
                      <dl>
                        {i.lines.map((l) => <div key={l.item.id}><dt>{l.item.quantity > 1 && `${formatNumber(l.item.quantity)} × `}{l.item.name}{l.part && <small>{l.part.days} of {l.part.of} days</small>}</dt><dd>{money.format(l.cents)}</dd></div>)}
                        {i.discount > 0 && <div><dt>Discount of {phase.discount}%</dt><dd>−{money.format(i.discount)}</dd></div>}
                        {i.topUp > 0 && <div><dt>Up to the minimum of {money.format(phase.minimum)}</dt><dd>{money.format(i.topUp)}</dd></div>}
                      </dl>
                    </Fold>
                  </li>
                );
              })}
            </ul>
            {(shown.length < kinds.length || all) && <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? "Show fewer" : `${plural(kinds.slice(FEW).reduce((s, k) => s + k.length, 0), "more invoice")}`}</Button>}
          </>
        )}
      </div>
      {onSave && (
        <footer>
          {error && <p className="ds-bill__failed" role="alert">{error.text}</p>}
          <span>{saved && "Saved"}</span>
          <Button size="sm" loading={!!busy} onClick={save}>{saveLabel}</Button>
        </footer>
      )}
      {invoices.length > 0 && <Announce>{saved ? "Saved" : `${money.format(total)} in ${plural(invoices.length, "invoice")}`}</Announce>}
    </div>,
  );
}

const css = `
.ds-bill.ds-bill { container-type: inline-size; padding: 0; gap: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-bill :is(h3, p, ul, dl, dd) { margin: 0; padding: 0; }
.ds-bill ul { list-style: none; }
.ds-bill header { padding: 12px 16px 0; }
.ds-bill h3 { width: fit-content; max-width: 100%; font-size: 13px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; border-radius: var(--ds-radius-sm); outline: none; }
.ds-bill h3:focus-visible { box-shadow: 0 0 0 2px var(--ds-focus); }
.ds-bill small { font-size: 12px; line-height: 16px; font-weight: 400; color: var(--ds-muted); }
.ds-bill__what { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) minmax(0, 1fr); gap: 16px 12px; padding: 12px 16px 16px; }
.ds-bill__what > :nth-child(4) { grid-column: 1 / -1; }
.ds-bill__items { padding: 12px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-bill__cols, .ds-bill__items li { display: grid; grid-template-columns: minmax(0, 1fr) 92px 104px 112px 116px 24px; gap: 8px; }
.ds-bill__cols { padding-bottom: 6px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-bill__items ul { display: grid; gap: 8px; margin-bottom: 12px; }
.ds-bill__items li { align-items: start; }
.ds-bill__items li > span:first-child { margin-block: 6px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.ds-bill__items li > button { margin-top: 4px; }
.ds-bill .ds-bill__wrong { margin-top: 6px; font-size: 12px; line-height: 16px; color: var(--ds-danger); }
.ds-bill__terms { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; padding: 12px 16px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-bill__sums { padding: 14px 16px; border-top: 0.5px solid var(--ds-border); background: var(--ds-subtle); font-variant-numeric: tabular-nums; }
.ds-bill__sums:last-child { border-end-start-radius: var(--ds-radius-lg); border-end-end-radius: var(--ds-radius-lg); }
.ds-bill__sums p { overflow-wrap: anywhere; text-wrap: pretty; }
.ds-bill__sums .ds-bill__quiet { color: var(--ds-muted); }
.ds-bill__sums .ds-bill__quiet + p { margin-top: 6px; }
.ds-bill__sums > ul { margin: 10px 0 0; border-top: 0.5px solid var(--ds-border); }
.ds-bill__sums li { border-bottom: 0.5px solid var(--ds-border); }
.ds-bill__sums > ul:last-child { margin-bottom: -10px; }
.ds-bill__sums > ul:last-child > li:last-child { border-bottom: 0; }
.ds-bill__sums li > button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; min-height: 36px; padding: 6px 0; border-radius: var(--ds-radius-sm); cursor: pointer; }
.ds-bill__sums li > button > svg { color: var(--ds-muted); }
.ds-bill__sums li > button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-bill__sums li > button > span { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; }
.ds-bill__sums b { flex: none; font-weight: 500; }
.ds-bill__sums b > small { margin-inline-start: 4px; }
.ds-bill__sums dl { padding: 0 0 10px 20px; display: grid; gap: 4px; }
.ds-bill__sums dl > div { display: flex; align-items: baseline; gap: 12px; color: var(--ds-muted); }
.ds-bill__sums dt { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-bill__sums dt > small { margin-inline-start: 8px; white-space: nowrap; }
.ds-bill__sums > button { margin: 6px 0 0 -8px; }
.ds-bill footer { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 10px 12px 10px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-bill footer > span { flex: 1; color: var(--ds-muted); }
.ds-bill footer > .ds-bill__failed { flex: 1 1 100%; margin-inline-start: -4px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); overflow-wrap: anywhere; }
@container (max-width: 620px) {
  .ds-bill__what { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ds-bill__what > :first-child { grid-column: 1 / -1; }
  .ds-bill__cols { display: none; }
  .ds-bill__items ul { gap: 12px; }
  .ds-bill__items li { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .ds-bill__items li + li { padding-top: 12px; border-top: 0.5px solid var(--ds-border); }
  .ds-bill__items li > span:first-child { grid-area: 1 / 1 / 2 / 3; margin-block: 2px; margin-inline-end: 32px; }
  .ds-bill__items li > button:last-child { grid-area: 1 / 2 / 2 / 3; justify-self: end; margin: 0; margin-inline-end: -5px; }
}
@container (max-width: 420px) {
  .ds-bill__what { grid-template-columns: minmax(0, 1fr); }
  .ds-bill__terms { grid-template-columns: minmax(0, 1fr); }
}
`;
