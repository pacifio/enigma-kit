import { LayoutThreeColumnIcon, LayoutTwoColumnIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Kbd } from "@/components/ui/kbd-clean";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { AgentMark, Announce, keysTaken, plural, rankBy, useSize } from "@/kernel";
import { groupOf, type Entry } from "./entries";
import pictures from "./previews.json";
import { hrefOf } from "./site";

/*
 * The front page: one wall with a picture of everything. Every picture keeps its own height, and each card goes into
 * the column that is shortest so far. The heights are known beforehand, from `npm run previews`, so nothing jumps when
 * a picture arrives, and the cards stay in reading order for the keyboard and for screen readers.
 */

/** Height of a picture divided by its width, and 1 where the demo goes on below it */
const known = pictures as unknown as Record<string, [number, number]>;
const CAPTION = 56;
const GAP = 5;

/** Where each card goes: the first column that is shortest */
export function pack(heights: number[], columns: number, width: number, gap = GAP) {
  const ends = Array<number>(columns).fill(0);
  const across = (width - gap * (columns - 1)) / columns;
  const places = heights.map((h) => {
    const i = ends.indexOf(Math.min(...ends));
    const at = { x: i * (across + gap), y: ends[i], width: across, height: h };
    ends[i] += h + gap;
    return at;
  });
  return { places, height: Math.max(0, Math.max(...ends) - gap) };
}

export function Home({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState("");
  const [size, setSize] = useState<"small" | "large">("small");
  useLayoutEffect(() => { if (localStorage.getItem("cards") === "large") setSize("large"); }, []);
  const q = useDeferredValue(query).trim();
  const list = useMemo(() => rankBy(entries, q, (e) => ({ label: e.name, more: `${e.slug} ${groupOf(e)} ${e.about}` })), [entries, q]);

  const field = useRef<HTMLInputElement>(null);
  const wall = useRef<HTMLUListElement>(null);
  const { width: measured } = useSize(wall);
  // The HTML from the server has every card, for whoever reads it without a browser. They show once the width is known
  const width = measured || 1100;
  const most = Math.min(6, Math.max(1, Math.round(width / 370)));
  const columns = size === "large" ? Math.max(1, most - 1) : most;
  const { places, height } = useMemo(() => {
    const across = (width - GAP * (columns - 1)) / columns;
    return pack(list.map((e) => Math.round(across * (known[`${e.kind}-${e.slug}`]?.[0] ?? 0.66)) + CAPTION), columns, width);
  }, [list, columns, width]);

  // Cards glide when the person searches or changes their size, not while the window is being dragged
  const last = useRef(width);
  const glide = last.current === measured && measured > 0;
  useLayoutEffect(() => { last.current = measured; });

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || keysTaken(e)) return;
      e.preventDefault();
      field.current?.focus();
      field.current?.select();
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, []);

  const search = (next: string) => {
    setQuery(next);
    // Results begin right below the field, wherever on the wall somebody was
    const bar = field.current?.closest<HTMLElement>(".g-search");
    const view = bar?.closest<HTMLElement>(".ds-shell__view");
    const top = (bar?.previousElementSibling as HTMLElement | null)?.offsetHeight ?? 0;
    if (view && view.scrollTop > top) view.scrollTop = top;
  };

  return (
    <article className="g-home">
      <header className="g-hero">
        <span className="g-hero__marks" aria-hidden="true">{["lead", "scout", "coder", "tester", "writer"].map((id) => <AgentMark key={id} id={id} size={24} working />)}</span>
        <h1>Interfaces for AI Agents</h1>
        <p><span>{entries.length} components that show what agents do,</span> <span>what it costs and when they need you.</span></p>
        <p className="g-hero__thanks">Built on the MIT work of <a href="https://www.affectui.com/" target="_blank" rel="noreferrer">AffectUI</a> by Florian Höller and <a href="https://www.beautifului.dev/" target="_blank" rel="noreferrer">Beautiful UI</a> by Shane Levine.</p>
      </header>
      <div className="g-search" role="search">
        <HugeiconsIcon icon={Search01Icon} size={16} strokeWidth={1.5} />
        <input
          ref={field} type="search" aria-label="Search all components" placeholder="Search components…" value={query} autoComplete="off" spellCheck={false}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") search("");
            else if (e.key === "Enter" && q && list[0]) wall.current?.querySelector<HTMLElement>("a")?.click();
          }}
        />
        {q ? <span className="g-search__count">{list.length} of {entries.length}</span> : <Kbd keys="/" size="md" aria-hidden="true" />}
        {most > 1 && (
          <div className="g-search__size">
            <SegmentedControl
              variant="tray" size="sm" aria-label="Size of the cards" value={size} onChange={(v) => { setSize(v); localStorage.setItem("cards", v); }}
              options={[
                { value: "small", ariaLabel: "Small cards", icon: <HugeiconsIcon icon={LayoutThreeColumnIcon} size={14} strokeWidth={1.5} /> },
                { value: "large", ariaLabel: "Large cards", icon: <HugeiconsIcon icon={LayoutTwoColumnIcon} size={14} strokeWidth={1.5} /> },
              ]}
            />
          </div>
        )}
      </div>
      <div className="g-wall" data-filtered={q ? "" : undefined}>
        <ul ref={wall} style={{ height }} data-glide={glide || undefined} data-ready={measured > 0 || undefined}>
          {list.map((e, i) => <Card key={e.id} entry={e} at={places[i]} />)}
        </ul>
        {!list.length && <p className="g-wall__none">Nothing found for “{q}”.</p>}
      </div>
      <Announce>{q ? plural(list.length, "result", "results") : ""}</Announce>
    </article>
  );
}

function Card({ entry: e, at }: { entry: Entry; at: { x: number; y: number; width: number; height: number } }) {
  const [bare, setBare] = useState(false);
  const cut = known[`${e.kind}-${e.slug}`]?.[1];
  return (
    <li style={{ width: at.width, height: at.height, transform: `translate(${at.x}px, ${at.y}px)` }}>
      <a className="g-card" href={hrefOf(e.id)} title={e.about}>
        <span className="g-card__pic" data-cut={cut || undefined} aria-hidden="true">
          {bare ? <AgentMark id={e.slug} size={40} /> : ["light", "dark"].map((t) => <img key={t} data-theme-only={t} src={`/previews/${e.kind}-${e.slug}-${t}.webp`} alt="" loading="lazy" decoding="async" onError={() => setBare(true)} />)}
        </span>
        <span className="g-card__name">{e.name}</span>
        <span className="g-card__group">{groupOf(e)}</span>
      </a>
    </li>
  );
}
