"use client";

import { ArrowLeft01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Announce, ChartError, cx, errorText, keysTaken, Marked, plural, rankBy, StatusGlyph, StatusTag, Style, useControllable, useRoving, useRowActions } from "@/kernel";
import { Button } from "@/components/ui/button-clean";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card-clean";
import { AlertDialog, Dialog } from "@/components/ui/dialog-clean";
import { EmptyState } from "@/components/ui/empty-state-clean";
import { signInWords, type Integration, type SignInReturn } from "@/components/ui/integration-picker";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";
import { TextField } from "@/components/ui/text-field-clean";

/*
 * App Directory – everything your product can work with: search it, read about one app, connect it.
 * Built for this kit from specs/blocks/app-directory.md.
 *
 * What was hard is the way back. An app opens in place of the list, so the page gets short and the browser loses where
 * somebody was. The list remembers how far it was scrolled while it is shown, and going back puts that and the focus
 * where they were, whether the button here or the one of the browser was used.
 */

/** An integration, as `integration-picker` has it, with who makes it and where it belongs */
export type App = Omit<Integration, "category"> & { /** Who makes it */ vendor?: string; /** Ids of categories */ categories?: string[] };
export type AppCategory = { id: string; label: string };
/** What somebody looks for. Keep it in the address: `filtersToSearch` and `filtersFrom` translate it */
export type AppFilters = { query: string; category: string | null; show: "all" | "connected" };
export const NO_FILTERS: AppFilters = { query: "", category: null, show: "all" };

export type AppDirectoryProps = {
  apps: App[];
  categories?: AppCategory[];
  /** Your product: "Nordwind" */
  appName: string;
  filters?: AppFilters;
  defaultFilters?: AppFilters;
  onFiltersChange?: (filters: AppFilters) => void;
  /** Id of the app that is read about, in place of the list. It belongs in the address as well */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** After somebody read what it may do. Leave the page, or open a window and return a promise. Reject with a code or your own words */
  onConnect?: (id: string) => unknown;
  onDisconnect?: (id: string) => unknown;
  /** How a sign-in went that left the page. With an `error`, the question is open again and says why */
  returned?: SignInReturn | null;
  /** Somebody searched for an app that isn't here. Gets what was typed */
  onRequest?: (name: string) => unknown;
  title?: string;
  subtitle?: ReactNode;
  /** Cards before "more" */
  max?: number;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  className?: string;
};

/** Into the address, next to what else is in there. What isn't set leaves no trace: "?tab=apps&q=mail&show=connected" */
export function filtersToSearch(filters: AppFilters, search = ""): string {
  const into = new URLSearchParams(search);
  for (const [key, value] of [["q", filters.query.trim()], ["category", filters.category], ["show", filters.show === "all" ? "" : filters.show]] as const) {
    if (value) into.set(key, value);
    else into.delete(key);
  }
  const text = into.toString();
  return text && `?${text}`;
}
/** And out of it again. An address can be typed by anybody, so what makes no sense counts as not there */
export function filtersFrom(search: string): AppFilters {
  const from = new URLSearchParams(search);
  return { query: from.get("q") ?? "", category: from.get("category") || null, show: from.get("show") === "connected" ? "connected" : "all" };
}

/** What fits, best match first. Searches the name, and what an app is for: who makes it, its text, its categories, what it reads and writes */
export function findApps(apps: readonly App[], { query, category, show }: AppFilters, categories: readonly AppCategory[] = []): App[] {
  const label = new Map(categories.map((c) => [c.id, c.label]));
  const fit = apps.filter((a) => (show === "all" || a.connected) && (!category || a.categories?.includes(category)));
  // What doesn't work any more is seen first
  return rankBy([...fit.filter((a) => a.problem), ...fit.filter((a) => !a.problem)], query, (a) => ({ label: a.name, more: [a.vendor, a.description, ...(a.categories ?? []).map((c) => label.get(c)), ...a.receives, ...a.sends].join(" ") }));
}

