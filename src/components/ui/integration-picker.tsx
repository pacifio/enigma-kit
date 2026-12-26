"use client";

import { ArrowLeft01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Announce, ChartError, cx, errorText, keysTaken, Marked, plural, rankBy, reveal, StatusGlyph, StatusTag, Style, useControllable, useGlide, useRoving, useRowActions } from "@/kernel";
import { Button } from "./button-clean";
import { Card } from "./card-clean";
import { AlertDialog } from "./dialog-clean";
import { EmptyState } from "./empty-state-clean";
import { IconButton } from "./icon-button-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TextField } from "./text-field-clean";

/*
 * Integration Picker – find a service, read what goes to it and what comes back, then connect it.
 * Built for this kit from specs/components/integration-picker.md.
 *
 * What was hard is that connecting leaves the page. What somebody had picked and typed can be handed out and in again,
 * and `returned` says how the sign-in went: it picks its service by itself and turns the code in the return address
 * into words. A sign-in in a window of its own is a promise that may never settle, so waiting for it can be given up.
 * There is no switch for it on purpose. A switch works at once, and this asks a person to go somewhere else first.
 */

export type Integration = {
  id: string;
  name: string;
  category?: string;
  description?: string;
  /** 16px. Its first letter, if left out */
  icon?: ReactNode;
  connected?: boolean;
  /** Who it is connected as: "ops@nordwind.example" */
  account?: string;
  /** What comes from the service, each in a few words: "Titles and texts of issues" */
  receives: string[];
  /** What goes to it, or is changed there */
  sends: string[];
  /** It was connected and doesn't work any more: "The sign-in ran out on Dec 20." */
  problem?: string;
  /** What stops without it: "3 agents stop looking up issues." */
  stops?: string;
  /** Why this person can't change it, and who can */
  locked?: string;
};
/** How a sign-in went, on the way back from it. `error` is the code from the return address, or your own words */
export type SignInReturn = { id: string; error?: string };

