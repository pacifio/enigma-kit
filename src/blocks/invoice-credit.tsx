"use client";

import { PrinterIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Announce, ChartError, cx, errorText, formatNumber, formatDay, formatRange, Hidden, plural, Style, useControllable, moneyIn, type Day, type DayRange } from "@/kernel";
import { Badge } from "@/components/ui/badge-clean";
import { Button } from "@/components/ui/button-clean";
import { Card } from "@/components/ui/card-clean";
import { Checkbox } from "@/components/ui/checkbox-clean";
import { AlertDialog } from "@/components/ui/dialog-clean";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";
import { TextField } from "@/components/ui/text-field-clean";

/*
 * Invoice & Credit Note – an invoice, and the note that takes some of it back.
 * Built for this kit from specs/blocks/invoice-credit.md.
 *
 * What was hard is the cent of tax. A credit note rounds its tax once per rate, like the invoice did. Three notes that
 * each round could come to a cent more or less than the invoice, so the one that takes the rest of a rate takes the
 * rest of its tax as well. Everything is counted in whole cents, and nothing here is ever more than what is left.
 */

export type Party = { name: string; /** Address, tax number, one per line */ lines: string[] };
export type InvoiceItem = {
  id: string;
  name: string;
  /** How it came to its amount: "18,420 calls at $0.0042" */
  detail?: string;
  /** Without tax, in the smallest unit of the currency: 125000 is $1,250. Below zero it is a discount */
  amount: number;
  /** In percent, with three digits at most: 20, 8.875 */
  tax: number;
  /** Lines with the same group stand under one heading */
  group?: string;
};
export type Invoice = { number: string; day: Day; due?: Day; period?: DayRange; from: Party; to: Party; lines: InvoiceItem[]; /** At its foot: how to pay */ note?: ReactNode };
export type TaxShare = { rate: number; /** What it is charged on */ base: number; tax: number };
export type Totals = { net: number; taxes: TaxShare[]; total: number };
export type CreditNote = Totals & { lines: { id: string; amount: number }[] };
export type IssuedCredit = CreditNote & { number: string; day: Day };
/** By the id of the line. A line that isn't in it isn't credited */
export type CreditAmounts = Record<string, number>;
export type InvoiceView = "invoice" | "credit";

