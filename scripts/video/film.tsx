import { createRoot } from "react-dom/client";
import "../../tokens/tokens.css";
import "../../src/gallery/gallery.css";
import "./film.css";
import { entries, groupOf, type Entry } from "../../src/gallery/entries";
import { pack } from "../../src/gallery/home";
import pictures from "../../src/gallery/previews.json";
import { Stage } from "../../src/gallery/stage";

/*
 * The film about the kit. `film.seek(seconds)` puts every part where it belongs at that moment, so a frame looks the
 * same however often and in whatever order it is taken. Only the running components in the middle have a clock of
 * their own; render.mjs turns that one by hand. Names and numbers come from the catalog, so the film can't be out of date.
 */

const el = (cls: string, parent: Element, html = "") => {
  const e = document.createElement("div");
  e.className = cls;
  e.innerHTML = html;
  parent.append(e);
  return e;
};
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** 0 before `from`, 1 after `to`, soft at both ends */
const ease = (t: number, from: number, to: number) => { const x = clamp((t - from) / (to - from)); return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; };
const out = (t: number, from: number, to: number) => 1 - (1 - clamp((t - from) / (to - from))) ** 4;
const during = (t: number, from: number, to: number, fade = 0.3) => Math.min(ease(t, from, from + fade), 1 - ease(t, to - fade, to));

/* ---------- What there is ---------- */

const isAgent = (e: Entry) => e.kind === "component" && e.section === "Agents";
const families = [...Map.groupBy(entries.filter(isAgent), groupOf)].map(([name, list]) => ({ name, list })).sort((a, b) => b.list.length - a.list.length);
const agents = families.reduce((n, f) => n + f.list.length, 0);
const others = entries.filter((e) => !isAgent(e));
const is = {
  chat: (e: Entry) => e.kind === "component" && e.section === "Chat",
  app: (e: Entry) => e.kind === "component" && !isAgent(e) && e.section !== "Chat",
  block: (e: Entry) => e.kind === "block",
  extra: (e: Entry) => e.kind === "beautiful",
};
const rest = [
  { n: others.filter(is.app).length, what: "for the app around them" },
  { n: others.filter(is.extra).length, what: "extra, from Beautiful UI" },
  { n: others.filter(is.block).length, what: "whole blocks" },
  { n: others.filter(is.chat).length, what: "for chat" },
];
const order = [...families.flatMap((f) => f.list), ...others.filter(is.chat), ...others.filter(is.block), ...others.filter(is.app), ...others.filter(is.extra)];

/* ---------- When ---------- */

const LENGTH = families.map(({ list: { length: n } }) => (n > 20 ? 1.15 : n > 12 ? 0.95 : n > 8 ? 0.8 : n > 6 ? 0.65 : 0.5));
const T = { pull: 2.9, agents: 6.6, families: 8.2, rest: 0, live: 0, end: 0, over: 0 };
const beats = LENGTH.map((_, i) => T.families + LENGTH.slice(0, i).reduce((a, b) => a + b, 0));
T.rest = beats.at(-1)! + LENGTH.at(-1)! + 0.1;
T.live = T.rest + 2.6;
const SHOT = 2.3;
T.end = T.live + SHOT * 3;
T.over = T.end + 3.8;

/* ---------- The wall ---------- */

