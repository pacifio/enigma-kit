"use client";

import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Announce, cx, Hidden, StatusGlyph, Style, useAction, useControllable, useSize } from "@/kernel";
import { Button } from "./button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Stepper Form – a longer form in a few steps, one card, with everything kept until it is sent.
 * Built for this kit from specs/components/stepper-form.md.
 *
 * The values belong to the form, not to a step, and a step that was open stays in the page, so Back loses nothing,
 * not even a half-typed line. Which step is open is a value too: put it into the address, and reload and Back work.
 * What was hard is complaining at the right moment. A field is judged when it is left after a change, or on
 * Continue, never on the way back; and what only the server knows opens the step whose field it is about.
 */

/** Throw it in onSubmit to say which fields the server refused: new FieldErrors({ slug: "That address is taken" }) */
export class FieldErrors extends Error {
  constructor(readonly fields: Record<string, string>, message = "") {
    super(message);
    this.name = "FieldErrors";
  }
}

type Errors = Record<string, string | undefined>;
export type StepContext<V> = {
  values: V;
  /** Changes some of the values and keeps the others */
  setValues: (next: Partial<V> | ((values: V) => Partial<V>)) => void;
  /** Name, error and the moment it is left. Spread it on a TextField, or on whatever holds the control */
  field: (name: keyof V & string) => { name: string; error: string | undefined; onBlur: () => void };
  /** All of that and the value, for a field with text */
  text: (name: keyof V & string) => { name: string; error: string | undefined; onBlur: () => void; value: string; onChange: (e: { target: { value: string } }) => void };
  /** To a step that has been reached, such as from a summary */
  goTo: (stepId: string) => void;
};
export type FormStep<V> = {
  id: string;
  /** One or two words for the bar: "Team" */
  title: string;
  /** The step's own heading. Default: its title */
  heading?: ReactNode;
  description?: ReactNode;
  render: (context: StepContext<V>) => ReactNode;
  /** The fields on this step. An error the server has about one of them opens it */
  fields?: (keyof V & string)[];
  /** What is wrong with them, by name, and how to put it right. Runs on every change, so keep it quick */
  validate?: (values: V) => Errors;
};

export type StepperFormProps<V extends object> = {
  steps: FormStep<V>[];
  values?: V;
  defaultValues: V;
  /** Every change. Save it as a draft, and hand it back as defaultValues */
  onValuesChange?: (values: V) => void;
  /** The open step's id, from the address for example. One that can't be reached yet shows the first unfinished one */
  step?: string;
  defaultStep?: string;
  onStepChange?: (stepId: string) => void;
  /** Return a promise and the button waits for it. Throw FieldErrors, or an Error for everything else */
  onSubmit: (values: V) => void | Promise<unknown>;
  submitLabel?: string;
  /** Takes the place of the steps once it went through. Default: a check and "All set" */
  done?: ReactNode | ((values: V) => ReactNode);
  /** The draft is still on its way */
  loading?: boolean;
  "aria-label"?: string;
  className?: string;
};

export function StepperForm<V extends object>({ loading, ...props }: StepperFormProps<V>) {
  if (!loading && props.steps.length) return <Steps {...props} />;
  return (
    <div className={cx("ds-step", props.className)}>
      <Style name="stepper-form">{css}</Style>
      {loading ? (
        <Loading label="Loading your draft">
          <div className="ds-step__steps">{[0, 1, 2].map((i) => <span key={i} className="ds-step__step"><i className="ds-step__bar" /><Skeleton line={16} height={9} width={56} /></span>)}</div>
          <div className="ds-step__panel" data-open=""><Skeleton line width="40%" /><div className="ds-step__fields">{[0, 1].map((i) => <div key={i}><Skeleton line width={96} height={10} /><Skeleton height={32} radius={7} style={{ marginTop: 6 }} /></div>)}</div></div>
          <div className="ds-step__foot"><Skeleton width={80} height={28} radius={7} style={{ marginInlineStart: "auto" }} /></div>
        </Loading>
      ) : <p className="ds-step__empty">There is nothing to fill in.</p>}
    </div>
  );
}