export type InvoiceCreditProps = {
  invoice: Invoice;
  /** Notes from before. What they took back can't be credited again */
  earlier?: IssuedCredit[];
  credits?: CreditAmounts;
  defaultCredits?: CreditAmounts;
  /** Only amounts that hold: what is half typed stays in its field */
  onCreditsChange?: (credits: CreditAmounts) => void;
  /** Books the note and says which number it got. Without it the invoice can only be read. Count it again on your server: `creditOf` is made for that */
  onIssue?: (note: CreditNote) => { number: string; day: Day } | Promise<{ number: string; day: Day }>;
  /** The note that was issued. It can't be changed. For another one, move it to `earlier` */
  issued?: IssuedCredit | null;
  defaultIssued?: IssuedCredit | null;
  onIssuedChange?: (issued: IssuedCredit | null) => void;
  view?: InvoiceView;
  defaultView?: InvoiceView;
  onViewChange?: (view: InvoiceView) => void;
  /** What issuing sets off, said before it happens */
  consequence?: string;
  currency?: string;
  /** Lines before "more". A print has all of them */
  max?: number;
  loading?: boolean;
  /** Why there is no invoice to show, as a sentence */
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/* ---------- Counting ---------- */

/** Rounded once, half a cent away from zero, and never through a float */
export function taxOn(net: number, rate: number): number {
  const exact = BigInt(net) * BigInt(Math.round(rate * 1000));
  const size = Number((2n * (exact < 0n ? -exact : exact) + 100_000n) / 200_000n);
  return exact < 0n && size ? -size : size;
}
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
/** Highest first */
const ratesOf = (lines: readonly { tax: number }[]) => [...new Set(lines.map((l) => l.tax))].sort((a, b) => b - a);

/** What an invoice comes to. Tax is rounded per rate and not per line */
export function totalsOf(lines: readonly Pick<InvoiceItem, "amount" | "tax">[]): Totals {
  const taxes = ratesOf(lines).map((rate) => { const base = sum(lines.filter((l) => l.tax === rate).map((l) => l.amount)); return { rate, base, tax: taxOn(base, rate) }; });
  const net = sum(lines.map((l) => l.amount));
  return { net, taxes, total: net + sum(taxes.map((t) => t.tax)) };
}

const creditedOf = (id: string, notes: readonly CreditNote[]) => sum(notes.flatMap((n) => n.lines.filter((l) => l.id === id).map((l) => l.amount)));
/** What can still be taken back of a line. Never more than the line */
export const leftOf = (line: Pick<InvoiceItem, "id" | "amount">, earlier: readonly CreditNote[] = []) => line.amount - creditedOf(line.id, earlier);

/** The note for these amounts. Each is held to what is left of its line, so this can be trusted with what a browser sent */
export function creditOf(lines: readonly InvoiceItem[], amounts: CreditAmounts, earlier: readonly CreditNote[] = []): CreditNote {
  const picked = lines.flatMap((l) => {
    const left = leftOf(l, earlier);
    const asked = Math.trunc(amounts[l.id] ?? 0) || 0;
    const amount = left < 0 ? Math.max(left, Math.min(0, asked)) : Math.min(left, Math.max(0, asked));
    return amount ? [{ id: l.id, amount, tax: l.tax }] : [];
  });
  const whole = totalsOf(lines);
  const taxes = ratesOf(picked).map((rate): TaxShare => {
    const base = sum(picked.filter((p) => p.tax === rate).map((p) => p.amount));
    const of = whole.taxes.find((t) => t.rate === rate)!;
    const left = {
      base: of.base - sum(lines.filter((l) => l.tax === rate).map((l) => creditedOf(l.id, earlier))),
      tax: of.tax - sum(earlier.flatMap((n) => n.taxes.filter((t) => t.rate === rate).map((t) => t.tax))),
    };
    const own = taxOn(base, rate);
    // The last one takes the rest, and none before it can take more than there is
    const tax = base === left.base || (Math.abs(base) < Math.abs(left.base) && Math.abs(own) > Math.abs(left.tax)) ? left.tax : own;
    return { rate, base, tax };
  });
  const net = sum(picked.map((p) => p.amount));
  return { lines: picked.map(({ id, amount }) => ({ id, amount })), net, taxes, total: net + sum(taxes.map((t) => t.tax)) };
}

const percent = (rate: number) => `${formatNumber(rate, 3)}%`;
type Money = ReturnType<typeof moneyIn>;
/** −$41.60, with a real minus */
const signed = (money: Money, cents: number) => (cents < 0 ? `−${money.format(-cents)}` : money.format(cents));

/* ---------- The block ---------- */

export function InvoiceCredit({
  invoice, earlier = [], credits: creditsProp, defaultCredits = {}, onCreditsChange, onIssue, issued: issuedProp, defaultIssued = null, onIssuedChange, view: viewProp, defaultView = "invoice", onViewChange,
  consequence = "It can't be changed afterwards.", currency = "USD", max = 12, loading, error, onRetry, className,
}: InvoiceCreditProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const [credits, setCredits] = useControllable(creditsProp, defaultCredits, onCreditsChange);
  const [issued, setIssued] = useControllable<IssuedCredit | null>(issuedProp, defaultIssued, onIssuedChange);
  const [view, setView] = useControllable(viewProp, defaultView, onViewChange);
  const [switched, setSwitched] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState("");
  const [nothing, setNothing] = useState(false);
  const [all, setAll] = useState(false);
  const money = useMemo(() => moneyIn(currency), [currency]);

  const { lines } = invoice;
  const whole = useMemo(() => totalsOf(lines), [lines]);
  const draft = useMemo(() => creditOf(lines, credits, earlier), [lines, credits, earlier]);
  const note = issued ?? draft;
  const notes = issued ? [...earlier, issued] : earlier;
  const left = whole.total - sum(earlier.map((n) => n.total));
  const open = lines.filter((l) => leftOf(l, earlier) !== 0);
  // Taking back a line and not its discount comes to more than the customer ever paid
  const over = !issued && draft.total > left;
  const both = !!onIssue || !!issued;
  const front = both ? view : "invoice";

  const toTab = useRef(false);
  useLayoutEffect(() => {
    if (toTab.current) root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    toTab.current = false;
  });
  const show = (next: InvoiceView) => { setSwitched(true); setView(next); };

  /* ---- Printing: the sheet in front, and nothing else of the page. Marked on the elements themselves, because the browser doesn't wait for a render ---- */
  const print = () => {
    root.current?.setAttribute("data-printing", "");
    window.print();
  };
  useEffect(() => {
    // Also with the browser's own command: then it is the first of these on the page
    const before = () => { if (!document.querySelector(".ds-invc[data-printing]") && document.querySelector(".ds-invc") === root.current) root.current?.setAttribute("data-printing", ""); root.current?.querySelector("[data-front]")?.classList.toggle("light", root.current.hasAttribute("data-printing")); };
    const after = () => { root.current?.removeAttribute("data-printing"); root.current?.querySelector(".ds-invc__sheet.light")?.classList.remove("light"); };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, []);

  const pick = (ids: string[], on: boolean) => {
    setNothing(false);
    setCredits((c) => { const next = { ...c }; for (const id of ids) if (on) next[id] ??= leftOf(lines.find((l) => l.id === id)!, earlier); else delete next[id]; return next; });
  };
  const picked = open.filter((l) => l.id in credits);
  function ask() {
    const wrong = root.current?.querySelector<HTMLElement>('input[aria-invalid="true"]');
    if (wrong) return wrong.focus();
    if (!draft.lines.length || over || draft.total <= 0) {
      setNothing(!draft.lines.length);
      return root.current?.querySelector<HTMLElement>('[data-front] input[type="checkbox"]')?.focus();
    }
    setFailed("");
    setAsking(true);
  }

  if (loading) {
    return (
      <div className={cx("ds-invc", className)} aria-busy="true">
        <Style name="invoice-credit">{css}</Style>
        <Loading label="Loading the invoice"><Card className="ds-invc__sheet"><Skeleton line="28px" height={18} width="28%" /><div className="ds-invc__parties">{[0, 1].map((i) => <div key={i}><Skeleton line="20px" height={10} width="40%" /><Skeleton line="20px" height={10} width="64%" /></div>)}</div>{[62, 48, 56].map((w) => <Skeleton key={w} line="32px" height={10} width={`${w}%`} />)}</Card></Loading>
      </div>
    );
  }
  if (error) return <div className={cx("ds-invc", className)}><Style name="invoice-credit">{css}</Style><ChartError text={error} onRetry={onRetry} /></div>;

  /** The lines, under their groups in the order they first come */
  const table = (what: InvoiceView, row: (l: InvoiceItem) => ReactNode, head: ReactNode, list: InvoiceItem[]) => {
    const groups = [...new Set(list.map((l) => l.group ?? ""))].sort((a, b) => Number(!!a) - Number(!!b));
    let n = 0;
    return (
      <>
        <table className="ds-invc__lines" aria-label={what === "invoice" ? "What was billed" : "What is credited"}>
          <thead><tr>{head}</tr></thead>
          {groups.map((g) => {
            const own = list.filter((l) => (l.group ?? "") === g);
            const rest = !all && n >= max;
            return (
              <tbody key={g}>
                {g && <tr data-rest={rest || undefined} className="ds-invc__group"><th colSpan={3} scope="rowgroup">{g}</th></tr>}
                {own.map((l) => <tr key={l.id} data-rest={(!all && n++ >= max) || undefined} data-off={(what === "credit" && !issued && !(l.id in credits)) || undefined}>{row(l)}</tr>)}
              </tbody>
            );
          })}
        </table>
        {!all && list.length > max && <Button size="sm" variant="ghost" className="ds-invc__more" onClick={() => setAll(true)}>{plural(list.length - max, "more line")}</Button>}
      </>
    );
  };
  const about = (l: InvoiceItem, more?: string) => <>{[l.detail, more].filter(Boolean).join(", ")}<span className="ds-invc__narrow">{l.detail || more ? ", " : ""}{l.tax ? `${percent(l.tax)} tax` : "no tax"}</span></>;
  const tax = (l: InvoiceItem) => <td className="ds-invc__tax">{l.tax ? percent(l.tax) : <><span aria-hidden="true">–</span><Hidden>no tax</Hidden></>}</td>;
  const totals = (t: Totals, label: string, after?: ReactNode) => (
    <dl className="ds-invc__totals">
      <div><dt>Net</dt><dd>{signed(money, t.net)}</dd></div>
      {t.taxes.filter((x) => x.rate).map((x) => <div key={x.rate}><dt>{percent(x.rate)} tax on {signed(money, x.base)}</dt><dd>{signed(money, x.tax)}</dd></div>)}
      <div data-sum=""><dt>{label}</dt><dd>{signed(money, t.total)}</dd></div>
      {after}
    </dl>
  );
  const sheet = (which: InvoiceView, children: ReactNode) => (
    <Card
      as="section" id={`${uid}-${which}`} role={both ? "tabpanel" : undefined} aria-label={which === "invoice" ? "Invoice" : "Credit note"} className="ds-invc__sheet"
      data-front={front === which || undefined} inert={front !== which} aria-hidden={front !== which || undefined}
    >{children}</Card>
  );
  const top = (title: string, number: string | undefined, facts: [string, ReactNode][], tag?: ReactNode) => (
    <>
      <header className="ds-invc__top">
        <h3>{title}{number && <span>{number}</span>}{tag}</h3>
        <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </header>
      <div className="ds-invc__parties">
        {([["From", invoice.from], ["To", invoice.to]] as const).map(([k, p]) => <div key={k}><p>{k}</p><address><b>{p.name}</b>{p.lines.map((l, i) => <span key={i}>{l}</span>)}</address></div>)}
      </div>
    </>
  );
  const printer = <Button size="md" variant="secondary" icon={<HugeiconsIcon icon={PrinterIcon} size={14} strokeWidth={1.8} />} onClick={print}>Print</Button>;
  const kept = lines.filter((l) => note.lines.some((n) => n.id === l.id));

  return (
    <div ref={root} className={cx("ds-invc", className)} role="group" aria-label={`Invoice ${invoice.number}`} data-switched={switched || undefined}>
      <Style name="invoice-credit">{css}</Style>
      {both && (
        <div className="ds-invc__tabs">
          <SegmentedControl<InvoiceView> kind="tabs" variant="tray" aria-label="Document" value={front} onChange={show} options={[{ value: "invoice", label: "Invoice", controls: `${uid}-invoice` }, { value: "credit", label: "Credit note", controls: `${uid}-credit` }]} />
        </div>
      )}
      <div className="ds-invc__stack" data-both={both || undefined}>
        {sheet("invoice", (
          <>
            {top("Invoice", invoice.number, [["Date", formatDay(invoice.day)], ...(invoice.due ? [["Due", formatDay(invoice.due)] as [string, ReactNode]] : []), ...(invoice.period ? [["For", formatRange(invoice.period)] as [string, ReactNode]] : [])])}
            {lines.length ? table("invoice", (l) => (
              <><td><span>{l.name}</span><small>{about(l)}</small></td>{tax(l)}<td className="ds-invc__sum">{signed(money, l.amount)}</td></>
            ), <><th scope="col">Item</th><th scope="col" className="ds-invc__tax">Tax</th><th scope="col" className="ds-invc__sum">Amount</th></>, lines) : <p className="ds-invc__none">There is nothing on this invoice yet.</p>}
            {totals(whole, "Total", notes.length > 0 && (
              <>
                {notes.map((n) => <div key={n.number}><dt>Credit note {n.number}, {formatDay(n.day)}</dt><dd>{signed(money, -n.total)}</dd></div>)}
                <div data-sum=""><dt>After credit</dt><dd>{signed(money, whole.total - sum(notes.map((n) => n.total)))}</dd></div>
              </>
            ))}
            {invoice.note && <p className="ds-invc__note">{invoice.note}</p>}
            <footer className="ds-invc__foot">{both && !issued && open.length > 0 && <Button variant="secondary" onClick={() => { toTab.current = true; show("credit"); }}>Credit this invoice</Button>}{printer}</footer>
          </>
        ))}
        {both && sheet("credit", (
          <>
            {top("Credit note", issued?.number, [...(issued ? [["Date", formatDay(issued.day)] as [string, ReactNode]] : []), ["For invoice", invoice.number], ["Of", formatDay(invoice.day)]], !issued && <Badge>Draft</Badge>)}
            {issued ? table("credit", (l) => (
              <><td><span>{l.name}</span><small>{about(l, `of ${signed(money, l.amount)}`)}</small></td>{tax(l)}<td className="ds-invc__sum">{signed(money, note.lines.find((n) => n.id === l.id)!.amount)}</td></>
            ), <><th scope="col">Item</th><th scope="col" className="ds-invc__tax">Tax</th><th scope="col" className="ds-invc__sum">Credit</th></>, kept) : !open.length ? <p className="ds-invc__none">{lines.length ? "Everything on this invoice has been credited already." : "There is nothing on this invoice to credit."}</p> : table("credit", (l) => {
              const most = leftOf(l, earlier);
              return (
                <>
                  <td>
                    <Checkbox
                      label={l.name} description={most ? about(l, `${most === l.amount ? "" : `${signed(money, most)} left `}of ${signed(money, l.amount)}`) : about(l, "credited already")}
                      checked={l.id in credits && most !== 0} disabled={!most} onChange={(e) => pick([l.id], e.target.checked)}
                    />
                  </td>
                  {tax(l)}
                  <td className="ds-invc__sum">{l.id in credits && most ? <Amount name={l.name} value={draft.lines.find((n) => n.id === l.id)?.amount ?? 0} most={most} money={money} onValue={(v) => { setNothing(false); setCredits((c) => ({ ...c, [l.id]: v })); }} /> : null}</td>
                </>
              );
            }, <><th scope="col"><Checkbox label="All lines" checked={picked.length === open.length} indeterminate={picked.length > 0 && picked.length < open.length} onChange={() => pick(open.map((l) => l.id), picked.length < open.length)} /></th><th scope="col" className="ds-invc__tax">Tax</th><th scope="col" className="ds-invc__sum">Credit</th></>, lines)}
            {(issued || open.length > 0) && totals(note, issued ? "Total credit" : draft.lines.length ? "Total credit" : "Nothing picked yet")}
            {(over || nothing) && <p className="ds-invc__wrong" role="alert">{over ? `That is more than the invoice. ${money.format(left)} ${earlier.length ? "are left" : "is all of it"}, so take back the discount as well, or less of a line.` : "Pick at least one line first."}</p>}
            <footer className="ds-invc__foot">
              {/* The same button before and after, so the focus comes back to it when the question is answered */}
              {issued || !open.length ? issued && printer : <Button onClick={ask}>Issue credit note</Button>}
            </footer>
          </>
        ))}
      </div>
      {onIssue && (
        <AlertDialog
          open={asking} onOpenChange={setAsking} title={`Issue a credit of ${money.format(draft.total)}?`} description={`${invoice.to.name} gets it back on ${plural(draft.lines.length, "line")} of ${invoice.number}. ${consequence}`} confirmLabel="Issue credit note" cancelLabel="Not yet"
          onConfirm={async () => {
            setFailed("");
            try {
              const { number, day } = await onIssue(draft);
              setIssued({ ...draft, number, day });
            } catch (e) {
              setFailed(errorText(e, "It wasn't issued. Nothing was booked. Try again."));
              throw e;
            }
          }}
        >
          <Back then={() => { if (document.activeElement === document.body) root.current?.querySelector<HTMLElement>("[data-front] .ds-invc__foot button")?.focus(); }} />
          {failed && <p className="ds-invc__wrong" role="alert">{failed}</p>}
        </AlertDialog>
      )}
      <Announce>{issued ? `Credit note ${issued.number} is issued, ${money.format(issued.total)}` : draft.lines.length ? `Credit of ${money.format(draft.total)} for ${plural(draft.lines.length, "line")}` : ""}</Announce>
    </div>
  );
}

/** Calls once its dialog is off the page: the button that opened it may be gone by then, and the focus with it */
// kernel?
function Back({ then }: { then: () => void }) {
  const latest = useRef(then);
  latest.current = then;
  useEffect(() => () => latest.current(), []);
  return null;
}

/** Judged when it is left, right again as soon as it is right. A discount is typed without its minus */
function Amount({ name, value, most, money, onValue }: { name: string; value: number; most: number; money: Money; onValue: (cents: number) => void }) {
  const [typed, setTyped] = useState<{ text: string; judged: boolean } | null>(null);
  const before = useRef(value);
  const sign = most < 0 ? -1 : 1;
  const wrongIn = (text: string) => {
    const got = money.read(text);
    return got === null ? "Type an amount, like 41.60" : got > most * sign ? `At most ${money.format(most * sign)}` : got === 0 ? "More than 0, or untick the line" : "";
  };
  const wrong = typed ? wrongIn(typed.text) : "";
  const judge = () => {
    if (!wrong) before.current = value;
    setTyped((t) => (t && wrongIn(t.text) ? { ...t, judged: true } : null));
  };
  return (
    <TextField
      size="sm" className="ds-invc__amount" aria-label={`Credit for ${name}`} inputMode="decimal" autoComplete="off" prefix={`${sign < 0 ? "−" : ""}${money.symbol}`} value={typed?.text ?? money.plain(value * sign)} error={typed?.judged && wrong ? wrong : undefined}
      onFocus={() => { if (!typed) before.current = value; }} onBlur={judge}
      onChange={(e) => {
        const text = e.target.value;
        const bad = wrongIn(text);
        setTyped({ text, judged: !!bad && !!typed?.judged });
        // While it is wrong, the total is the one from before, and not that of half a number
        onValue(bad ? before.current : money.read(text)! * sign);
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") { e.preventDefault(); judge(); } else if (e.key === "Escape" && typed) { e.preventDefault(); e.stopPropagation(); setTyped(null); onValue(before.current); }
      }}
    />
  );
}

const css = `
.ds-invc { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-invc :is(h3, p, dl, dd, ul) { margin: 0; }
.ds-invc__tabs { display: flex; justify-content: center; margin-bottom: 12px; }
.ds-invc__stack { position: relative; }
.ds-invc__stack[data-both] { padding-top: 10px; }
.ds-invc .ds-invc__sheet.ds-invc__sheet { gap: 0; padding: 28px 32px; background: var(--ds-surface); color: var(--ds-ink); }
.ds-invc__stack[data-both] > .ds-invc__sheet[data-front] { z-index: 1; }
/* The other one lies behind, and only its top edge looks out */
.ds-invc .ds-invc__stack > .ds-invc__sheet:not([data-front]) { position: absolute; inset: 0 14px auto; height: 48px; padding-block: 0; overflow: hidden; }
.ds-invc .ds-invc__stack > .ds-invc__sheet:not([data-front]) > * { visibility: hidden; }
.ds-invc[data-switched] .ds-invc__sheet[data-front] { animation: ds-invc-front var(--ds-dur-4) var(--ds-ease); }
@keyframes ds-invc-front { from { transform: translateY(-10px) scale(0.98); } }
.ds-invc__top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px 24px; }
.ds-invc__top h3 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; min-width: 0; font-size: 20px; line-height: 28px; font-weight: 500; }
.ds-invc__top h3 > span:not([class]) { font-size: 13px; line-height: 20px; font-weight: 400; color: var(--ds-muted); }
.ds-invc__top h3 > [class] { align-self: center; }
.ds-invc__top dl { flex: none; display: grid; }
.ds-invc__top dl > div { display: flex; justify-content: space-between; gap: 16px; }
.ds-invc dt { min-width: 0; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-invc dd { text-align: end; font-variant-numeric: tabular-nums; }
.ds-invc__parties { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 24px; margin-block: 24px; overflow-wrap: anywhere; }
.ds-invc__parties p { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-invc__parties address { display: grid; margin-top: 4px; font-style: normal; color: var(--ds-muted); }
.ds-invc__parties b { font-weight: 500; color: var(--ds-ink); }
.ds-invc__lines { width: 100%; border-collapse: collapse; table-layout: fixed; }
.ds-invc__lines :is(th, td) { padding: 8px 0; vertical-align: top; text-align: start; font-weight: 400; border-top: 0.5px solid var(--ds-border); overflow-wrap: anywhere; }
.ds-invc__lines thead th { padding-block: 6px; border-top: 0; font-size: 12px; line-height: 16px; color: var(--ds-muted); vertical-align: bottom; }
.ds-invc__lines tr > * + * { padding-inline-start: 16px; }
.ds-invc__group th { padding-top: 16px; font-weight: 500; }
.ds-invc__group th { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-invc__lines td > span { display: block; }
.ds-invc__lines small { display: block; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-invc__lines .ds-invc__tax { width: 64px; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-invc__lines .ds-invc__sum { width: 148px; box-sizing: border-box; text-align: end; font-variant-numeric: tabular-nums; }
.ds-invc__lines [data-rest] { display: none; }
.ds-invc__lines td:has(> .ds-invc__amount) { padding-block: 5px; }
.ds-invc .ds-invc__amount input { width: 100%; min-width: 0; text-align: end; }
.ds-invc__narrow { display: none; }
.ds-invc .ds-invc__more { align-self: flex-start; margin: 4px 0 4px -8px; }
.ds-invc .ds-invc__totals { display: grid; gap: 4px; width: min(100%, 320px); margin: 16px 0 0 auto; }
.ds-invc__totals > div { display: flex; justify-content: space-between; gap: 16px; }
.ds-invc__totals [data-sum] { margin-top: 4px; padding-top: 8px; border-top: 0.5px solid var(--ds-border-strong); font-size: 15px; font-weight: 500; }
.ds-invc__totals [data-sum] dt { color: var(--ds-ink); }
.ds-invc__none { padding-block: 12px; color: var(--ds-muted); }
.ds-invc__note { padding-top: 20px; font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-invc .ds-invc__wrong { color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-invc .ds-invc__sheet > .ds-invc__wrong { width: min(100%, 320px); margin: 8px 0 0 auto; font-size: 12px; line-height: 16px; }
.ds-invc__foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 20px; }
@container (max-width: 520px) {
  .ds-invc .ds-invc__sheet.ds-invc__sheet { padding: 20px 16px; }
  .ds-invc .ds-invc__stack > .ds-invc__sheet:not([data-front]) { inset-inline: 8px; padding-block: 0; }
  .ds-invc__top { flex-direction: column; }
  .ds-invc__top dl > div { justify-content: flex-start; }
  .ds-invc__top dl dt { min-width: 84px; }
  .ds-invc__narrow { display: inline; }
  .ds-invc__lines .ds-invc__sum { width: 116px; }
  .ds-invc__lines tr > * + * { padding-inline-start: 10px; }
  /* The column stays, without a width, so that the headings of the groups still span three */
  .ds-invc__lines tr > .ds-invc__tax { width: 0; padding-inline: 0; overflow: hidden; visibility: hidden; }
}
@media (prefers-reduced-motion: reduce) { .ds-invc[data-switched] .ds-invc__sheet[data-front] { animation: none; } }
@media print {
  /* What is neither the sheet, nor in it, nor around it, is gone. What is around it is only a way through */
  body:has(.ds-invc[data-printing]) :not(:has(.ds-invc[data-printing]), .ds-invc[data-printing], .ds-invc[data-printing] > .ds-invc__stack, .ds-invc[data-printing] .ds-invc__sheet[data-front], .ds-invc[data-printing] .ds-invc__sheet[data-front] *) { display: none !important; }
  :is(html, body, body *):has(.ds-invc[data-printing]), .ds-invc[data-printing], .ds-invc[data-printing] > .ds-invc__stack { display: block !important; position: static !important; width: auto !important; max-width: none !important; min-height: 0 !important; height: auto !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; transform: none !important; background: none !important; box-shadow: none !important; container-type: normal !important; }
  .ds-invc[data-printing] .ds-invc__sheet.ds-invc__sheet[data-front] { padding: 0; box-shadow: none; animation: none; background: none; page: ds-invoice; }
  .ds-invc[data-printing] .ds-invc__sheet[data-front] .ds-invc__lines tr[data-rest] { display: table-row; }
  .ds-invc[data-printing] .ds-invc__sheet[data-front] :is(.ds-invc__foot, .ds-invc__more, .ds-invc__wrong, tr[data-off], input[type="checkbox"], input[type="checkbox"] + *) { display: none !important; }
  /* A draft: only what is picked, and its fields as if they were text */
  .ds-invc[data-printing] .ds-invc__sheet[data-front] .ds-invc__lines tbody:not(:has(> tr:not([data-off], .ds-invc__group))) { display: none; }
  .ds-invc[data-printing] .ds-invc__sheet[data-front] :is(.ds-invc__amount, .ds-invc__amount *) { padding: 0; box-shadow: none; border-color: transparent; outline: none; background: none; }
  .ds-invc[data-printing] .ds-invc__sheet[data-front] .ds-invc__top h3 > [class] { color: var(--ds-ink); }
  .ds-invc__lines tr, .ds-invc__totals, .ds-invc__note { break-inside: avoid; }
}
@page ds-invoice { margin: 16mm; }
`;
