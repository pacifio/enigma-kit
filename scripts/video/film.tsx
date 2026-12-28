import "../../tokens/tokens.css";
import "../../src/gallery/gallery.css";
import "./film.css";
import { entries, groupOf, type Entry } from "../../src/gallery/entries";
import { pack } from "../../src/gallery/home";
import pictures from "../../src/gallery/previews.json";
import { space, type Card, type Picture } from "./gl";

/*
 * The film about the kit. `film.seek(seconds)` puts every part where it belongs at that moment, so a frame looks the
 * same however often and in whatever order it is taken. gl.ts draws the cards; the words are HTML on top of them.
 * The pictures come from render.mjs. Names and numbers come from the catalog, so the film can't be out of date.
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

const LENGTH = families.map(({ list: { length: n } }) => (n > 20 ? 1.25 : n > 12 ? 1.1 : n > 8 ? 0.95 : n > 6 ? 0.85 : 0.75));
const T = { pull: 2.9, agents: 6.6, families: 8.2, rest: 0, live: 0, end: 0, over: 0 };
const beats = LENGTH.map((_, i) => T.families + LENGTH.slice(0, i).reduce((a, b) => a + b, 0));
T.rest = beats.at(-1)! + LENGTH.at(-1)! + 0.1;
T.live = T.rest + 2.6;
const SHOT = 2.7;
T.end = T.live + SHOT * 3;
T.over = T.end + 3.8;

/* ---------- The wall ---------- */

const film = document.getElementById("film")!;
const canvas = document.createElement("canvas");
film.append(canvas);
const stage = space(canvas, 1920, 1080, devicePixelRatio);
const COLUMNS = 14;
const WIDE = 6200;
const { places, height } = pack(order.map((e) => (WIDE / COLUMNS) * ((pictures as unknown as Record<string, [number, number]>)[`${e.kind}-${e.slug}`]?.[0] ?? 0.66)), COLUMNS, WIDE, 22);
const tiles = order.map((entry, i) => {
  const at = places[i];
  const src = `/shots/film/tiles/${entry.kind}-${entry.slug}-dark.webp`;
  return { entry, src, at, small: null as unknown as Picture, x: at.x + at.width / 2, y: at.y + at.height / 2, family: families.findIndex((f) => f.list.includes(entry)) };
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
    c = between(c, { x: groups[i].x + drift * 50, y: groups[i].y + drift * 35, scale: groups[i].scale, rx: 44, rz: -22 + (i % 2 ? 7 : 0), at: 0.655 }, out(t, b - 0.12, b + 0.36));
  });
  c = between(c, { ...whole, y: height * 0.55 + (t - T.rest) * 60, rz: -30 + (t - T.rest) * 1.5, scale: 0.4 }, ease(t, T.rest - 0.1, T.rest + 1));
  // Behind the end card it runs once more, close and slow
  if (t > T.live + 1) c = { x: 2500 + (t - T.end) * 140, y: 1900 + (t - T.end) * 90, scale: 0.8, rx: 50, rz: -28, at: 0.5 };
  return c;
}

/* ---------- Words ---------- */

const title = el("f-layer f-mid", film, `<div class="f-title">Interfaces<br>for AI agents</div>`);
const count = el("f-count", film, `<div class="f-num"></div><div class="f-what"></div>`);
const breakdown = el("f-break", film, `<div class="f-num"></div><div class="f-what"></div><div class="f-rows">${families.map((f) => `<div class="f-row"><span>${f.name}</span><span>${f.list.length}</span></div>`).join("")}</div><div class="f-total"><span>Made for agents</span><span></span></div>`);
const rows = [...breakdown.querySelectorAll<HTMLElement>(".f-row")];
const more = el("f-rest", film, rest.map((r) => `<div><b>${r.n}</b><span>${r.what}</span></div>`).join(""));
const end = el("f-layer f-mid f-end", film, `<img alt="" src="/enigma.svg"><div class="f-title">Enigma Kit</div><code>npm install enigma-kit</code><p>enigma.pacifio.dev</p><p>MIT. Built on the work of affectUI and Beautiful UI</p>`);
const text = (e: Element, s: string | number) => { if (e.textContent !== String(s)) e.textContent = String(s); };
const show = (e: HTMLElement, k: number, rise = 0) => Object.assign(e.style, { opacity: String(k), visibility: k > 0.001 ? "visible" : "hidden", translate: `0 ${rise * (1 - k)}px` });