/** Mounted once the draft is there, so it begins with the draft's values and not with the ones before */
function Steps<V extends object>({
  steps, values: valuesProp, defaultValues, onValuesChange, step: stepProp, defaultStep, onStepChange, onSubmit, submitLabel = "Finish", done, "aria-label": ariaLabel = "Setup", className,
}: Omit<StepperFormProps<V>, "loading">) {
  const uid = useId();
  const root = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [values, setAll] = useControllable(valuesProp, defaultValues, onValuesChange);
  const [wanted, setWanted] = useControllable(stepProp, defaultStep ?? steps[0]?.id ?? "", onStepChange);
  const [finished, setFinished] = useState(false);
  const { height } = useSize(inner);
  const { busy, error, run, clearError } = useAction(root, heading);

  /* What is wrong, and whether to say so yet */
  const [changed, setChanged] = useState<readonly string[]>([]);
  const [left, setLeft] = useState<readonly string[]>([]);
  const [tried, setTried] = useState<readonly string[]>([]);
  const [refused, setRefused] = useState<Errors>({});
  const problems = steps.map((s) => ({ ...s.validate?.(values), ...only(refused, s.fields ?? []) }));
  const broken = problems.map((p) => Object.values(p).some(Boolean));

  // Nobody lands behind a step that isn't finished, whatever the address says. That is settled when the step is asked
  // for: a field that turns right under someone's hands must not carry them off
  const free = broken.indexOf(true);
  const reachable = (id: string) => Math.min(Math.max(0, steps.findIndex((s) => s.id === id)), free < 0 ? steps.length - 1 : free);
  const [shown, setShown] = useState(() => ({ wanted, at: reachable(wanted) }));
  if (shown.wanted !== wanted) setShown({ wanted, at: reachable(wanted) });
  const at = Math.min(shown.wanted === wanted ? shown.at : reachable(wanted), steps.length - 1);
  const [seen, setSeen] = useState(at);
  if (at > seen) setSeen(at);
  const reach = free < 0 ? seen : Math.min(seen, free);
  const current = steps[at];
  /** Where the content comes in from */
  const [way, setWay] = useState<{ at: number; dir: "on" | "back" }>({ at, dir: "on" });
  if (way.at !== at) setWay({ at, dir: at > way.at ? "on" : "back" });

  // The focus moves only after something the person did here: never on load, never for another tab's Back
  const focus = useRef<"heading" | "wrong" | null>(null);
  useLayoutEffect(() => {
    if (!focus.current || busy) return;
    const wrong = focus.current === "wrong" && root.current?.querySelector<HTMLElement>('[data-open] [aria-invalid="true"]');
    focus.current = null;
    (wrong || heading.current)?.focus({ preventScroll: !wrong });
  });

  const setValues: StepContext<V>["setValues"] = (next) => {
    const patch = typeof next === "function" ? next(values) : next;
    const names = Object.keys(patch);
    setChanged((c) => [...new Set([...c, ...names])]);
    // What the server said was about the value before
    if (names.some((n) => refused[n])) setRefused((r) => ({ ...r, ...Object.fromEntries(names.map((n) => [n, undefined])) }));
    if (error) clearError();
    setAll((all) => ({ ...all, ...patch }));
  };
  function open(i: number, then: "heading" | "wrong" = "heading") {
    focus.current = then;
    if (error) clearError();
    // Asked for before, when it couldn't be reached yet
    if (steps[i].id === wanted) setShown({ wanted, at: i });
    else setWanted(steps[i].id);
  }
  function context(i: number): StepContext<V> {
    const field = (name: keyof V & string) => ({
      name,
      error: refused[name] ?? (tried.includes(steps[i].id) || (left.includes(name) && changed.includes(name)) ? problems[i][name] : undefined),
      onBlur: () => setLeft((l) => (l.includes(name) ? l : [...l, name])),
    });
    return {
      values, setValues, field,
      text: (name) => ({ ...field(name), value: String(values[name] ?? ""), onChange: (e) => setValues({ [name]: e.target.value } as Partial<V>) }),
      goTo: (id) => {
        const to = steps.findIndex((s) => s.id === id);
        if (to >= 0 && to <= reach) open(to);
      },
    };
  }

  function onContinue(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    // The last step answers for all of them: a value may have changed from outside
    const wrong = at === steps.length - 1 && free >= 0 ? free : broken[at] ? at : -1;
    if (wrong >= 0) {
      setTried((t) => [...t, steps[wrong].id]);
      return open(wrong, "wrong");
    }
    if (at < steps.length - 1) {
      setSeen((s) => Math.max(s, at + 1));
      return open(at + 1);
    }
    run("submit", async () => {
      try {
        await onSubmit(values);
      } catch (thrown) {
        if (!(thrown instanceof FieldErrors)) throw thrown;
        const to = steps.findIndex((s) => s.fields?.some((f) => thrown.fields[f]));
        // Nobody's field: then the words have to be said next to the button
        if (to < 0) throw new Error(thrown.message || Object.values(thrown.fields).join(" "));
        setRefused(thrown.fields);
        open(to, "wrong");
        return "refused";
      }
      focus.current = "heading";
      setFinished(true);
    }, { fallback: "That didn't work. Everything you entered is still here." });
  }

  const place = `Step ${at + 1} of ${steps.length}`;
  return (
    <form ref={root} className={cx("ds-step", className)} aria-label={ariaLabel} noValidate onSubmit={onContinue} data-many={steps.length > 5 || undefined}>
      <Style name="stepper-form">{css}</Style>
      {!finished && (
        <>
          <ol className="ds-step__steps" aria-label="Steps">
            {steps.map((s, i) => {
              const over = i < at || (i <= reach && i !== at && !broken[i]);
              const text = <><i className="ds-step__bar" aria-hidden="true" /><span className="ds-step__name" title={s.title}>{i < at && <HugeiconsIcon icon={Tick02Icon} size={12} strokeWidth={2} aria-hidden="true" />}<span>{s.title}</span>{over && <Hidden>, done</Hidden>}</span></>;
              return (
                <li key={s.id} className="ds-step__step" data-past={i <= at || undefined} aria-current={i === at ? "step" : undefined}>
                  {i !== at && i <= reach ? <button type="button" disabled={!!busy} onClick={() => open(i)}>{text}</button> : text}
                </li>
              );
            })}
          </ol>
          <p className="ds-step__place" aria-hidden="true">{place}{current.heading !== undefined && <b>{current.title}</b>}</p>
        </>
      )}
      <div className="ds-step__room" style={{ height: height || undefined }}>
        <div ref={inner} className="ds-step__inner">
          {finished ? (
            <div className="ds-step__done">
              {typeof done === "function" ? done(values) : (done ?? <><StatusGlyph status="done" size={24} /><p>All set</p></>)}
            </div>
          ) : steps.map((s, i) => i <= seen && (
            // Steps that were open stay, with whatever is in their fields
            <section key={s.id} className="ds-step__panel" data-open={i === at || undefined} data-dir={way.dir} hidden={i !== at} aria-labelledby={`${uid}-${s.id}`}>
              <h3 id={`${uid}-${s.id}`} ref={i === at ? heading : undefined} tabIndex={-1}>{s.heading ?? s.title}</h3>
              {s.description && <p className="ds-step__about">{s.description}</p>}
              <div className="ds-step__fields">{s.render(context(i))}</div>
            </section>
          ))}
          {finished && <h3 ref={heading} tabIndex={-1} className="ds-step__end"><Hidden>Done</Hidden></h3>}
        </div>
      </div>
      {!finished && (
        <div className="ds-step__foot">
          {error && <p role="alert">{error.text}</p>}
          {at > 0 && <Button variant="ghost" disabled={!!busy} onClick={() => open(at - 1)}>Back</Button>}
          <Button type="submit" loading={!!busy}>{at < steps.length - 1 ? "Continue" : submitLabel}</Button>
        </div>
      )}
      <Announce wait={300}>{finished ? "Done" : `${place}: ${current.title}`}</Announce>
    </form>
  );
}