/** What scrolls around an element: the nearest box that does, or the page */
// kernel?
function scrollerOf(el: Element): Element {
  for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) if (/auto|scroll|overlay/.test(getComputedStyle(up).overflowY)) return up;
  return document.scrollingElement ?? document.documentElement;
}

export function AppDirectory({
  apps, categories = [], appName, filters: filtersProp, defaultFilters = NO_FILTERS, onFiltersChange, open: openProp, defaultOpen = null, onOpenChange, onConnect, onDisconnect, returned, onRequest, title = "Integrations", subtitle, max = 24, loading, error, onRetry, className,
}: AppDirectoryProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [filters, setFilters] = useControllable(filtersProp, defaultFilters, onFiltersChange);
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange);
  const [shown, setShown] = useState(max);
  const { query, category, show } = filters;
  const change = (next: Partial<AppFilters>) => { setShown(max); setFilters((f) => ({ ...f, ...next })); };

  const found = useMemo(() => findApps(apps, filters, categories), [apps, filters, categories]);
  const anywhere = useMemo(() => findApps(apps, { ...filters, category: null }, categories), [apps, filters, categories]);
  const connected = apps.filter((a) => a.connected).length;
  const page = loading || error ? undefined : apps.find((a) => a.id === open);

  /* ---------- There and back ---------- */

  const kept = useRef(0);
  const reading = useRef(page?.id);
  useEffect(() => {
    if (!root.current) return;
    const box = scrollerOf(root.current);
    const from = box === document.scrollingElement || box === document.documentElement ? window : box;
    // The browser scrolls by itself when the list gives way to an app. That isn't where somebody was
    const keep = () => { if (!reading.current) kept.current = box.scrollTop; };
    keep();
    from.addEventListener("scroll", keep, { passive: true });
    return () => from.removeEventListener("scroll", keep);
  }, []);
  useLayoutEffect(() => {
    const before = reading.current;
    reading.current = page?.id;
    if (before === page?.id || !root.current) return;
    const box = scrollerOf(root.current);
    if (page) {
      heading.current?.focus({ preventScroll: true });
      const above = root.current.getBoundingClientRect().top - (box === document.scrollingElement || box === document.documentElement ? 0 : box.getBoundingClientRect().top);
      if (above < 0) box.scrollTop += above;
    } else {
      const card = [...root.current.querySelectorAll<HTMLElement>("[data-app]")].find((el) => el.dataset.app === before);
      (card?.querySelector<HTMLElement>("button") ?? heading.current)?.focus({ preventScroll: true });
      box.scrollTop = kept.current;
    }
  }, [page]);

  /* ---------- Connecting ---------- */

  const [asking, setAsking] = useState<string | null>(returned?.error !== undefined ? returned.id : null);
  const [ending, setEnding] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(() => (returned?.error !== undefined ? signInWords(returned.error, apps.find((a) => a.id === returned.id)?.name ?? "The app") : ""));
  const [changed, setChanged] = useState<string | null>(null);
  // A sign-in in a window that was closed may never answer. Giving up counts one further, and an old answer is nobody's
  const attempt = useRef(0);
  const last = useRef<App | undefined>(undefined);
  const asked = apps.find((a) => a.id === (asking ?? ending)) ?? last.current;
  last.current = asked;
  function ask(id: string) {
    setFailed("");
    setAsking(id);
  }
  function giveUp() {
    attempt.current++;
    setWaiting(false);
    setAsking(null);
  }
  async function connect(app: App) {
    if (waiting) return;
    const mine = ++attempt.current;
    setWaiting(true);
    setFailed("");
    try {
      await onConnect!(app.id);
      if (mine !== attempt.current) return;
      setChanged(app.id);
      setAsking(null);
    } catch (e) {
      if (mine === attempt.current) setFailed(signInWords(errorText(e, ""), app.name));
    } finally {
      if (mine === attempt.current) setWaiting(false);
    }
  }
  useEffect(() => () => void attempt.current++, []);

  const requests = useRowActions();
  const [requested, setRequested] = useState("");
  const wish = query.trim();

  /* ---------- Drawing ---------- */

  const kinds: { id: string | null; label: string; count: number }[] = [{ id: null, label: "All categories", count: anywhere.length }, ...categories.map((c) => ({ ...c, count: anywhere.filter((a) => a.categories?.includes(c.id)).length }))];
  const at = Math.max(0, kinds.findIndex((k) => k.id === category));
  const keys = useRoving(kinds.length, { orientation: "both" });
  const search = () => root.current?.querySelector<HTMLElement>("input");
  const more = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (more.current !== null) root.current?.querySelectorAll<HTMLElement>("[data-app]")[more.current]?.querySelector<HTMLElement>("button")?.focus();
    more.current = null;
  });
  function onKeyDown(e: KeyboardEvent) {
    if (e.defaultPrevented || e.nativeEvent.isComposing || asking || ending) return;
    if (e.key === "Escape" && page) setOpen(null);
    else if (e.key === "Escape" && query && e.target === search()) change({ query: "" });
    else if (e.key === "/" && !page && !keysTaken(e.nativeEvent, root.current) && search()) search()!.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  const face = (a: App) => <span className="ds-apps__face" aria-hidden="true">{a.icon ?? <b>{a.name.trim().charAt(0).toUpperCase()}</b>}</span>;
  const labels = (a: App) => categories.filter((c) => a.categories?.includes(c.id)).map((c) => c.label).join(", ");
  const state = (a: App) => (a.problem ? <StatusTag status="waiting" /> : a.connected ? <span className="ds-apps__on"><StatusGlyph status="done" /><span>Connected</span></span> : null);
  /** One button for all of its meanings, so the focus stays on it when it is connected */
  const act = (a: App, full?: boolean) => {
    if (a.locked) return null;
    if (a.connected && !a.problem) return full ? onDisconnect && <Button key="act" size="sm" variant="secondary" aria-label={`Disconnect ${a.name}`} onClick={() => { setFailed(""); setEnding(a.id); }}>Disconnect</Button> : <Button key="act" size="sm" variant="ghost" aria-label={`Manage ${a.name}`} onClick={() => setOpen(a.id)}>Manage</Button>;
    return onConnect && <Button key="act" size="sm" variant={full ? "primary" : "secondary"} aria-label={`${a.problem ? "Sign in again at" : "Connect"} ${a.name}`} onClick={() => ask(a.id)}>{a.problem ? "Sign in again" : "Connect"}</Button>;
  };
  const ways = (a: App) => (
    <div className="ds-apps__ways">
      {([[`${appName} can read`, a.receives], [`${appName} can write and change`, a.sends]] as const).map(([what, list]) => (
        <div key={what} role="group" aria-label={what}><p>{what}</p>{list.length ? <ul>{list.map((l) => <li key={l}>{l}</li>)}</ul> : <p className="ds-apps__nothing">Nothing</p>}</div>
      ))}
    </div>
  );
  const top = (
    <header className="ds-apps__top">
      <h2 id={`${uid}-t`} ref={page ? undefined : heading} tabIndex={-1}>{title}</h2>
      {subtitle && <p>{subtitle}</p>}
    </header>
  );

  let body: ReactNode;
  if (loading) {
    body = <>{top}<Loading className="ds-apps__cards" label="Loading the apps">{[64, 48, 72, 56, 40, 68].map((w) => <Card key={w} className="ds-apps__card"><div className="ds-apps__bone"><Skeleton width={32} height={32} radius={8} /><span><Skeleton line="20px" height={10} width={`${w}%`} /><Skeleton line="16px" height={8} width="36%" /></span></div><Skeleton line="20px" height={10} width="92%" /><Skeleton line="20px" height={10} width={`${w}%`} /></Card>)}</Loading></>;
  } else if (error) body = <>{top}<ChartError text={error} onRetry={onRetry} /></>;
  else if (page) {
    body = (
      <>
        <Button className="ds-apps__back" size="sm" variant="ghost" icon={<HugeiconsIcon icon={ArrowLeft01Icon} size={14} strokeWidth={1.8} />} onClick={() => setOpen(null)}>{title}</Button>
        <Card as="article" className="ds-apps__page" aria-labelledby={`${uid}-n`}>
          <div className="ds-apps__who">
            {face(page)}
            <div><h2 id={`${uid}-n`} ref={heading} tabIndex={-1}>{page.name}</h2>{(page.vendor || labels(page)) && <p>{[page.vendor && `By ${page.vendor}`, labels(page)].filter(Boolean).join(" · ")}</p>}</div>
            {state(page)}
          </div>
          {page.description && <p>{page.description}</p>}
          {page.problem && <p className="ds-apps__problem">{page.problem}</p>}
          {ways(page)}
          <CardFooter className="ds-apps__foot"><p>{page.locked ?? (page.connected && page.account ? `Connected as ${page.account}` : !page.connected ? `${page.name} asks you to sign in. Then you come back here.` : "")}</p>{act(page, true)}</CardFooter>
        </Card>
      </>
    );
  } else if (!apps.length) body = <>{top}<Card><EmptyState bare icon={null} title="No apps yet" text={`Apps that work with ${appName} show up here.`} /></Card></>;
  else {
    const list = found.slice(0, shown);
    body = (
      <>
        {top}
        <div className="ds-apps__bar">
          <TextField className="ds-apps__search" type="search" aria-label="Search apps" placeholder="Search by name or by what it is for" autoComplete="off" prefix={<HugeiconsIcon icon={Search01Icon} size={14} strokeWidth={1.8} />} value={query} onChange={(e) => change({ query: e.target.value })} />
          <SegmentedControl<AppFilters["show"]> aria-label="Show" variant="tray" value={show} onChange={(next) => change({ show: next })} options={[{ value: "all", label: "All" }, { value: "connected", label: "Connected", count: connected }]} />
        </div>
        <div className="ds-apps__split" data-kinds={categories.length > 0 || undefined}>
          {categories.length > 0 && (
            <div className="ds-apps__kinds" role="radiogroup" aria-label="Category">
              {kinds.map((k, i) => (
                <button key={k.id ?? ""} {...keys.item(i)} type="button" role="radio" aria-checked={i === at} tabIndex={i === at ? 0 : -1} onFocus={() => i !== at && change({ category: k.id })} onClick={() => i !== at && change({ category: k.id })}>
                  <span>{k.label}</span><span>{k.count}</span>
                </button>
              ))}
            </div>
          )}
          <div className="ds-apps__main">
            {list.length ? (
              <>
                <ul className="ds-apps__cards" aria-label="Apps">
                  {list.map((a) => (
                    <li key={a.id} data-app={a.id}>
                      <Card interactive className="ds-apps__card">
                        <CardHeader icon={face(a)} title={<button type="button" title={a.name} onClick={() => setOpen(a.id)}><Marked text={a.name} query={query} /></button>} description={<span className="ds-apps__by">{a.vendor ?? labels(a)}</span>} />
                        <CardContent><p className="ds-apps__about">{a.problem ?? a.description ?? "No description yet."}</p></CardContent>
                        <CardFooter className="ds-apps__foot"><div>{state(a) ?? (a.locked ? <p className="ds-apps__locked" title={a.locked}>{a.locked}</p> : null)}</div>{act(a)}</CardFooter>
                      </Card>
                    </li>
                  ))}
                </ul>
                {found.length > shown && <Button className="ds-apps__more" variant="secondary" onClick={() => { more.current = shown; setShown((n) => n + max); }}>Show {Math.min(max, found.length - shown)} more of {found.length}</Button>}
              </>
            ) : (
              <Card>
                <EmptyState
                  bare icon={null}
                  title={wish ? `Nothing found for “${wish}”` : show === "connected" ? (connected ? "Nothing connected in this category" : "Nothing is connected yet") : "No apps in this category"}
                  text={requested && requested === wish ? "Your request is on its way." : requests.errors.request && wish ? <span className="ds-apps__wrong" role="alert">{requests.errors.request.text}</span> : !wish ? "Look at all apps to find one." : category || show !== "all" ? "You are only looking at a part of the apps." : onRequest ? "Request it, and we know that somebody misses it." : "Try another word, or what the app is for."}
                  action={
                    <>
                      {(category || show !== "all") && <Button size="sm" variant="secondary" onClick={() => { change({ category: null, show: "all" }); search()?.focus(); }}>{wish ? "Search all apps" : "Show all apps"}</Button>}
                      {wish && !category && show === "all" && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => { change({ query: "" }); search()?.focus(); }}>Clear search</Button>
                          {onRequest && requested !== wish && <Button size="sm" variant="secondary" loading={!!requests.busy.request} onClick={() => { search()?.focus(); void requests.run("request", "request", () => onRequest(wish), { done: () => setRequested(wish), fallback: "Your request wasn't sent. Try again." }); }}>Request it</Button>}
                        </>
                      )}
                    </>
                  }
                />
              </Card>
            )}
          </div>
        </div>
      </>
    );
  }

  const now = apps.find((a) => a.id === changed);
  return (
    <section ref={root} className={cx("ds-apps", className)} aria-label={title} aria-busy={loading || undefined} onKeyDown={onKeyDown}>
      <Style name="app-directory">{css}</Style>
      {body}
      {asked && (
        <Dialog
          open={asking !== null} onOpenChange={(on) => !on && giveUp()} size="sm" title={asked.problem ? `Sign in again at ${asked.name}` : `Connect ${asked.name}`} description={`This is what ${appName} may do there. ${asked.name} asks you to sign in and to agree to it.`}
          footer={
            <>
              <Button variant="secondary" onClick={giveUp}>{waiting ? "Stop waiting" : "Cancel"}</Button>
              <Button loading={waiting} onClick={() => void connect(asked)}>{failed ? "Try again" : "Go to sign-in"}</Button>
            </>
          }
        >
          <div className="ds-apps ds-apps__ask">
            {ways(asked)}
            {failed && <p className="ds-apps__wrong" role="alert">{failed}</p>}
          </div>
        </Dialog>
      )}
      {asked && (
        <AlertDialog
          open={ending !== null} onOpenChange={(on) => !on && setEnding(null)} title={`Disconnect ${asked.name}?`} description={`${asked.stops ?? "Nothing goes either way any more."} To connect it again, somebody has to sign in.`} confirmLabel="Disconnect" cancelLabel="Keep it" danger
          onConfirm={async () => {
            setFailed("");
            try {
              await onDisconnect!(asked.id);
              setChanged(asked.id);
            } catch (e) {
              setFailed(errorText(e, `${asked.name} is still connected. Try again.`));
              throw e;
            }
          }}
        >
          {failed && <p className="ds-apps ds-apps__wrong" role="alert">{failed}</p>}
        </AlertDialog>
      )}
      <Announce wait={500}>{now ? `${now.name} is ${now.connected ? "connected" : "disconnected"}` : ""}</Announce>
      <Announce wait={500}>{page || loading || error || (!query && !category && show === "all") ? "" : `${plural(found.length, "app")} found`}</Announce>
    </section>
  );
}