/* ---------- Components that run ---------- */

const FILMED = 60;
const shots = [
  { id: "tree", say: "See who is working on what", scale: 1.85 },
  { id: "trace", say: "Find out where the time goes", scale: 1.42 },
  { id: "approval", say: "Step in when it matters", scale: 2 },
].map((s, n) => ({ ...s, from: T.live + n * SHOT, say: el("f-say", film, s.say) }));

/* ---------- Pictures ---------- */

// Every card is there in small. The few that are close to the camera are drawn from the full picture
const SMALL = 640;
// A few at a time: all of them at once would be 2 GB of open pictures
const waiting = [...tiles];
const loaded = Promise.all(Array.from({ length: 6 }, async () => {
  for (let x = waiting.shift(); x; x = waiting.shift()) x.small = await stage.load(x.src, SMALL);
})).then(() => {});
const large = new Map<string, { picture: Promise<Picture>; used: number }>();
let moment = 0;
function sharp(src: string) {
  const picture = large.get(src)?.picture ?? stage.load(src);
  large.delete(src);
  large.set(src, { picture, used: moment });
  return picture;
}
/** Forgets the full pictures that were not needed for the longest time, but none that is on the screen */
async function forget(keep: number) {
  for (const [src, x] of large) {
    if (large.size <= keep || x.used === moment) break;
    large.delete(src);
    stage.drop(await x.picture);
  }
}
/** How many pixels of the film a card is wide, or 0 when it is outside of the picture */
function span(m: DOMMatrix, w: number, h: number) {
  const [a, b, c, d] = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => { const p = m.transformPoint({ x, y }); return p.w > 0.05 ? { x: p.x / p.w, y: p.y / p.w } : null; });
  if (!a || !b || !c || !d) return Infinity;
  const [xs, ys] = [[a.x, b.x, c.x, d.x], [a.y, b.y, c.y, d.y]];
  if (Math.min(...xs) > 960 || Math.max(...xs) < -960 || Math.min(...ys) > 540 || Math.max(...ys) < -540) return 0;
  return Math.max(Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(c.x - d.x, c.y - d.y)) * devicePixelRatio;
}

/* ---------- One moment ---------- */