export type IntegrationPickerProps = {
  integrations: Integration[];
  /** Your product: "Nordwind" */
  appName: string;
  /** 16px */
  appIcon?: ReactNode;
  /** Keep these two over the sign-in, in the address or on your server, and hand them back in */
  selected?: string | null;
  defaultSelected?: string | null;
  onSelect?: (id: string) => void;
  query?: string;
  defaultQuery?: string;
  onQueryChange?: (query: string) => void;
  /** Hand in what the sign-in came back with. Leave it out again when the person tries once more */
  returned?: SignInReturn | null;
  /** Leave the page, or open a window and return a promise. Reject with a code or your own words */
  onConnect?: (id: string) => unknown;
  onDisconnect?: (id: string) => unknown;
  /** A page above this one: shows a button, and ← in the empty search */
  onBack?: () => void;
  /** Escape, once there is nothing left to clear */
  onClose?: () => void;
  title?: string;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/** What went wrong with a sign-in and what to do. The codes are those of OAuth 2; anything else is shown as it is */
export function signInWords(code: string, name: string): string {
  const words: Record<string, string> = {
    access_denied: `The sign-in was cancelled, or ${name} was told not to allow it. Try again, or ask whoever manages ${name}.`,
    unfinished: "The sign-in wasn't finished. Try again when you are ready.",
    expired: "The sign-in took too long and ran out. Try again, it starts from the beginning.",
    invalid_scope: `${name} doesn't offer one of these permissions to your account. Ask whoever manages ${name}.`,
    unauthorized_client: `${name} has to allow this connection first. Ask whoever manages ${name}.`,
    login_required: `${name} wants you to sign in there first. Try again and sign in when it asks.`,
    server_error: `${name} had a problem of its own. Try again in a few minutes.`,
    temporarily_unavailable: `${name} can't be reached right now. Try again in a few minutes.`,
  };
  const key = code.trim();
  if (Object.hasOwn(words, key)) return words[key];
  // A code nobody has words for is no sentence. It stays, for whoever is asked for help
  return /^\w+$/.test(key) ? `${name} ended the sign-in (${key}). Try again, or ask whoever manages ${name}.` : key || `The sign-in at ${name} didn't work. Try again.`;
}

/** What is connected comes first, and of that what doesn't work. Best match first within both */
export function pickerRows(all: Integration[], query: string): { connected: Integration[]; available: Integration[] } {
  const found = rankBy(all, query, (i) => ({ label: i.name, more: `${i.category ?? ""} ${i.description ?? ""}` }));
  const on = found.filter((i) => i.connected);
  return { connected: [...on.filter((i) => i.problem), ...on.filter((i) => !i.problem)], available: found.filter((i) => !i.connected) };
}

export function IntegrationPicker({
  integrations, appName, appIcon, selected: selectedProp, defaultSelected, onSelect, query: queryProp, defaultQuery = "", onQueryChange, returned, onConnect, onDisconnect, onBack, onClose, title = "Integrations", loading, error: broken, onRetry, className,
}: IntegrationPickerProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useControllable<string | null>(selectedProp, defaultSelected ?? returned?.id ?? null, onSelect as (id: string | null) => void);
  const [query, setQuery] = useControllable(queryProp, defaultQuery, onQueryChange);
  const [asking, setAsking] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const { busy, errors, run } = useRowActions();

  const groups = useMemo(() => pickerRows(integrations, query), [integrations, query]);
  const rows = [...groups.connected, ...groups.available];
  const own = integrations.find((i) => i.id === selected);
  // While somebody searches, the best match is shown without being picked. Clearing the search brings the picked one back
  const it = (own && rows.includes(own) ? own : rows[0]) ?? own ?? integrations[0];
  const at = rows.indexOf(it);
  const keys = useRoving(rows.length, { onActivate: () => toButton() });
  useGlide(list);
  useLayoutEffect(() => reveal(list.current, at), [at]);

  /* ---------- Connecting ---------- */

  // How to stop waiting for a sign-in that is still open somewhere
  const giveUp = useRef(new Map<string, (code?: string) => void>());
  useEffect(() => {
    // Back from the sign-in with the browser's own button: the page comes out of its memory, still waiting
    const back = (e: PageTransitionEvent) => { if (e.persisted) for (const stop of [...giveUp.current.values()]) stop("unfinished"); };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  function connect(i: Integration) {
    setSaid("");
    let left = false;
    void run(i.id, "connect", async () => {
      const stopped = new Promise<void>((ok, no) => giveUp.current.set(i.id, (code) => { left = true; if (code) no(new Error(code)); else ok(); }));
      try {
        await Promise.race([onConnect!(i.id), stopped]);
      } catch (e) {
        throw new Error(signInWords(errorText(e, ""), i.name));
      } finally {
        giveUp.current.delete(i.id);
      }
    }, { done: () => setSaid(left ? "" : `${i.name} is connected`), fallback: "" });
  }
  function disconnect(i: Integration) {
    setSaid("");
    void run(i.id, "disconnect", () => onDisconnect!(i.id), { done: () => setSaid(`${i.name} is disconnected`), fallback: `${i.name} is still connected. Try again.` });
  }
  const toButton = () => root.current?.querySelector<HTMLElement>("[data-main]")?.focus();
  const search = () => root.current?.querySelector<HTMLElement>("input");

  function onKeyDown(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing || e.defaultPrevented) return;
    if (e.key === "Escape" && query) {
      setQuery("");
      search()?.focus();
    } else if (e.key === "Escape" && onClose) onClose();
    else if (e.key === "/" && !keysTaken(e.nativeEvent, root.current) && search()) search()!.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  function onSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" && rows.length) keys.focus(0);
    else if (e.key === "Enter" && rows.length) toButton();
    else if (e.key === "ArrowLeft" && !query && onBack) onBack();
    else return;
    e.preventDefault();
  }

  const frame = (children: ReactNode) => (
    <Card as="section" className={cx("ds-ipick", className)} aria-labelledby={`${uid}-t`}>
      <Style name="integration-picker">{css}</Style>
      {children}
    </Card>
  );
  const top = <div className="ds-ipick__top">{onBack && <IconButton size="sm" icon={ArrowLeft01Icon} label="Back" onClick={onBack} />}<h3 id={`${uid}-t`}>{title}</h3></div>;
  if (loading) {
    return frame(
      <Loading className="ds-ipick__split" label="Loading the integrations">
        <div className="ds-ipick__side" data-soon="">{top}<div className="ds-ipick__ghosts">{[54, 70, 46, 62].map((w) => <div key={w}><Skeleton width={16} height={16} radius={4} /><span><Skeleton line="20px" height={10} width={`${w}%`} /><Skeleton line="16px" height={8} width="36%" /></span></div>)}</div></div>
        <div className="ds-ipick__main"><Skeleton height={40} width={136} radius={9} /><Skeleton line="20px" height={11} width="30%" style={{ marginTop: 14 }} /><Skeleton line="20px" height={10} width="76%" /></div>
      </Loading>,
    );
  }
  if (broken) return frame(<div className="ds-ipick__alone">{top}<ChartError text={broken} onRetry={onRetry} /></div>);
  if (!it) return frame(<div className="ds-ipick__alone">{top}<EmptyState bare icon={null} title="No integrations yet" text={`Services that can work with ${appName} show up here.`} /></div>);

  const face = (i: Integration) => i.icon ?? <b>{i.name.trim().charAt(0).toUpperCase()}</b>;
  const working = busy[it.id];
  const failed = working ? undefined : (errors[it.id]?.text ?? (returned?.id === it.id && returned.error !== undefined && (!it.connected || it.problem) ? signInWords(returned.error, it.name) : undefined));
  const group = (label: string, items: Integration[], from: number) => items.length > 0 && (
    <div role="group" aria-labelledby={`${uid}-g${from}`}>
      <p id={`${uid}-g${from}`}>{label}</p>
      {items.map((i, n) => (
        <div
          key={i.id} {...keys.item(from + n)} role="option" tabIndex={from + n === at ? 0 : -1} aria-selected={i === it} data-index={from + n} data-glide={i.id} title={i.name}
          onClick={(e) => { e.currentTarget.focus(); setSelected(i.id); }} onFocus={() => setSelected(i.id)}
        >
          <span className="ds-ipick__icon" aria-hidden="true">{face(i)}</span>
          <span className="ds-ipick__words"><Marked text={i.name} query={query} />{i.category && <span>{i.category}</span>}</span>
          {i.problem ? <StatusGlyph status="waiting" title="Needs you" /> : busy[i.id] ? <StatusGlyph status="running" title={busy[i.id] === "connect" ? "Connecting" : "Disconnecting"} /> : null}
        </div>
      ))}
    </div>
  );
  const way = (from: string, to: string, what: string[]) => (
    <div role="group" aria-label={`From ${from} to ${to}`}>
      <p>From {from} to {to}</p>
      {what.length ? <ul>{what.map((w) => <li key={w}>{w}</li>)}</ul> : <p className="ds-ipick__nothing">Nothing</p>}
    </div>
  );
  const first = !it.connected || !!it.problem;
  return frame(
    <div ref={root} className="ds-ipick__split" data-many={integrations.length > 3 || undefined} onKeyDown={onKeyDown}>
      <div className="ds-ipick__side">
        {top}
        {(integrations.length > 5 || !!query) && (
          <TextField className="ds-ipick__search" size="sm" type="search" aria-label="Search integrations" placeholder="Search" autoComplete="off" prefix={<HugeiconsIcon icon={Search01Icon} size={14} strokeWidth={1.5} />} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onSearchKey} />
        )}
        {rows.length ? (
          <div ref={list} className="ds-ipick__list" role="listbox" aria-labelledby={`${uid}-t`}>
            {group("Connected", groups.connected, 0)}
            {group("Available", groups.available, groups.connected.length)}
          </div>
        ) : <div className="ds-ipick__none"><p>Nothing found for “{query}”</p><Button size="sm" variant="secondary" onClick={() => { setQuery(""); search()?.focus(); }}>Show all</Button></div>}
      </div>
      <div className="ds-ipick__main" role="group" aria-labelledby={`${uid}-n`}>
        <div className="ds-ipick__tiles" data-on={!first || undefined} aria-hidden="true">
          <span>{appIcon ?? <b>{appName.trim().charAt(0).toUpperCase()}</b>}</span>
          <Ways out={it.sends.length > 0} back={it.receives.length > 0} />
          <span>{face(it)}</span>
        </div>
        <h4 id={`${uid}-n`}>{it.name}</h4>
        {it.description && <p className="ds-ipick__about">{it.description}</p>}
        <div className="ds-ipick__ways">
          {way(it.name, appName, it.receives)}
          {way(appName, it.name, it.sends)}
        </div>
        {it.problem && !failed && <div className="ds-ipick__problem"><StatusTag status="waiting" /><p>{it.problem}</p></div>}
        {failed && <div className="ds-ipick__failed" role="alert"><p>{errors[it.id]?.action === "disconnect" ? "" : it.connected ? "Not connected again. " : "Not connected. "}{failed}</p></div>}
        <footer>
          <p>
            {it.locked ?? (working === "connect" ? `Waiting for the sign-in at ${it.name}.`
              : first ? `${it.name} asks you to sign in. Then you come back here.`
              : <><StatusGlyph status="done" /><span>{it.account ? `Connected as ${it.account}` : "Connected"}</span></>)}
          </p>
          {!it.locked && (
            <>
              {working === "connect" && <Button size="sm" variant="ghost" onClick={() => { toButton(); giveUp.current.get(it.id)?.(); }}>Stop waiting</Button>}
              {it.connected && it.problem && !working && onDisconnect && <Button size="sm" variant="ghost" onClick={() => setAsking(it.id)}>Disconnect</Button>}
              {/* One button for both, so the focus stays on it when its meaning changes */}
              {(first ? onConnect : onDisconnect) && (
                <Button size="sm" data-main="" variant={first ? "primary" : "secondary"} loading={!!working} aria-label={`${first ? (it.problem ? "Sign in again at" : failed ? "Try again to connect" : "Connect") : "Disconnect"} ${it.name}`} onClick={() => (first ? connect(it) : setAsking(it.id))}>
                  {first ? (it.problem ? "Sign in again" : failed ? "Try again" : "Connect") : "Disconnect"}
                </Button>
              )}
            </>
          )}
        </footer>
      </div>
      <AlertDialog
        open={asking !== null} onOpenChange={(open) => !open && setAsking(null)} title={`Disconnect ${integrations.find((i) => i.id === asking)?.name ?? ""}?`}
        description={`${integrations.find((i) => i.id === asking)?.stops ?? `Nothing goes either way any more.`} To connect it again, somebody has to sign in.`}
        confirmLabel="Disconnect" cancelLabel="Keep it" danger onConfirm={() => { const i = integrations.find((x) => x.id === asking); if (i) disconnect(i); }}
      />
      <Announce wait={500}>{query ? `${plural(rows.length, "integration")} found` : said}</Announce>
    </div>,
  );
}

/** Between the tiles: only the ways something really goes */
const Ways = ({ out, back }: { out: boolean; back: boolean }) => (
  <svg width={48} height={20} viewBox="0 0 48 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
    {out && <path d={back ? "M6 6H42M38.5 2.5 42 6 38.5 9.5" : "M6 10H42M38.5 6.5 42 10 38.5 13.5"} />}
    {back && <path d={out ? "M42 14H6M9.5 10.5 6 14 9.5 17.5" : "M42 10H6M9.5 6.5 6 10 9.5 13.5"} />}
  </svg>
);

const css = `
.ds-ipick.ds-ipick { container-type: inline-size; padding: 0; gap: 0; overflow: hidden; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-ipick :is(h3, h4, p, ul) { margin: 0; }
.ds-ipick :is(h3, h4) { font-size: 13px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; }
.ds-ipick__split { display: grid; grid-template-columns: 224px minmax(0, 1fr); }
/* The list gives the card no height of its own: it scrolls beside the details */
.ds-ipick__side { position: relative; display: flex; flex-direction: column; min-width: 0; height: 0; min-height: 100%; border-inline-end: 0.5px solid var(--ds-border); }
.ds-ipick__split[data-many] > .ds-ipick__side { min-height: max(100%, 340px); }
.ds-ipick__side[data-soon] { height: auto; }
.ds-ipick__top { flex: none; display: flex; align-items: center; gap: 6px; min-height: 40px; box-sizing: border-box; padding: 8px 16px 6px; }
.ds-ipick__top > button { margin-inline-start: -6px; }
.ds-ipick__alone .ds-ipick__top { min-height: 0; padding: 0; }
.ds-ipick .ds-ipick__search { flex: none; margin: 0 8px 4px; }
.ds-ipick__list { position: relative; flex: 1; min-height: 0; padding: 0 4px 4px; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-ipick__list > [role="group"] + [role="group"] { margin-top: 8px; }
.ds-ipick__list p { padding: 4px 12px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-ipick__list [role="option"] { display: flex; align-items: center; gap: 10px; min-height: 48px; box-sizing: border-box; padding: 6px 12px; border-radius: var(--ds-radius); cursor: default; }
.ds-ipick__list [role="option"] + [role="option"] { margin-top: 1px; }
.ds-ipick__list [aria-selected="true"] { background: var(--ds-subtle-strong); }
@media (hover: hover) { .ds-ipick__list [role="option"]:not([aria-selected="true"]):hover { background: var(--ds-subtle); } }
.ds-ipick__list [role="option"]:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-ipick__icon { flex: none; display: grid; place-items: center; width: 16px; height: 16px; color: var(--ds-ink); }
.ds-ipick b { font-weight: 500; }
.ds-ipick__words { flex: 1; min-width: 0; display: grid; }
.ds-ipick__words > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-ipick__words > span + span { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-ipick__none { display: grid; justify-items: start; gap: 8px; padding: 12px 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-ipick__ghosts { display: grid; gap: 1px; padding: 0 16px 8px; }
.ds-ipick__ghosts > div { display: flex; align-items: center; gap: 10px; height: 48px; }
.ds-ipick__ghosts > div > span:last-child { flex: 1; }
.ds-ipick__alone { display: grid; gap: 12px; padding: 12px 16px 16px; }
.ds-ipick__main { display: flex; flex-direction: column; min-width: 0; padding: 16px; }
.ds-ipick__tiles { display: flex; align-items: center; gap: 4px; margin-bottom: 14px; color: var(--ds-wire); }
.ds-ipick__tiles[data-on] { color: var(--ds-wire-active); }
.ds-ipick__tiles > span { flex: none; display: grid; place-items: center; width: 40px; height: 40px; border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); color: var(--ds-ink); outline: 1px solid transparent; }
.ds-ipick__tiles > svg { flex: none; transition: color var(--ds-dur-3) ease; }
.ds-ipick:dir(rtl) .ds-ipick__tiles > svg { transform: scaleX(-1); }
.ds-ipick__about { color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-ipick__ways { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-block: 16px; }
.ds-ipick__ways p { overflow-wrap: anywhere; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-ipick__ways .ds-ipick__nothing { margin-top: 6px; font-size: 13px; line-height: 20px; }
.ds-ipick__ways ul { display: grid; gap: 4px; margin-top: 6px; padding-inline-start: 14px; overflow-wrap: anywhere; }
.ds-ipick__ways li::marker { color: var(--ds-muted); }
.ds-ipick__problem, .ds-ipick__failed { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 4px; padding: 8px 12px; border-radius: var(--ds-radius); overflow-wrap: anywhere; }
.ds-ipick__problem { flex-wrap: wrap; background: var(--ds-subtle); }
.ds-ipick__problem > p { flex: 1 1 200px; min-width: 0; }
.ds-ipick__failed { color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-ipick footer { display: flex; align-items: center; gap: 6px; margin-top: auto; padding-top: 12px; min-height: 28px; }
.ds-ipick footer > p { flex: 1; min-width: 0; display: flex; align-items: flex-start; gap: 6px; font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-ipick footer > p > span { min-width: 0; }
.ds-ipick footer > button { flex: none; }
@container (max-width: 560px) {
  .ds-ipick__split { grid-template-columns: minmax(0, 1fr); }
  .ds-ipick .ds-ipick__split > .ds-ipick__side { height: auto; min-height: 0; border-inline-end: 0; border-bottom: 0.5px solid var(--ds-border); }
  .ds-ipick__list { flex: none; max-height: 188px; }
}
@container (max-width: 400px) {
  .ds-ipick footer { flex-wrap: wrap; justify-content: flex-end; }
  .ds-ipick footer > p { flex: 1 1 160px; }
  .ds-ipick footer:has(button ~ button) > p { flex-basis: 100%; }
  .ds-ipick__ways { grid-template-columns: minmax(0, 1fr); gap: 12px; }
}
@media (prefers-reduced-motion: reduce) { .ds-ipick__tiles > svg { transition: none; } }
`;