const film = document.getElementById("film")!;
const space = el("f-layer f-space", film);
const plane = el("f-plane", space);
const COLUMNS = 14;
const WIDE = 6200;
const { places, height } = pack(order.map((e) => (WIDE / COLUMNS) * ((pictures as unknown as Record<string, [number, number]>)[`${e.kind}-${e.slug}`]?.[0] ?? 0.66)), COLUMNS, WIDE, 22);
const tiles = order.map((entry, i) => {
  const at = places[i];
  const node = el("f-tile", plane, `<img alt="" src="/previews/${entry.kind}-${entry.slug}-dark.webp">`);
  Object.assign(node.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.width}px`, height: `${at.height}px` });
  return { entry, node, x: at.x + at.width / 2, y: at.y + at.height / 2, family: families.findIndex((f) => f.list.includes(entry)) };
});
/** On its turn a family leaves the wall and comes together, so that all of it is in the picture */
const groups = families.map((_, i) => {
  const mine = tiles.flatMap((t, n) => (t.family === i ? [{ t, h: places[n].height }] : []));
  const columns = mine.length > 20 ? 7 : mine.length > 12 ? 5 : mine.length > 4 ? (mine.length > 5 ? 4 : 3) : 2;
  const wide = columns * places[0].width + (columns - 1) * 22;
  const own = pack(mine.map((m) => m.h), columns, wide, 22);
  const x = clamp(mine.reduce((s, m) => s + m.t.x, 0) / mine.length, wide / 2, WIDE - wide / 2);
  const y = mine.reduce((s, m) => s + m.t.y, 0) / mine.length;
  return { x, y, scale: Math.min(1190 / wide, 760 / own.height, 1.15), to: new Map(mine.map((m, n) => [m.t, { x: x - wide / 2 + own.places[n].x + own.places[n].width / 2 - m.t.x, y: y - own.height / 2 + own.places[n].y + own.places[n].height / 2 - m.t.y }])) };
});

type Camera = { x: number; y: number; scale: number; rx: number; rz: number; at: number };
const between = (a: Camera, b: Camera, k: number) => Object.fromEntries(Object.keys(a).map((key) => [key, mix(a[key as keyof Camera], b[key as keyof Camera], k)])) as Camera;
/** `at` is where on the screen the point it looks at lies, from left to right */
function camera(t: number): Camera {
  const near: Camera = { x: 1500 + t * 520, y: 700 + t * 330, scale: 1.05, rx: 50, rz: -28, at: 0.5 };
  const whole: Camera = { x: WIDE / 2, y: height / 2 + (t - T.pull) * 60, scale: 0.36, rx: 54, rz: -34 + (t - T.pull) * 1.2, at: 0.64 };
  const upper = { ...whole, x: WIDE * 0.5, y: height * 0.27, scale: 0.46, rx: 50 };
  let c = between(near, whole, ease(t, T.pull - 0.5, T.pull + 1.9));
  c = between(c, upper, ease(t, T.agents - 0.2, T.agents + 1.2));
  beats.forEach((b, i) => {
    const drift = t - b;
    c = between(c, { x: groups[i].x + drift * 50, y: groups[i].y + drift * 35, scale: groups[i].scale, rx: 44, rz: -22 + (i % 2 ? 7 : 0), at: 0.655 }, out(t, b - 0.12, b + 0.42));
  });
  c = between(c, { ...whole, y: height * 0.55 + (t - T.rest) * 60, rz: -30 + (t - T.rest) * 1.5, scale: 0.4 }, ease(t, T.rest - 0.1, T.rest + 1));
  // Behind the end card it runs once more, close and slow
  if (t > T.live + 1) c = { x: 2500 + (t - T.end) * 140, y: 1900 + (t - T.end) * 90, scale: 0.8, rx: 50, rz: -28, at: 0.5 };
  return c;
}

/* ---------- Words ---------- */

const veil = el("f-layer f-veil", film);
const side = el("f-layer f-side", film);
el("f-layer f-vignette", film);
const title = el("f-layer f-mid", film, `<div class="f-title">Interfaces<br>for AI agents</div>`);
const count = el("f-count", film, `<div class="f-num"></div><div class="f-what"></div>`);
const breakdown = el("f-break", film, `<div class="f-num"></div><div class="f-what"></div><div class="f-rows">${families.map((f) => `<div class="f-row"><span>${f.name}</span><span>${f.list.length}</span></div>`).join("")}</div><div class="f-total"><span>Made for agents</span><span></span></div>`);
const rows = [...breakdown.querySelectorAll<HTMLElement>(".f-row")];
const more = el("f-rest", film, rest.map((r) => `<div><b>${r.n}</b><span>${r.what}</span></div>`).join(""));
const live = el("f-layer f-live", film);
const end = el("f-layer f-mid f-end", film, `<img alt="" src="/enigma.svg"><div class="f-title">Enigma Kit</div><code>npm install enigma-kit</code><p>enigma-kit.vercel.app</p><p>MIT. Built on the work of affectUI and Beautiful UI</p>`);
const text = (e: Element, s: string | number) => { if (e.textContent !== String(s)) e.textContent = String(s); };
const show = (e: HTMLElement, k: number, rise = 0) => Object.assign(e.style, { opacity: String(k), visibility: k > 0.001 ? "visible" : "hidden", translate: `0 ${rise * (1 - k)}px` });

/* ---------- Components that run ---------- */

const shots = [
  { id: "component/agent-tree", say: "See who is working on what", scale: 1.75 },
  { id: "component/trace-waterfall", say: "Find out where the time goes", scale: 1.04 },
  { id: "component/approval-card", say: "Step in when it matters", scale: 1.7 },
].map((s) => {
  const panel = el("f-panel", live, `<div class="f-panel__in"></div>`);
  return { ...s, panel, say: el("f-say", film, s.say) };
});
let ready = Promise.resolve();
/** Only the part of the film that shows them starts them */
function start() {
  ready = Promise.all(shots.map((s) => new Promise<void>((done) => createRoot(s.panel.firstElementChild!).render(<Stage entry={entries.find((e) => e.id === s.id)!} onReady={done} />)))).then(() => {});
  return ready;
}

/* ---------- One moment ---------- */

function seek(t: number) {
  const c = camera(t);
  plane.style.transform = `translate(${1920 * c.at}px, 540px) rotateX(${c.rx}deg) rotateZ(${c.rz}deg) scale(${c.scale}) translate(${-c.x}px, ${-c.y}px)`;
  const current = t >= T.families && t < T.rest ? beats.findLastIndex((b) => t >= b) : -1;
  const onlyAgents = ease(t, T.agents, T.agents + 0.7) * (1 - ease(t, T.rest, T.rest + 0.6));
  const wall = t < T.live + 1 ? 1 - ease(t, T.live - 0.35, T.live + 0.1) : 0.5 * ease(t, T.end, T.end + 0.8);
  space.style.opacity = String(wall);
  space.style.visibility = wall > 0.001 ? "visible" : "hidden";
  const begun = ease(t, T.families - 0.12, T.families + 0.2) * (1 - ease(t, T.rest, T.rest + 0.4));
  for (const x of tiles) {
    const up = x.family < 0 ? 0 : out(t, beats[x.family] - 0.1, beats[x.family] + 0.4) * (1 - ease(t, beats[x.family] + LENGTH[x.family] - 0.12, beats[x.family] + LENGTH[x.family] + 0.2));
    const base = x.family < 0 ? mix(1, 0.1, onlyAgents) : 1;
    x.node.style.opacity = String(Math.max(up, mix(base, Math.min(base, 0.2), begun)));
    const to = up > 0.001 && groups[x.family].to.get(x);
    x.node.style.transform = to ? `translate3d(${to.x * up}px, ${to.y * up}px, ${up * 110}px)` : "none";
    x.node.toggleAttribute("data-up", up > 0.4);
  }

  show(title, 1 - ease(t, T.pull - 0.5, T.pull));
  show(veil, Math.max(1 - ease(t, T.pull - 0.5, T.pull + 0.2), ease(t, T.end, T.end + 0.6)));
  show(side, during(t, T.pull + 0.1, T.live, 0.5));

  show(count, during(t, T.pull + 0.2, T.families - 0.05, 0.35), 24);
  const toAgents = ease(t, T.agents, T.agents + 0.7);
  text(count.children[0], Math.round(mix(mix(0, entries.length, out(t, T.pull + 0.2, T.pull + 2.2)), agents, toAgents)));
  text(count.children[1], toAgents > 0.5 ? "made for agents" : "components");

  show(breakdown, during(t, T.families - 0.05, T.rest + 0.1, 0.25));
  const i = Math.max(0, current);
  text(breakdown.children[0], families[i].list.length);
  text(breakdown.children[1], families[i].name);
  rows.forEach((r, n) => { r.style.opacity = n === i ? "1" : n < i ? "0.6" : "0.22"; });
  text(breakdown.querySelector(".f-total span:last-child")!, families.slice(0, i + 1).reduce((n, f) => n + f.list.length, 0));

  show(more, during(t, T.rest + 0.25, T.live, 0.3));
  [...more.children].forEach((r, n) => show(r as HTMLElement, ease(t, T.rest + 0.3 + n * 0.16, T.rest + 0.65 + n * 0.16), 24));

  shots.forEach((s, n) => {
    const from = T.live + n * SHOT;
    const k = out(t, from - 0.1, from + 0.75);
    const gone = ease(t, from + SHOT - 0.35, from + SHOT + 0.1);
    const seen = clamp((t - from + 0.1) / 0.3) * (1 - gone);
    const turn = (n % 2 ? 1 : -1) * (mix(46, 15, k) - (t - from) * 2.2);
    s.panel.style.visibility = seen > 0.001 ? "visible" : "hidden";
    s.panel.style.opacity = String(seen);
    s.panel.style.transform = `translate(-50%, -55%) translate3d(${(n % 2 ? 1 : -1) * mix(500, 0, k)}px, 0, ${mix(-900, 0, k) + gone * 500}px) rotateX(${mix(24, 9, k)}deg) rotateY(${turn}deg) scale(${s.scale})`;
    show(s.say, during(t, from + 0.15, from + SHOT, 0.28), 20);
  });

  show(end, ease(t, T.end + 0.15, T.end + 0.75), 30);
}

seek(0);
const loaded = Promise.all([...document.images].map((i) => i.decode())).then(() => {});
Object.assign(window, { film: { T, SHOT, seek, start, loaded, numbers: { all: entries.length, agents, families: families.map((f) => [f.name, f.list.length]), rest } } });
// Opened by hand, it plays: http://…/scripts/video/index.html?play
if (location.search.includes("play")) void Promise.all([loaded, start()]).then(() => {
  const zero = performance.now();
  const step = () => { seek(((performance.now() - zero) / 1000) % T.over); requestAnimationFrame(step); };
  step();
});