const css = `
.ds-apps { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-apps :is(h2, p, ul) { margin: 0; }
.ds-apps ul { padding: 0; list-style: none; }
.ds-apps h2 { font-size: 20px; line-height: 28px; font-weight: 500; overflow-wrap: anywhere; border-radius: var(--ds-radius-sm); }
.ds-apps h2:focus { outline: none; }
.ds-apps h2:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-apps__top { display: grid; gap: 4px; margin-bottom: 16px; }
.ds-apps__top > p { color: var(--ds-muted); max-width: 60ch; }
.ds-apps__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 16px; }
.ds-apps .ds-apps__search { flex: 1 1 220px; min-width: 0; }
.ds-apps__split[data-kinds] { display: grid; grid-template-columns: 168px minmax(0, 1fr); align-items: start; gap: 24px; }
.ds-apps__kinds { display: grid; gap: 1px; }
.ds-apps__kinds > button { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; min-height: 32px; padding: 6px 10px; border: 0; border-radius: var(--ds-radius-sm); background: none; color: var(--ds-muted); font: inherit; text-align: start; cursor: pointer; transition: background-color var(--ds-dur-1) ease, color var(--ds-dur-1) ease; }
.ds-apps__kinds > button > span:first-child { min-width: 0; overflow-wrap: anywhere; }
.ds-apps__kinds > button > span + span { flex: none; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-apps__kinds > button[aria-checked="true"] { background: var(--ds-subtle-strong); color: var(--ds-ink); font-weight: 500; }
@media (hover: hover) { .ds-apps__kinds > button:not([aria-checked="true"]):hover { background: var(--ds-subtle); color: var(--ds-ink); } }
.ds-apps__kinds > button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-apps__cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 224px), 1fr)); grid-auto-rows: 1fr; gap: 12px; }
.ds-apps__cards > li { min-width: 0; }
.ds-apps .ds-apps__card { height: 100%; }
.ds-apps__card div:has(> h3) { grid-template-columns: minmax(0, 1fr); }
.ds-apps__card .ds-apps__by, .ds-apps__card h3 > button { display: block; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-apps__card .ds-apps__by { font-size: 12px; line-height: 16px; min-height: 16px; }
.ds-apps__face { display: grid; place-items: center; width: 32px; height: 32px; box-sizing: border-box; border-radius: var(--ds-radius); background: var(--ds-subtle); color: var(--ds-ink); }
.ds-apps__face b { font-weight: 500; }
/* Always two lines, so that every card is as high as the next */
.ds-apps__about { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; height: 40px; color: var(--ds-muted); }
.ds-apps .ds-apps__foot { flex-wrap: nowrap; margin-top: auto; }
.ds-apps__foot > div:first-child { display: flex; }
.ds-apps__foot > :first-child { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-apps__foot > button { flex: none; }
.ds-apps__card .ds-apps__locked { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-apps__on { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-apps__bone { display: flex; gap: 12px; }
.ds-apps__bone > :last-child { flex: 1; }
.ds-apps .ds-apps__more { display: flex; margin: 16px auto 0; }
.ds-apps .ds-apps__back { margin: 0 0 8px -8px; }
.ds-apps .ds-apps__page { gap: 16px; padding: 20px; }
.ds-apps__page > p { max-width: 68ch; overflow-wrap: anywhere; }
.ds-apps__who { display: flex; align-items: center; gap: 12px; }
.ds-apps__who > .ds-apps__face { flex: none; width: 40px; height: 40px; }
.ds-apps__who > div { flex: 1; min-width: 0; }
.ds-apps__who p { font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-apps__who > :last-child:not(div) { flex: none; }
.ds-apps__page > .ds-apps__problem { max-width: none; padding: 8px 12px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-apps__ways { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: 16px; }
.ds-apps__ways p { font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-apps__ways ul { display: grid; gap: 4px; margin-top: 6px; padding-inline-start: 14px; list-style: disc; overflow-wrap: anywhere; }
.ds-apps__ways li::marker { color: var(--ds-muted); }
.ds-apps__ways .ds-apps__nothing { margin-top: 6px; font-size: 13px; line-height: 20px; }
.ds-apps__ask { display: grid; gap: 12px; }
.ds-apps .ds-apps__wrong, .ds-apps.ds-apps__wrong { margin: 0; color: var(--ds-danger); overflow-wrap: anywhere; }
@container (max-width: 640px) {
  .ds-apps__split[data-kinds] { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .ds-apps__kinds { display: flex; gap: 4px; margin-inline: -4px; padding: 0 4px 4px; overflow-x: auto; scrollbar-width: none; }
  .ds-apps__kinds > button { flex: none; max-width: 220px; }
  .ds-apps__kinds > button > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}
@container (max-width: 440px) { .ds-apps .ds-apps__page { padding: 16px; } .ds-apps__page .ds-apps__who { flex-wrap: wrap; } }
@media (prefers-reduced-motion: reduce) { .ds-apps__kinds > button { transition: none; } }
`;
