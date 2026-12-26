"use client";

import { useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type Ref } from "react";
import { Announce, ChartError, cx, Fold, StatusGlyph, Style, useAction } from "@/kernel";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { Combobox } from "./combobox";
import { AlertDialog } from "./dialog-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { Switch } from "./switch-clean";
import { TextField } from "./text-field-clean";

/*
 * Integration Settings – one connected service: on or off, its key, its address, its time zone.
 * Built for this kit from specs/components/integration-settings.md.
 *
 * What was hard is the key. A saved one is only known by its last four characters, more than that is cut off before
 * it is drawn. A new one is typed into a field that React never holds a copy of, goes out once with Save, and its
 * field is gone from the page as soon as that went through. Everything else is one draft: the bar at the bottom names
 * what is in it, and nobody leaves it behind by accident.
 */

export type IntegrationValues = {
  enabled: boolean;
  /** "https://shop.example.com", or empty */
  address: string;
  /** An IANA name: "Europe/Berlin" */
  timeZone: string;
};
export type SavedKey = {
  /** Its last four characters. Never send more than that to the browser */
  end: string;
  /** "Added Dec 3 by Mara Lind" */
  note?: string;
};
/** Only what is different. `key`: a new one, or null to remove it */
export type IntegrationChange = Partial<IntegrationValues> & { key?: string | null };
/** Ask it before you take the card away. True: nothing unsaved, or the person lets it go */
export type LeaveGuard = { leave: () => Promise<boolean> };

export type IntegrationSettingsProps = {
  /** The service: "Orders" */
  name: string;
  /** 20px, in front of the name */
  icon?: ReactNode;
  /** What the connection is for, in one line */
  description?: string;
  /** As it is saved. Hand in what your server says after a save */
  settings: IntegrationValues;
  savedKey?: SavedKey | null;
  /** Resolves once it is stored. Reject, and the draft stays with your words next to Save */
  onSave: (change: IntegrationChange) => unknown;
  /** Tries the values in the fields. Resolve to what came back in words, reject with what is wrong and what to do */
  onTest?: (change: IntegrationChange) => Promise<string>;
  /** What stops when it is switched off, in sentences */
  stops?: string[];
  /** Names of the zones to choose from. All the browser knows, if left out */
  timeZones?: string[];
  /** Where the key is found, under its field */
  keyHint?: string;
  /** Why this person can't change it, and who can */
  locked?: string;
  onDirtyChange?: (dirty: boolean) => void;
  loading?: boolean;
  /** The settings couldn't be loaded */
  error?: string;
  onRetry?: () => void;
  ref?: Ref<LeaveGuard>;
  className?: string;
};

/** The address as it is stored, or what is wrong with it. Without https the key would travel in the open */
export function readAddress(text: string): { address: string } | { error: string } {
  const typed = text.trim();
  if (!typed) return { address: "" };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    return { error: "That isn't an address. It looks like https://shop.example.com." };
  }
  const here = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol === "http:" && !here) return { error: "Use https. With http, anyone on the way could read the key." };
  if (!/^https?:$/.test(url.protocol) || (!here && !/^[^.]+(\.[^.]+)+$/.test(url.hostname))) return { error: "That isn't an address. It looks like https://shop.example.com." };
  if (url.username || url.password) return { error: "Leave name and password out of the address." };
  return { address: `${url.origin}${url.pathname.replace(/\/+$/, "")}${url.search}` };
}