const only = (errors: Errors, names: string[]): Errors => Object.fromEntries(names.filter((n) => errors[n]).map((n) => [n, errors[n]]));

const css = `
.ds-step { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-step p { margin: 0; }
.ds-step__steps { display: flex; gap: 4px; margin: 0; padding: 12px 16px 0; list-style: none; }
.ds-step__step { flex: 1 1 0; min-width: 0; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-step__step[aria-current] { color: var(--ds-ink); font-weight: 500; }
.ds-step__step > button { all: unset; box-sizing: border-box; display: block; width: 100%; border-radius: var(--ds-radius-sm); cursor: pointer; }
.ds-step__step > button:hover { color: var(--ds-ink); }
.ds-step__step > button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
/* The bar fills from where the step before ended */
.ds-step__bar { display: block; position: relative; height: 3px; margin-bottom: 8px; border-radius: 2px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-step__bar::after { content: ""; position: absolute; inset: 0; border-radius: inherit; background: var(--ds-accent); transform: scaleX(0); transform-origin: 0 50%; transition: transform var(--ds-dur-4) var(--ds-ease); }
.ds-step__bar:dir(rtl)::after { transform-origin: 100% 50%; }
[data-past] .ds-step__bar::after { transform: none; }
.ds-step__name { display: flex; align-items: center; gap: 4px; min-height: 16px; }
.ds-step__name > svg { flex: none; }
.ds-step__name > span:not([style]) { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-step__place { display: none; white-space: nowrap; gap: 8px; padding: 0 16px; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-step__place > b { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-ink); font-weight: 500; }

/* Only this part changes its height, so the buttons are never cut off on the way */
.ds-step__room { overflow: clip; overflow-clip-margin: 0; transition: height var(--ds-dur-4) var(--ds-ease); }
.ds-step__inner { display: flow-root; }
.ds-step__panel { padding: 20px 16px; }
.ds-step__panel[data-open] { animation: ds-step-on var(--ds-dur-4) var(--ds-ease); }
.ds-step__panel[data-open][data-dir="back"] { animation-name: ds-step-back; }
.ds-step h3 { width: fit-content; max-width: 100%; margin: 0; font-size: 15px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; border-radius: var(--ds-radius-sm); outline: none; }
.ds-step h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-step .ds-step__about { margin-top: 2px; color: var(--ds-muted); }
.ds-step__fields { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; margin-top: 16px; }
.ds-step__done { display: grid; justify-items: center; gap: 8px; padding: 32px 16px; text-align: center; font-weight: 500; animation: ds-step-in var(--ds-dur-4) ease; }
.ds-step__done > svg { animation: ds-step-pop var(--ds-dur-3) var(--ds-spring); }
.ds-step .ds-step__end { position: absolute; }
.ds-step__empty { padding: 24px 16px; text-align: center; color: var(--ds-muted); }
.ds-step__foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px; padding: 10px 12px; border-top: 0.5px solid var(--ds-border); }
.ds-step__foot > p { flex: 1 1 100%; margin-bottom: 4px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); overflow-wrap: anywhere; }
.ds-step__foot > button[type="button"] { margin-inline-end: auto; }

/* No room for the names under the bars: the open one alone, with its number */
.ds-step[data-many] .ds-step__name { position: absolute; width: 1px; height: 1px; min-height: 0; overflow: hidden; clip-path: inset(50%); }
.ds-step[data-many] .ds-step__step > button { padding-block: 10px; margin-block: -10px; }
.ds-step[data-many] .ds-step__place { display: flex; }
@container (max-width: 420px) {
  .ds-step__name { position: absolute; width: 1px; height: 1px; min-height: 0; overflow: hidden; clip-path: inset(50%); }
  .ds-step__step > button { padding-block: 10px; margin-block: -10px; }
  .ds-step__place { display: flex; }
}
@keyframes ds-step-on { from { opacity: 0; transform: translateX(16px); } }
@keyframes ds-step-back { from { opacity: 0; transform: translateX(-16px); } }
@keyframes ds-step-in { from { opacity: 0; } }
@keyframes ds-step-pop { from { transform: scale(0.86); } }
@media (prefers-reduced-motion: reduce) {
  .ds-step__room, .ds-step__bar::after { transition: none; }
  .ds-step__panel[data-open], .ds-step__done, .ds-step__done > svg { animation: none; }
}
`;