async function seek(t: number) {
  moment++;
  const cards: (Omit<Card, "picture"> & { picture: Card["picture"] | Promise<Card["picture"]>; up: number })[] = [];
  const c = camera(t);
  const plane = new DOMMatrix(`perspective(2400px) translate(${1920 * c.at - 960}px, 0px) rotateX(${c.rx}deg) rotateZ(${c.rz}deg) scale(${c.scale}) translate(${-c.x}px, ${-c.y}px)`);
  const onlyAgents = ease(t, T.agents, T.agents + 0.7) * (1 - ease(t, T.rest, T.rest + 0.6));
  const wall = t < T.live + 1 ? 1 - ease(t, T.live - 0.35, T.live + 0.1) : 0.5 * ease(t, T.end, T.end + 0.8);
  const begun = ease(t, T.families - 0.12, T.families + 0.2) * (1 - ease(t, T.rest, T.rest + 0.4));
  if (wall > 0.001) for (const x of tiles) {
    const up = x.family < 0 ? 0 : out(t, beats[x.family] - 0.1, beats[x.family] + 0.34) * (1 - ease(t, beats[x.family] + LENGTH[x.family] - 0.16, beats[x.family] + LENGTH[x.family] + 0.08));
    const base = x.family < 0 ? mix(1, 0.1, onlyAgents) : 1;
    const to = up > 0.001 && groups[x.family].to.get(x);
    const matrix = plane.translate(x.at.x + (to ? to.x * up : 0), x.at.y + (to ? to.y * up : 0), up * 110);
    const wide = span(matrix, x.at.width, x.at.height);
    if (!wide) continue;
    const alpha = wall * Math.max(up, mix(base, Math.min(base, 0.22), begun));
    cards.push({ matrix, width: x.at.width, height: x.at.height, alpha, up, radius: 18, border: 2, line: mix(0.25, 0.56, up), gain: mix(1.9, 2.3, up), picture: wide > SMALL && alpha > 0.05 ? sharp(x.src) : x.small });
  }

  show(title, 1 - ease(t, T.pull - 0.5, T.pull));

  show(count, during(t, T.pull + 0.2, T.families - 0.05, 0.35), 24);
  const toAgents = ease(t, T.agents, T.agents + 0.7);
  text(count.children[0], Math.round(mix(mix(0, entries.length, out(t, T.pull + 0.2, T.pull + 2.2)), agents, toAgents)));
  text(count.children[1], toAgents > 0.5 ? "made for agents" : "components");

  show(breakdown, during(t, T.families - 0.05, T.rest + 0.1, 0.25));
  // The last one stays while the list fades out
  const i = Math.max(0, beats.findLastIndex((b) => t >= b));
  text(breakdown.children[0], families[i].list.length);
  text(breakdown.children[1], families[i].name);
  rows.forEach((r, n) => { r.style.opacity = n === i ? "1" : n < i ? "0.6" : "0.22"; });
  text(breakdown.querySelector(".f-total span:last-child")!, families.slice(0, i + 1).reduce((n, f) => n + f.list.length, 0));

  show(more, during(t, T.rest + 0.25, T.live, 0.3));
  [...more.children].forEach((r, n) => show(r as HTMLElement, ease(t, T.rest + 0.3 + n * 0.16, T.rest + 0.65 + n * 0.16), 24));

  for (const [n, s] of shots.entries()) {
    const past = t - s.from;
    const k = out(past, -0.1, 0.85);
    const gone = ease(past, SHOT - 0.35, SHOT + 0.1);
    const seen = clamp((past + 0.1) / 0.3) * (1 - gone);
    show(s.say, during(t, s.from + 0.15, s.from + SHOT, 0.28), 20);
    if (seen < 0.001) continue;
    const frame = Math.max(0, Math.round((past + 0.1) * FILMED));
    const picture = await sharp(`/shots/film/takes/${s.id}/${String(frame).padStart(4, "0")}.png`);
    // Filmed with four pixels to one
    const [w, h] = [picture.width / 4, picture.height / 4];
    const way = n % 2 ? 1 : -1;
    const matrix = new DOMMatrix(`perspective(2400px) translate3d(${way * mix(500, 0, k)}px, -56px, ${mix(-900, 0, k) + past * 26 + gone * 420}px) rotateX(${mix(24, 10, k)}deg) rotateY(${way * (mix(46, 17, k) - past * 4)}deg) scale(${s.scale}) translate(${-w / 2}px, ${-h / 2}px)`);
    cards.push({ matrix, width: w, height: h, alpha: seen, up: 2 + n, radius: 0, border: 0, line: 0, gain: 1.35, picture });
  }

  show(end, ease(t, T.end + 0.15, T.end + 0.75), 30);

  const ready = await Promise.all(cards.sort((a, b) => a.up - b.up).map(async (x) => ({ ...x, picture: await x.picture })));
  stage.draw(ready, {
    side: during(t, T.pull + 0.1, T.live + 0.6, 0.5),
    ends: t > T.live && t < T.end ? 0 : 1,
    veil: Math.max(1 - ease(t, T.pull - 0.5, T.pull + 0.2), ease(t, T.end, T.end + 0.6)),
  }, [5 / 255, 5 / 255, 5 / 255]);
  await forget(48);
}

const fonts = Promise.all([...document.images].map((i) => i.decode()));
Object.assign(window, { film: { T, SHOT, FILMED, seek, loaded: Promise.all([loaded, fonts]).then(() => {}), takes: shots.map((s) => s.id), numbers: { all: entries.length, agents, families: families.map((f) => [f.name, f.list.length]), rest } } });
// Opened by hand, it plays: http://…/scripts/video/index.html?play
if (location.search.includes("play")) void loaded.then(async () => {
  const zero = performance.now();
  for (;;) {
    await seek(((performance.now() - zero) / 1000) % T.over);
    await new Promise(requestAnimationFrame);
  }
});