const FIELDS = [["enabled", "on or off"], ["key", "API key"], ["address", "address"], ["timeZone", "time zone"]] as const;
/** "address and time zone" */
export function nameChanges(change: IntegrationChange, name: string): string {
  const parts = FIELDS.filter(([k]) => change[k] !== undefined).map(([k, label]) => (k === "enabled" ? `${name} switched ${change.enabled ? "on" : "off"}` : k === "key" && change.key === null ? "API key removed" : label));
  return parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

const zones = () => (typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"]);

export function IntegrationSettings({
  name, icon, description, settings, savedKey = null, onSave, onTest, stops = [], timeZones, keyHint, locked, onDirtyChange, loading, error: broken, onRetry, ref, className,
}: IntegrationSettingsProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const key = useRef<HTMLInputElement>(null);
  const save = useAction(root, heading);
  const test = useAction(root, heading);

  /* ---------- Saved, and changed ---------- */

  // After a save this is right at once, also when the caller hands the new settings in a moment later
  const [stored, setStored] = useState({ settings, savedKey, from: settings, fromKey: savedKey });
  const same = (["enabled", "address", "timeZone"] as const).every((k) => stored.from[k] === settings[k]);
  const sameKey = stored.fromKey?.end === savedKey?.end && stored.fromKey?.note === savedKey?.note;
  if (!same || !sameKey) setStored((s) => ({ settings: same ? s.settings : settings, savedKey: sameKey ? s.savedKey : savedKey, from: settings, fromKey: savedKey }));
  const has = stored.savedKey;

  const [draft, setDraft] = useState<Partial<IntegrationValues>>({});
  // The key itself is not in here, only that there is one in the field
  const [keyDraft, setKeyDraft] = useState<"none" | "replace" | "typed" | "remove">("none");
  const [keyWrong, setKeyWrong] = useState(false);
  const values = { ...stored.settings, ...draft };
  const address = readAddress(values.address);
  const [judged, setJudged] = useState(false);
  const addressError = "error" in address ? address.error : undefined;

  const change: IntegrationChange = {};
  if (values.enabled !== stored.settings.enabled) change.enabled = values.enabled;
  if (("address" in address ? address.address : values.address) !== stored.settings.address) change.address = "address" in address ? address.address : values.address;
  if (values.timeZone !== stored.settings.timeZone) change.timeZone = values.timeZone;
  if (keyDraft === "remove") change.key = null;
  if (keyDraft === "typed") change.key = "";
  const dirty = Object.keys(change).length > 0;
  const words = nameChanges(change, name);
  // Folding shut, the bar still says what it said
  const lastWords = useRef(words);
  if (dirty) lastWords.current = words;

  const [answer, setAnswer] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  function edit(next: Partial<IntegrationValues>) {
    setDraft((d) => ({ ...d, ...next }));
    touch();
  }
  /** What was tested or refused were other values */
  function touch() {
    setAnswer(null);
    save.clearError();
    test.clearError();
  }

  /* ---------- The key ---------- */

  const typing = !has || keyDraft === "replace" || keyDraft === "typed";
  const goal = useRef<"key" | "replace" | "wrong" | null>(null);
  // Saving the same mistake twice changes nothing else, and the focus has to go back to it all the same
  const [, look] = useState(0);
  useLayoutEffect(() => {
    const to = goal.current;
    if (!to) return;
    goal.current = null;
    if (to === "key") key.current?.focus();
    else root.current?.querySelector<HTMLElement>(to === "replace" ? "[data-replace]" : 'input[aria-invalid="true"]')?.focus();
  });
  const typed = () => key.current?.value.trim() ?? "";
  function forgetKey() {
    if (key.current) key.current.value = "";
    setKeyDraft("none");
    setKeyWrong(false);
    touch();
  }

  /* ---------- Saving, testing, leaving ---------- */

  /** What goes out, or null when something has to be put right first */
  function outgoing(): IntegrationChange | null {
    const spaces = keyDraft === "typed" && /\s/.test(typed());
    setJudged(true);
    setKeyWrong(spaces);
    if (addressError || spaces) {
      goal.current = "wrong";
      look((n) => n + 1);
      return null;
    }
    return { ...change, ...(keyDraft === "typed" ? { key: typed() } : {}) };
  }
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!dirty || locked) return;
    const out = outgoing();
    if (!out) return;
    void save.run("save", () => onSave(out), {
      fallback: "That wasn't saved. Your changes are still here.",
      done: () => {
        const { key: sent, ...rest } = out;
        // A changed key stays as four characters, whatever the caller does with it
        setStored((s) => ({ ...s, settings: { ...s.settings, ...rest }, savedKey: sent === undefined ? s.savedKey : sent === null ? null : { end: sent.slice(-4) } }));
        reset();
        setSaid("Saved");
      },
    });
  }
  function reset() {
    setDraft({});
    setJudged(false);
    setSaid("");
    forgetKey();
  }
  function tryIt() {
    const out = outgoing();
    if (!out || !onTest) return;
    setAnswer(null);
    void test.run("test", async () => setAnswer(await onTest(out)), { fallback: `${name} didn't answer. Check the address and the key.` });
  }

  const report = useRef(onDirtyChange);
  report.current = onDirtyChange;
  useEffect(() => {
    report.current?.(dirty);
    if (!dirty) return;
    // Closing the tab or reloading: here the browser asks in its own words
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);
  const [asking, setAsking] = useState(false);
  const decide = useRef<((go: boolean) => void) | null>(null);
  const unsaved = useRef(dirty);
  unsaved.current = dirty;
  useImperativeHandle(ref, () => ({
    leave: () => {
      if (!unsaved.current) return Promise.resolve(true);
      decide.current?.(false);
      setAsking(true);
      return new Promise<boolean>((ok) => void (decide.current = ok));
    },
  }), []);
  function decided(go: boolean) {
    setAsking(false);
    if (go) reset();
    decide.current?.(go);
    decide.current = null;
  }

  const options = useMemo(() => {
    const all = timeZones ?? zones();
    return [...new Set([...(settings.timeZone ? [settings.timeZone] : []), ...all])].map((z) => ({ value: z, label: z.replace(/_/g, " "), keywords: z.replace(/[/_]/g, " ") }));
  }, [timeZones, settings.timeZone]);

  if (loading || broken) {
    return (
      <Card as="section" className={cx("ds-integ", className)} aria-label={name}>
        <Style name="integration-settings">{css}</Style>
        <header>{icon && <span className="ds-integ__icon">{icon}</span>}<div><h3>{name}</h3>{description && <p>{description}</p>}</div></header>
        {broken ? <div className="ds-integ__broken"><ChartError text={broken} onRetry={onRetry} /></div> : (
          <Loading className="ds-integ__fields" label={`Loading the settings of ${name}`}>
            {[48, 56, 64].map((w) => <div key={w}><Skeleton line height={10} width={w} /><Skeleton height={32} radius={7} style={{ marginTop: 6 }} /></div>)}
          </Loading>
        )}
      </Card>
    );
  }

  const off = !!save.busy || !!locked;
  return (
    <Card as="section" className={cx("ds-integ", className)} aria-labelledby={`${uid}-t`}>
      <Style name="integration-settings">{css}</Style>
      <div ref={root}>
        <form noValidate aria-labelledby={`${uid}-t`} onSubmit={onSubmit}>
          <header>
            {icon && <span className="ds-integ__icon" aria-hidden="true">{icon}</span>}
            <div>
              <h3 id={`${uid}-t`} ref={heading} tabIndex={-1} title={name}>{name}</h3>
              {description && <p>{description}</p>}
            </div>
            <Switch aria-label={`${name} is ${values.enabled ? "on" : "off"}`} aria-describedby={stops.length ? `${uid}-s` : undefined} checked={values.enabled} disabled={off} onChange={(e) => edit({ enabled: e.target.checked })} />
          </header>
          {locked && <p className="ds-integ__locked">{locked}</p>}
          {/* What it costs, before it is saved and for as long as it is off */}
          <Fold open={!values.enabled && stops.length > 0} id={`${uid}-s`}>
            <div className="ds-integ__stops">
              <p>{stored.settings.enabled ? "Once you save, this stops:" : "While it is off:"}</p>
              <ul>{stops.map((s) => <li key={s}>{s}</li>)}</ul>
            </div>
          </Fold>
          <div className="ds-integ__fields">
            {typing ? (
              <div className="ds-integ__key">
                {/* Without a value from React, which would write it into the page as an attribute */}
                <TextField
                  ref={key} label="API key" type="password" name="integration-key" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="Paste the new key" disabled={off}
                  hint={has ? `The key that ends in ${has.end.slice(-4)} stays in use until you save.` : keyHint} error={keyWrong ? "A key has no spaces in it. Copy it again." : undefined}
                  onChange={(e) => { setKeyDraft(e.target.value.trim() ? "typed" : has ? "replace" : "none"); setKeyWrong(keyWrong && /\s/.test(e.target.value.trim())); touch(); }}
                />
                {has && <Button size="md" variant="ghost" disabled={off} onClick={() => { goal.current = "replace"; forgetKey(); }}>Keep the old one</Button>}
              </div>
            ) : (
              <div role="group" aria-labelledby={`${uid}-k`}>
                <p className="ds-integ__label" id={`${uid}-k`}>API key</p>
                <div className="ds-integ__saved" data-gone={keyDraft === "remove" || undefined}>
                  <span><span className="ds-integ__end">Ends in <b>{has.end.slice(-4)}</b></span>{keyDraft === "remove" ? <span>Removed once you save</span> : has.note && <span title={has.note}>{has.note}</span>}</span>
                  {!locked && (keyDraft === "remove" ? <Button size="sm" variant="ghost" disabled={off} data-replace="" onClick={forgetKey}>Keep it</Button> : (
                    <>
                      <Button size="sm" variant="secondary" disabled={off} data-replace="" onClick={() => { goal.current = "key"; setKeyDraft("replace"); }}>Replace</Button>
                      <Button size="sm" variant="ghost" disabled={off} onClick={() => { goal.current = "replace"; setKeyDraft("remove"); touch(); }}>Remove</Button>
                    </>
                  ))}
                </div>
              </div>
            )}
            <TextField
              label="Address" type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://shop.example.com" disabled={off} value={values.address}
              error={judged ? addressError : undefined} onChange={(e) => edit({ address: e.target.value })}
              onBlur={() => {
                if (draft.address === undefined) return;
                setJudged(true);
                if ("address" in address && address.address !== values.address) setDraft((d) => ({ ...d, address: address.address }));
              }}
            />
            <Combobox label="Time zone" options={options} value={values.timeZone ? [values.timeZone] : []} required disabled={off} placeholder="Search for a city" onChange={([z]) => edit({ timeZone: z ?? "" })} />
            {onTest && !locked && (
              <div className="ds-integ__test">
                <Button size="sm" variant="secondary" loading={!!test.busy} disabled={off} onClick={tryIt}>Test connection</Button>
                {test.error ? <p role="alert" data-failed=""><StatusGlyph status="failed" /><span>{test.error.text}</span></p> : answer ? <p role="status"><StatusGlyph status="done" /><span>{answer}</span></p> : null}
              </div>
            )}
          </div>
          <Fold open={dirty}>
            <div className="ds-integ__bar">
              {save.error && <p className="ds-integ__error" role="alert">{save.error.text}</p>}
              <p title={lastWords.current}>Not saved: {lastWords.current}</p>
              <Button size="sm" variant="ghost" disabled={!!save.busy} onClick={() => { heading.current?.focus(); reset(); }}>Discard</Button>
              <Button size="sm" type="submit" loading={!!save.busy}>Save</Button>
            </div>
          </Fold>
        </form>
      </div>
      <AlertDialog
        open={asking} onOpenChange={(open) => !open && decide.current && decided(false)} title="Leave without saving?" description={`Not saved: ${lastWords.current}.`}
        confirmLabel="Discard changes" cancelLabel="Keep editing" danger onConfirm={() => decided(true)} onCancel={() => decided(false)}
      />
      <Announce wait={300}>{dirty ? "You have unsaved changes" : said}</Announce>
    </Card>
  );
}

const css = `
.ds-integ.ds-integ { container-type: inline-size; gap: 0; padding: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-integ :is(h3, p, ul) { margin: 0; }
.ds-integ header { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-integ header > div:not([data-placement]) { flex: 1; min-width: 0; }
.ds-integ h3 { width: fit-content; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; border-radius: var(--ds-radius-sm); outline: none; }
.ds-integ h3:focus-visible { box-shadow: 0 0 0 2px var(--ds-focus); }
.ds-integ header p { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-integ__icon { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--ds-radius); box-shadow: var(--ds-shadow-card); color: var(--ds-ink); }
.ds-integ .ds-integ__locked { padding: 10px 16px; border-bottom: 0.5px solid var(--ds-border); color: var(--ds-muted); background: var(--ds-subtle); }
.ds-integ__stops { padding: 10px 16px; border-bottom: 0.5px solid var(--ds-border); color: var(--ds-warning); background: var(--ds-warning-soft); }
.ds-integ__stops ul { display: grid; gap: 2px; padding-inline-start: 18px; }
.ds-integ__fields { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 16px; }
.ds-integ__broken { padding: 12px; }
.ds-integ .ds-integ__label { margin-bottom: 6px; font-weight: 500; }
.ds-integ__key { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; align-items: start; }
.ds-integ__key > :only-child { grid-column: 1 / 3; }
/* Level with the field, which has its label above it */
.ds-integ__key > button { margin-top: 28px; }
.ds-integ__saved { display: flex; align-items: center; gap: 6px; min-height: 32px; padding: 6px 6px 6px 12px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-integ__saved > span { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 0 12px; }
.ds-integ__saved > span > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); }
.ds-integ__saved b { font: 500 12px/20px var(--ds-font-mono); color: var(--ds-ink); }
.ds-integ__saved[data-gone] .ds-integ__end { text-decoration: line-through; }
.ds-integ__saved > button { flex: none; }
.ds-integ__test { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px 12px; min-height: 24px; }
.ds-integ__test > p { flex: 1 1 200px; min-width: 0; display: flex; align-items: flex-start; gap: 6px; padding-top: 2px; overflow-wrap: anywhere; }
.ds-integ__test > p > svg { margin-top: 2px; }
.ds-integ__test > p > span { min-width: 0; }
.ds-integ__test > [data-failed] { color: var(--ds-danger); }
.ds-integ__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 10px 12px 10px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-integ__bar > p { flex: 1 1 140px; min-width: 0; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-integ__bar > .ds-integ__error { flex: 1 1 100%; margin-inline-start: -4px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
@container (max-width: 420px) {
  .ds-integ__key { grid-template-columns: minmax(0, 1fr); justify-items: start; }
  .ds-integ__key > :first-child { width: 100%; }
  .ds-integ__key > :only-child { grid-column: auto; }
  .ds-integ__key > button { margin-top: 0; margin-inline-start: -8px; }
}
`;
