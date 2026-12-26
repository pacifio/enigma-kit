"use client";

import { MinusSignIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { Announce, Chevron, cx, Fold, Hidden, Rolling, Style, toggled, useAction, useControllable, useSize, moneyIn } from "@/kernel";
import { Badge } from "@/components/ui/badge-clean";
import { Button } from "@/components/ui/button-clean";
import { Card } from "@/components/ui/card-clean";
import { EmptyState } from "@/components/ui/empty-state-clean";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";

/*
 * Pricing Plans – what each plan costs, what is charged today, and what is in it, line by line.
 * Built for this kit from specs/blocks/pricing-plans.md.
 *
 * What was hard is that a card is a column of its own, but is read across. Every line of a card stands in a row that
 * all cards share, so the buttons and the limits line up however long a name or a sentence gets, also while the
 * details fold open. The price per month is a way to compare; what is really charged stands right below it.
 */

export type BillingPeriod = "monthly" | "yearly";
export type Plan = {
  id: string;
  name: string;
  /** Who it is for, in a sentence */
  description?: string;
  /** What one month costs, in the smallest unit of the currency: 2900 is $29. null where it isn't sold by the month */
  monthly: number | null;
  /** What is charged for a whole year at once. null where it isn't sold by the year. Both null: the price is agreed on */
  yearly: number | null;
  /** Marks this plan. The reason is shown with it: "8 of 10 teams your size take this one" */
  recommended?: string;
  /** By the id of the line. A text is a limit ("20"), true and false are in and not in */
  values: Record<string, string | boolean>;
  /** On its button. "Choose Team", if left out */
  action?: string;
};
/** A line that all plans are compared by */
export type PlanLine = { id: string; label: string; /** Folded away at first */ detail?: boolean };

export type PricingPlansProps = {
  /** Up to four stand next to each other */
  plans: Plan[];
  lines: PlanLine[];
  period?: BillingPeriod;
  defaultPeriod?: BillingPeriod;
  onPeriodChange?: (period: BillingPeriod) => void;
  /** Go to the checkout. Return a promise and the button waits for it. Gets the period that is charged, which is the other one where a plan has only that */
  onChoose?: (planId: string, period: BillingPeriod) => void | Promise<unknown>;
  /** What this customer has now */
  current?: { plan: string; period: BillingPeriod };
  /** Ids of the plans whose details are open. Side by side they open together */
  open?: string[];
  defaultOpen?: string[];
  onOpenChange?: (ids: string[]) => void;
  currency?: string;
  title?: string;
  subtitle?: ReactNode;
  /** Below the cards: taxes, how to cancel */
  note?: ReactNode;
  loading?: boolean;
  className?: string;
};

export type PlanPrice = {
  /** What it is charged by */
  period: BillingPeriod;
  /** Taken from the card today, in the smallest unit */
  charged: number;
  perMonth: number;
  /** Twelve of these aren't exactly what is charged */
  rounded: boolean;
  /** Against twelve single months. 0 when a year isn't cheaper */
  saves: number;
};
/** What a plan costs when somebody asks for this period. null when there is no price to show */
export function priceOf(plan: Pick<Plan, "monthly" | "yearly">, wanted: BillingPeriod): PlanPrice | null {
  const period = plan[wanted] !== null ? wanted : wanted === "monthly" ? "yearly" : "monthly";
  const charged = plan[period];
  if (charged === null) return null;
  if (period === "monthly") return { period, charged, perMonth: charged, rounded: false, saves: 0 };
  return { period, charged, perMonth: Math.round(charged / 12), rounded: charged % 12 !== 0, saves: plan.monthly === null ? 0 : Math.max(0, plan.monthly * 12 - charged) };
}
/** The most any plan saves by the year, as whole percent, never rounded up */
export function bestSaving(plans: readonly Pick<Plan, "monthly" | "yearly">[]): number {
  return Math.max(0, ...plans.map((p) => (p.monthly && p.yearly !== null ? Math.floor(((p.monthly * 12 - p.yearly) * 100) / (p.monthly * 12)) : 0)));
}

/** Cards stand next to each other from here on. The styles say it again */
const SIDE_BY_SIDE = 640;

export function PricingPlans({ plans, lines, period: periodProp, defaultPeriod = "yearly", onPeriodChange, onChoose, current, open: openProp, defaultOpen = [], onOpenChange, currency = "USD", title = "Choose your plan", subtitle, note, loading, className }: PricingPlansProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [period, setPeriod] = useControllable(periodProp, defaultPeriod, onPeriodChange);
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const { busy, error, run } = useAction(root, heading);
  const { width } = useSize(root);
  const money = useMemo(() => moneyIn(currency), [currency]);
  /** Cents only where there are some */
  const short = (cents: number) => money.format(cents).replace(/\.0+$/, "");

  const saving = bestSaving(plans);
  const both = plans.some((p) => p.monthly !== null) && plans.some((p) => p.yearly !== null);
  const limits = lines.filter((l) => !l.detail);
  const details = lines.filter((l) => l.detail);
  const beside = width >= SIDE_BY_SIDE && plans.length > 1;
  const toggle = (id: string) => setOpen(!beside ? toggled(open, id) : open.includes(id) ? [] : plans.map((p) => p.id));

  const line = (l: PlanLine, plan: Plan) => {
    const value = plan.values[l.id] ?? false;
    if (typeof value === "string") return <span className="ds-plans__line"><span>{l.label}</span><b>{value}</b></span>;
    return <span className="ds-plans__line" data-out={!value || undefined}><HugeiconsIcon icon={value ? Tick02Icon : MinusSignIcon} size={16} strokeWidth={1.8} /><span>{!value && <Hidden>Not included: </Hidden>}{l.label}</span></span>;
  };

  return (
    <section ref={root} className={cx("ds-plans", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="pricing-plans">{css}</Style>
      <header className="ds-plans__head">
        <h2 ref={heading} tabIndex={-1}>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
        {both && !loading && (
          <SegmentedControl<BillingPeriod>
            aria-label="Billed" variant="tray" value={period} onChange={setPeriod}
            options={[{ value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly", badge: saving > 0 ? `Up to ${saving}% less` : undefined }]}
          />
        )}
      </header>
      {loading ? (
        <Loading className="ds-plans__cards" data-count={3} label="Loading the plans">
          {[0, 1, 2].map((i) => <Card key={i} className="ds-plans__bone"><Skeleton line="20px" height={11} width="34%" /><Skeleton line="20px" height={10} width="82%" /><Skeleton line="32px" height={24} width="46%" /><Skeleton height={32} radius={7} />{[60, 72, 48].map((w) => <Skeleton key={w} line="20px" height={10} width={`${w}%`} />)}</Card>)}
        </Loading>
      ) : !plans.length ? <Card><EmptyState bare icon={null} title="No plans to choose from" text="There is nothing on offer right now. What you have stays as it is." /></Card> : (
        <div className="ds-plans__cards" data-count={Math.min(5, plans.length)} style={{ "--rows": 5 + limits.length + (details.length ? 1 + details.length : 0) } as CSSProperties}>
          {plans.map((p) => {
            const price = priceOf(p, period);
            const mine = current?.plan === p.id;
            const same = mine && (!price || current.period === price.period);
            const shown = open.includes(p.id);
            const whole = !!price && price.perMonth % 100 === 0;
            const only = price && price.period !== period && both;
            const failed = error?.action === p.id ? error.text : undefined;
            return (
              <Card key={p.id} as="article" className="ds-plans__card" aria-label={p.name} data-marked={!!p.recommended || undefined}>
                <h3>{p.name}{p.recommended && <Badge>Recommended</Badge>}</h3>
                <div className="ds-plans__about">{p.description && <p>{p.description}</p>}{p.recommended && <p className="ds-plans__why">{p.recommended}</p>}</div>
                <p className="ds-plans__price">
                  {price ? (
                    <>
                      {price.rounded && <span>about</span>}
                      <Hidden>{short(price.perMonth)}</Hidden><b aria-hidden="true"><Rolling value={price.perMonth} format={(n) => (whole ? short(Math.round(n / 100) * 100) : money.format(Math.round(n)))} duration={420} /></b>
                      <span>per month</span>
                    </>
                  ) : <b>Custom</b>}
                </p>
                <p className="ds-plans__bill">
                  {!price ? "We agree on a price for what you need." : price.charged === 0 ? "Nothing to pay" : (
                    <>
                      <strong>{short(price.charged)} charged today</strong>
                      <span>Then every {price.period === "yearly" ? "year" : "month"}{only ? `, only sold by the ${price.period === "yearly" ? "year" : "month"}` : price.saves > 0 ? `. ${short(price.saves)} less than monthly` : ""}</span>
                    </>
                  )}
                </p>
                <div className="ds-plans__act">
                  {same ? <p>Your plan</p> : onChoose && (
                    <Button variant={p.recommended ? "primary" : "secondary"} size="lg" loading={busy === p.id} onClick={() => void run(p.id, () => onChoose(p.id, price?.period ?? period), { fallback: "The checkout didn't open. Nothing was charged. Try again." })}>
                      {mine && price ? `Switch to ${price.period} billing` : (p.action ?? `Choose ${p.name}`)}
                    </Button>
                  )}
                  {failed && <p className="ds-plans__error" role="alert">{failed}</p>}
                </div>
                <ul className="ds-plans__lines" style={{ gridRow: `span ${Math.max(1, limits.length)}` }}>{limits.map((l) => <li key={l.id}>{line(l, p)}</li>)}</ul>
                {details.length > 0 && (
                  <>
                    <div className="ds-plans__more"><Button size="sm" variant="ghost" icon={<Chevron open={shown} />} aria-expanded={shown} onClick={() => toggle(p.id)}>{shown ? "Fewer details" : "All details"}<Hidden> of {p.name}</Hidden></Button></div>
                    {/* Every line folds in its own row, so they stay level with those of the next card on the way too */}
                    <ul className="ds-plans__lines" inert={!shown} style={{ gridRow: `span ${details.length}` }}>{details.map((l) => <li key={l.id}><Fold open={shown}>{line(l, p)}</Fold></li>)}</ul>
                  </>
                )}
              </Card>
            );
          })}
        </div>
      )}
      {note && !loading && plans.length > 0 && <p className="ds-plans__note">{note}</p>}
      <Announce wait={300}>{`Prices for ${period} billing`}</Announce>
    </section>
  );
}

const css = `
.ds-plans { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-plans :is(h2, h3, p, ul) { margin: 0; }
.ds-plans__head { display: grid; justify-items: center; gap: 4px; margin-bottom: 20px; text-align: center; }
.ds-plans__head h2 { font-size: 20px; line-height: 28px; font-weight: 500; text-wrap: balance; border-radius: var(--ds-radius-sm); }
.ds-plans__head h2:focus { outline: none; }
.ds-plans__head h2:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-plans__head > p { max-width: 52ch; color: var(--ds-muted); text-wrap: balance; }
.ds-plans__head > :not(h2, p) { margin-top: 12px; }
.ds-plans__cards { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0 16px; }
.ds-plans .ds-plans__card.ds-plans__card { display: grid; grid-template-rows: subgrid; grid-row: span var(--rows); gap: 0; padding: 16px; margin-bottom: 16px; }
.ds-plans .ds-plans__bone { margin-bottom: 16px; }
/* The one that is marked, by its edge as well as by its words and its button */
.ds-plans .ds-plans__card[data-marked] { box-shadow: 0 0 0 1.5px var(--ds-primary), var(--ds-shadow-card); }
.ds-plans__card h3 { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; min-width: 0; align-self: start; font-size: 15px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; }
.ds-plans__about { display: grid; align-content: start; gap: 4px; padding-top: 4px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-plans__why { color: var(--ds-ink); }
.ds-plans__price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 6px; padding-top: 16px; color: var(--ds-muted); }
.ds-plans__price b { font-size: 28px; line-height: 36px; font-weight: 500; letter-spacing: -0.01em; color: var(--ds-ink); font-variant-numeric: tabular-nums; }
.ds-plans__bill { padding-top: 2px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-plans__bill strong { font-weight: 500; color: var(--ds-ink); }
.ds-plans__bill > span { display: block; font-size: 12px; line-height: 16px; }
.ds-plans__act { display: grid; align-content: start; gap: 6px; padding-block: 16px; }
.ds-plans__act > button { width: 100%; }
.ds-plans__act > p:first-child { display: grid; place-items: center; min-height: 32px; border-radius: var(--ds-radius-sm); background: var(--ds-subtle); font-weight: 500; }
.ds-plans__error { color: var(--ds-danger); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-plans__lines { display: grid; grid-template-rows: subgrid; padding: 0; list-style: none; }
.ds-plans__line { display: flex; align-items: flex-start; gap: 8px; padding-block: 6px; border-top: 0.5px solid var(--ds-border); }
.ds-plans__line > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-plans__line > span:first-child { color: var(--ds-muted); }
.ds-plans__line > b { flex: 0 1 auto; min-width: 0; font-weight: 500; text-align: end; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.ds-plans__line > svg { flex: none; margin-block: 2px; }
.ds-plans__line[data-out] { color: var(--ds-muted); }
.ds-plans__more { padding-top: 8px; border-top: 0.5px solid var(--ds-border); }
.ds-plans__more > button { margin-inline-start: -8px; }
.ds-plans__note { margin-top: 4px; text-align: center; text-wrap: balance; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
@container (min-width: 640px) {
  .ds-plans__cards[data-count="1"] { grid-template-columns: minmax(0, 360px); justify-content: center; }
  .ds-plans__cards:is([data-count="2"], [data-count="4"]) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ds-plans__cards:is([data-count="3"], [data-count="5"]) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (min-width: 1000px) { .ds-plans__cards[data-count="4"] { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
`;
