"use client";

import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { agentColor, AgentMark, Announce, bent, boxStep, cx, DIAGRAM_FROM, DiagramHead, formatDuration, Hidden, listed, NodeDetails, NodeMore, plural, StatusGlyph, StatusTag, Style, useAction, useControllable, useNodeBoxes, useRoving, useSize, Wire, WireLayer, type Box, type Fact, type Point, type RunStatus } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Metro Map – a run of several agents as a metro map: every agent a line, every step a station, an interchange
 * where work is handed over, and a train on each line that is moving.
 * Built for this kit from specs/components/agent-metro-map.md.
 *
 * You give each station a cell, everything else is worked out by `layoutMetro`. What was hard is the names. A name may
 * lie on no line, no station and no other name, whatever its size. So the names are measured first, each looks for a
 * free place around its station, and if one finds none the rows move apart and all of them look again.
 */

export type MetroStation = {
  id: string;
  label: string;
  /** Its cell: a column per step, a row per line. Halves are fine. Without a number the station is left out */
  col: number;
  row: number;
  /** Where its name goes if there is room. Otherwise it finds a place by itself */
  labelSide?: "below" | "above" | "right" | "left";
  /** Whether it is behind or ahead follows from the trains */
  status?: "waiting" | "failed";
  /** What happens here. In its details */
  detail?: string;
  /** Ms it took */
  duration?: number;
};
export type MetroLine = {
  /** The agent's id */
  id: string;
  name: string;
  model?: string;
  /** Ids of its stations, in the order it calls at them */
  stations: string[];
  /** The station its train is at. Unknown or left out, the first one */
  at?: string;
  /** Idle, unless there is an `at`. Idle has no train yet, done has none any more */
  status?: "running" | "done" | "idle";
  color?: string;
};
export type MetroOpen = { station: string } | { line: string } | null;

export type AgentMetroMapProps = {
  stations: MetroStation[];
  lines: MetroLine[];
  title?: string;
  /** With one of these a waiting station can be decided in its details. Take `status` off the station then */
  onApprove?: (station: MetroStation) => void | Promise<unknown>;
  onReject?: (station: MetroStation) => void | Promise<unknown>;
  /** The station or line whose details are open */
  open?: MetroOpen;
  defaultOpen?: MetroOpen;
  onOpenChange?: (open: MetroOpen) => void;
  /** Lines shown at once in the narrow list */
  limit?: number;
  loading?: boolean;
  className?: string;
};

/* ---------- The map ---------- */

const LINE = 4;
/** Lines side by side: their width plus two */
const LANE = LINE + 2;
const COL = { min: 88, max: 168 };
const ROW = 80;
const TRAIN = 22;
/** Each further train at the same station shows this much */
const TRAIN_STEP = 14;
/** Around a name */
const AIR = 3;

type Size = { width: number; height: number };
export type MetroPlace = {
  /** The middle of each station and the size of its mark, which spans all lines that call there */
  stations: Map<string, Point & Size>;
  /** Where each name goes. One that is missing here found no place */
  labels: Map<string, Box & { side: "center" | "start" | "end" }>;
  /** Per line, the way from each of its stations to the next */
  lines: Map<string, Point[][]>;
  width: number;
  height: number;
};

const pairs = (points: Point[]) => points.slice(1).map((p, i): [Point, Point] => [points[i], p]);
const long = ([a, b]: [Point, Point]) => Math.hypot(b.x - a.x, b.y - a.y);
const unit = (s: [Point, Point]): Point => { const l = long(s) || 1; return { x: (s[1].x - s[0].x) / l, y: (s[1].y - s[0].y) / l }; };
const side = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
/** How far two pieces run on top of each other */
function shared(s: [Point, Point], t: [Point, Point]): number {
  const u = unit(s);
  const off = (p: Point) => Math.abs((p.x - s[0].x) * -u.y + (p.y - s[0].y) * u.x);
  if (off(t[0]) > 1 || off(t[1]) > 1) return 0;
  const on = (p: Point) => (p.x - s[0].x) * u.x + (p.y - s[0].y) * u.y;
  const [from, to] = [on(t[0]), on(t[1])].sort((a, b) => a - b);
  return Math.max(0, Math.min(long(s), to) - Math.max(0, from));
}
const cross = (s: [Point, Point], t: [Point, Point]) => side(...s, t[0]) * side(...s, t[1]) < -1 && side(...t, s[0]) * side(...t, s[1]) < -1;
const distance = (p: Point, [a, b]: [Point, Point]) => {
  const l = long([a, b]) ** 2 || 1;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l));
  return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
};
/** Whether a piece of line runs through a box, `room` px around it included */
export function runsThrough([a, b]: [Point, Point], box: Box, room = 0): boolean {
  let [from, to] = [0, 1];
  for (const [p, d, low, high] of [[a.x, b.x - a.x, box.x - room, box.x + box.width + room], [a.y, b.y - a.y, box.y - room, box.y + box.height + room]]) {
    if (!d) { if (p <= low || p >= high) return false; continue; }
    const [near, far] = [(low - p) / d, (high - p) / d].sort((x, y) => x - y);
    from = Math.max(from, near);
    to = Math.min(to, far);
  }
  return from < to;
}
const meet = (a: Box, b: Box, room = 0) => a.x < b.x + b.width + room && b.x < a.x + a.width + room && a.y < b.y + b.height + room && b.y < a.y + a.height + room;

/** Ways from a to b in steps of 45 degrees, the calmest first. `a` is left of `b`, or above it */
function ways(a: Point, b: Point): Point[][] {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const [h, s] = [Math.abs(dy), Math.sign(dy)];
  if (h < 0.5 || dx < 0.5) {
    // Straight, or in a bow around what stands in between
    const q = Math.min(36, Math.max(dx, h) / 3);
    const bow = (k: number) => (h < 0.5 ? [a, { x: a.x + q, y: a.y + k * q }, { x: b.x - q, y: b.y + k * q }, b] : [a, { x: a.x + k * q, y: a.y + q }, { x: b.x + k * q, y: b.y - q }, b]);
    return [[a, b], bow(-1), bow(1)];
  }
  const [d, rest] = [Math.min(dx, h), Math.abs(dx - h)];
  return [0.5, 0, 1, 0.25, 0.75].map((t) => {
    const points = dx >= h
      ? [a, { x: a.x + rest * t, y: a.y }, { x: a.x + rest * t + d, y: b.y }, b]
      : [a, { x: a.x + d * t, y: a.y + s * d * t }, { x: a.x + d * t, y: a.y + s * (d * t + rest) }, b];
    return points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.5);
  });
}
/** The same way, `by` px to its right-hand side */
const beside = (points: Point[], by: number) => points.map((p, i) => {
  const [n, m] = [points[i - 1] ? unit([points[i - 1], p]) : unit([p, points[i + 1]]), points[i + 1] ? unit([p, points[i + 1]]) : unit([points[i - 1], p])];
  const k = by / (1 + n.x * m.x + n.y * m.y);
  return { x: p.x - (n.y + m.y) * k, y: p.y + (n.x + m.x) * k };
});

/** Drops what can't be drawn: repeated ids, stations without a cell, stops that don't exist. Two in one cell: the later one moves down */
export function readMetro(stations: MetroStation[], lines: MetroLine[]): { stations: MetroStation[]; lines: MetroLine[] } {
  const kept = new Map<string, MetroStation>();
  const cells = new Set<string>();
  for (const s of stations) {
    if (kept.has(s.id) || !Number.isFinite(s.col) || !Number.isFinite(s.row)) continue;
    let { row } = s;
    while (cells.has(`${s.col} ${row}`)) row += 1;
    cells.add(`${s.col} ${row}`);
    kept.set(s.id, { ...s, row });
  }
  const seen = new Set<string>();
  return {
    stations: [...kept.values()],
    lines: lines.filter((l) => !seen.has(l.id) && seen.add(l.id)).map((l) => {
      const known = l.stations.filter((id) => kept.has(id));
      return { ...l, stations: known.filter((id, i) => id !== known[i - 1]) };
    }),
  };
}

/** How many stations of its line a train has reached: -1 before it starts, the last one once it is done */
export function reached(line: MetroLine): number {
  const status = line.status ?? (line.at === undefined ? "idle" : "running");
  return status === "idle" ? -1 : status === "done" ? line.stations.length - 1 : Math.max(0, line.stations.indexOf(line.at ?? ""));
}

function draw(stations: MetroStation[], lines: MetroLine[], sizes: Map<string, Size>, col: number, row: number): MetroPlace {
  const cell = new Map(stations.map((s) => [s.id, { x: s.col * col, y: s.row * row }]));

  /* Every stretch once, whichever way and however often it is used */
  type Stretch = { a: string; b: string; lines: number[]; way: Point[] };
  const stretches = new Map<string, Stretch>();
  const of = (from: string, to: string) => {
    const [p, q] = [cell.get(from)!, cell.get(to)!];
    const turned = p.x > q.x || (p.x === q.x && p.y > q.y);
    return { key: turned ? `${to}\n${from}` : `${from}\n${to}`, turned };
  };
  lines.forEach((l, n) => l.stations.slice(1).forEach((to, i) => {
    const { key, turned } = of(l.stations[i], to);
    const s = stretches.get(key) ?? { a: turned ? to : l.stations[i], b: turned ? l.stations[i] : to, lines: [], way: [] };
    if (!s.lines.includes(n)) s.lines.push(n);
    stretches.set(key, s);
  }));

  /* The straight ones first, then the others where they are in nobody's way */
  const drawn: Stretch[] = [];
  const bends = (s: Stretch) => ways(cell.get(s.a)!, cell.get(s.b)!)[0].length;
  for (const s of [...stretches.values()].sort((x, y) => bends(x) - bends(y))) {
    let least = Infinity;
    ways(cell.get(s.a)!, cell.get(s.b)!).forEach((way, i) => {
      const mine = pairs(way);
      const theirs = drawn.flatMap((o) => pairs(o.way));
      const blocked = [...cell].filter(([id, p]) => id !== s.a && id !== s.b && mine.some((m) => distance(p, m) < TRAIN / 2 + LANE)).length;
      const cost = blocked * 10_000 + mine.reduce((sum, m) => sum + theirs.reduce((t, o) => t + shared(m, o) * 3 + (cross(m, o) ? 60 : 0), 0), 0) + i * 4 + (bends(s) === 2 && i ? 200 : 0);
      if (cost < least) [least, s.way] = [cost, way];
    });
    drawn.push(s);
  }

  /* Side by side: lines on one stretch, and on stretches that run on top of each other for a while */
  const bundle = new Map(drawn.map((s) => [s, s]));
  const head = (s: Stretch): Stretch => (bundle.get(s) === s ? s : head(bundle.get(s)!));
  // Who comes from the right or turns off to the right goes on the right, so nobody has to cross over
  const lean = (n: number, s: Stretch, piece: [Point, Point]) => {
    const { stations: calls } = lines[n];
    const next = calls.flatMap((id, i) => (id === s.a || id === s.b ? [calls[i - 1], calls[i + 1]] : [])).filter((id) => id && id !== s.a && id !== s.b).map((id) => cell.get(id)!);
    const points = [...s.way, ...next];
    return points.reduce((sum, p) => sum + side(...piece, p), 0) / points.length / long(piece);
  };
  const right = new Map<number, number>();
  drawn.forEach((s, i) => drawn.slice(i).forEach((o) => {
    const piece = s === o ? pairs(s.way)[0] : pairs(s.way).find((m) => pairs(o.way).some((n) => shared(m, n) > 2));
    if (!piece) return;
    if (head(s) !== head(o)) bundle.set(head(o), head(s));
    for (const n of s.lines) for (const m of o.lines) {
      const by = n === m ? 0 : Math.sign(Math.round(lean(n, s, piece) - lean(m, o, piece)));
      right.set(n, (right.get(n) ?? 0) + by);
      right.set(m, (right.get(m) ?? 0) - by);
    }
  }));
  const lanes = new Map<Stretch, number[]>();
  for (const s of drawn) lanes.set(head(s), [...new Set([...(lanes.get(head(s)) ?? []), ...s.lines])]);
  for (const all of lanes.values()) all.sort((x, y) => (right.get(x) ?? 0) - (right.get(y) ?? 0) || x - y);
  const paths = new Map(lines.map((l, n) => [l.id, l.stations.slice(1).map((to, i) => {
    const { key, turned } = of(l.stations[i], to);
    const s = stretches.get(key)!;
    const all = lanes.get(head(s))!;
    const way = beside(s.way, (all.indexOf(n) - (all.length - 1) / 2) * LANE);
    return turned ? way.reverse() : way;
  })]));

  /* A station spans all lines where they come in */
  const places = new Map(stations.map((s): [string, Point & Size] => {
    const ends = lines.flatMap((l) => l.stations.flatMap((id, i) => (id === s.id ? [paths.get(l.id)![i - 1]?.at(-1), paths.get(l.id)![i]?.[0]] : []))).filter((p) => !!p);
    if (!ends.length) ends.push(cell.get(s.id)!);
    const [xs, ys] = [ends.map((p) => p.x), ends.map((p) => p.y)];
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return [s.id, { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left + 12, height: bottom - top + 12 }];
  }));

  /* Names: first those with the least choice */
  const strokes = [...paths.values()].flat().flatMap(pairs);
  // Room for a train of every line, so that no name jumps when one comes in
  const zones = new Map(stations.map((s): [string, Box] => {
    const p = places.get(s.id)!;
    const calls = lines.filter((l) => l.stations.includes(s.id)).length;
    const [width, height] = [Math.max(p.width, TRAIN + Math.max(0, calls - 1) * TRAIN_STEP), Math.max(p.height, TRAIN)];
    return [s.id, { x: p.x - width / 2, y: p.y - height / 2, width, height }];
  }));
  const choice = stations.map((s) => {
    const { width, height } = sizes.get(s.id) ?? { width: 0, height: 0 };
    const [z, p] = [zones.get(s.id)!, places.get(s.id)!];
    const [up, down, left, right] = [z.y - AIR - height, z.y + z.height + AIR, z.x - AIR - width, z.x + z.width + AIR];
    const spots = [
      { at: "below", x: p.x - width / 2, y: down, side: "center" }, { at: "above", x: p.x - width / 2, y: up, side: "center" },
      { at: "right", x: right, y: p.y - height / 2, side: "start" }, { at: "left", x: left, y: p.y - height / 2, side: "end" },
      { at: "", x: p.x + 4, y: down, side: "start" }, { at: "", x: p.x - 4 - width, y: down, side: "end" }, { at: "", x: p.x + 4, y: up, side: "start" }, { at: "", x: p.x - 4 - width, y: up, side: "end" },
    ] as const;
    const free = [...spots].sort((a, b) => Number(b.at === s.labelSide) - Number(a.at === s.labelSide)).map(({ at: _, ...b }) => ({ ...b, width, height }))
      .filter((b) => !strokes.some((m) => runsThrough(m, b, LINE / 2 + AIR)) && ![...zones.values()].some((o) => meet(b, o, 1)));
    return { id: s.id, free };
  }).sort((a, b) => a.free.length - b.free.length);
  const labels: MetroPlace["labels"] = new Map();
  for (const { id, free } of choice) {
    const spot = free.find((b) => ![...labels.values()].some((o) => meet(b, o, 6)));
    if (spot) labels.set(id, spot);
  }

  /* Everything to the top left corner */
  const all = [...zones.values(), ...labels.values(), ...strokes.flat().map((p) => ({ x: p.x - LINE, y: p.y - LINE, width: LINE * 2, height: LINE * 2 }))];
  const [x, y] = [Math.min(...all.map((b) => b.x)) - 2, Math.min(...all.map((b) => b.y)) - 2];
  const move = <T extends Point>(p: T): T => ({ ...p, x: p.x - x, y: p.y - y });
  return {
    stations: new Map([...places].map(([id, p]) => [id, move(p)])),
    labels: new Map([...labels].map(([id, b]) => [id, move(b)])),
    lines: new Map([...paths].map(([id, l]) => [id, l.map((way) => way.map(move))])),
    width: Math.max(...all.map((b) => b.x + b.width)) + 2 - x,
    height: Math.max(...all.map((b) => b.y + b.height)) + 2 - y,
  };
}

/**
 * Stations and lines from `readMetro`, and the size of each name, to places in px. The columns share the width as far
 * as it goes; a map wider than `width` has to scroll. No name in the result lies on a line, a station or another name:
 * where there is no room the rows move apart, then the columns, and a name that still finds none is left out.
 */
export function layoutMetro({ stations, lines, sizes, width }: { stations: MetroStation[]; lines: MetroLine[]; sizes: Map<string, Size>; width: number }): MetroPlace {
  if (!stations.length) return { stations: new Map(), labels: new Map(), lines: new Map(), width: 0, height: 0 };
  const cols = stations.map((s) => s.col);
  const span = Math.max(...cols) - Math.min(...cols);
  let best: MetroPlace | undefined;
  for (const wider of [1, 1.3, 1.6]) {
    for (const taller of [1, 1.2, 1.45, 1.75, 2.1]) {
      let col = span ? Math.max(COL.min, Math.min(COL.max, width / span)) : COL.max;
      let place = draw(stations, lines, sizes, col * wider, ROW * taller);
      // The names at both ends stick out, and how far shows only once they have a place
      for (let i = 0; i < 3 && place.width > width && col > COL.min; i++) {
        col = Math.max(COL.min, col - (place.width - width) / span - 0.5);
        place = draw(stations, lines, sizes, col * wider, ROW * taller);
      }
      if (!best || place.labels.size > best.labels.size) best = place;
      if (best.labels.size === stations.length) return best;
    }
  }
  return best!;
}

/* ---------- The picture ---------- */

const keyOf = (open: MetroOpen) => (open ? ("station" in open ? `station ${open.station}` : `line ${open.line}`) : null);
const BONES = {
  stations: [[0, 1], [1, 1], [2, 0], [2, 2], [3, 1]].map(([col, row]): MetroStation => ({ id: `${col} ${row}`, label: "", col, row })),
  lines: [["0 1", "1 1", "2 0", "3 1"], ["1 1", "2 2", "3 1"]].map((stations, i): MetroLine => ({ id: `${i}`, name: "", stations })),
};

export function AgentMetroMap({ stations: givenStations, lines: givenLines, title = "Run", onApprove, onReject, open: openProp, defaultOpen = null, onOpenChange, limit = 4, loading, className }: AgentMetroMapProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [open, setOpen] = useControllable<MetroOpen>(openProp, defaultOpen, onOpenChange);
  const [from, setFrom] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const bones = !!loading && !givenStations.length;
  const { stations, lines } = useMemo(() => (bones ? BONES : readMetro(givenStations, givenLines)), [bones, givenStations, givenLines]);
  const roving = useRoving(lines.length, { orientation: "both" });
  const colors = new Map(lines.map((l, i) => [l.id, bones ? "var(--ds-border-strong)" : l.color ?? agentColor(i)]));
  const station = (id: string) => stations.find((s) => s.id === id);

  /* ---- A train that has moved on rides there ---- */
  const now = new Map(lines.map((l) => [l.id, reached(l)]));
  const [ride, setRide] = useState({ at: now, from: new Map<string, number>(), count: 0 });
  if ([...now].some(([id, i]) => ride.at.get(id) !== i) || ride.at.size !== now.size) {
    // Only from a station it was at. A line that starts, or is new, simply is there
    const left = [...now].filter(([id, i]) => (ride.at.get(id) ?? -1) >= 0 && i >= 0 && ride.at.get(id) !== i).map(([id]): [string, number] => [id, ride.at.get(id)!]);
    setRide({ at: now, from: new Map(left), count: ride.count + 1 });
  }

  /* ---- Names have to be measured before they find a place ---- */
  const [measured] = useNodeBoxes(canvas, `${wide}|${bones}|${stations.map((s) => s.id).join("\n")}`);
  const sizes = stations.map((s) => { const b = measured.get(s.id); return `${b?.width ?? 0} ${b?.height ?? 0}`; }).join();
  // Only what changes the map: a train that moves on, or a station that waits, doesn't lay it out again
  const shape = JSON.stringify([stations.map((s) => [s.id, s.col, s.row, s.labelSide]), lines.map((l) => [l.id, l.stations])]);
  const place = useMemo(() => layoutMetro({ stations, lines, width, sizes: new Map(stations.map((s) => [s.id, measured.get(s.id) ?? { width: 0, height: 0 }])) }), [shape, width, sizes]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- What belongs to the one under the pointer. An open one holds it ---- */
  const at = over ?? keyOf(open);
  const lit = new Set(lines.filter((l) => at === `line ${l.id}` || l.stations.some((id) => at === `station ${id}`)).map((l) => l.id));
  const dim = (ids: string[]) => (lit.size > 0 && !ids.some((id) => lit.has(id))) || undefined;
  const through = (id: string) => lines.filter((l) => l.stations.includes(id));

  /* ---- Words ---- */
  const stateOf = (l: MetroLine): { word: string; status: RunStatus } => {
    const i = now.get(l.id)!;
    const here = station(l.stations[i]);
    if (i < 0 || !here) return { word: "Not started", status: "queued" };
    if (here.status === "failed") return { word: `Failed at ${here.label}`, status: "failed" };
    if (l.status === "done") return { word: "Done", status: "done" };
    return here.status === "waiting" ? { word: `Needs you at ${here.label}`, status: "waiting" } : { word: `At ${here.label}`, status: "running" };
  };
  const trains = (id: string) => lines.filter((l) => l.status !== "done" && now.get(l.id)! >= 0 && l.stations[now.get(l.id)!] === id);
  const statusOf = (s: MetroStation): RunStatus => s.status ?? (trains(s.id).length ? "running" : through(s.id).length && through(s.id).every((l) => now.get(l.id)! >= l.stations.lastIndexOf(s.id)) ? "done" : "queued");
  const WORD: Partial<Record<RunStatus, string>> = { queued: "Ahead", running: "Now", waiting: "Needs you", failed: "Failed", done: "Done" };
  const says = (s: MetroStation) => {
    const [lined, here] = [through(s.id), trains(s.id)];
    return [s.label, lined.length > 1 && "interchange", lined.length > 0 && `${listed(lined.map((l) => l.name))} ${lined.length > 1 ? "lines" : "line"}`, here.length > 0 && `${listed(here.map((l) => l.name))} ${here.length > 1 ? "are" : "is"} here`, statusOf(s) !== "running" && WORD[statusOf(s)]].filter(Boolean).join(", ");
  };
  const count = (status: string) => stations.filter((s) => s.status === status).length;
  const going = lines.filter((l) => stateOf(l).status === "running").length;
  const summary = !lines.length ? "" : [plural(lines.length, "line"), count("waiting") && `${count("waiting")} ${count("waiting") > 1 ? "need" : "needs"} you`, count("failed") && `${count("failed")} failed`, going ? `${going} running` : lines.every((l) => stateOf(l).status === "done") && "all done"].filter(Boolean).join(", ");

  /* ---- Keyboard: the stations are one stop, and arrows go to the one that lies there ---- */
  const show = (next: MetroOpen, source: string | null = null) => { setFrom(source); setOpen(next); };
  const shownLines = all || lines.length <= limit + 1 ? lines : lines.slice(0, limit);
  // In the list a station stands under each of its lines
  const order = wide ? [...stations].sort((a, b) => a.col - b.col || a.row - b.row).map((s) => s.id) : shownLines.flatMap((l) => l.stations.map((_, i) => `${l.id}\n${i}`));
  const stop = focused && order.includes(focused) ? focused : order[0];
  const element = (key: string) => canvas.current?.querySelector<HTMLElement>(`[data-at="${CSS.escape(key)}"]`) ?? null;
  function onKeyDown(e: KeyboardEvent, key: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(key);
    const boxes = new Map([...place.stations].map(([id, p]): [string, Box] => [id, { x: p.x, y: p.y, width: 0, height: 0 }]));
    const to = wide ? boxStep(e.key, key, order, boxes) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    const el = to === undefined ? null : element(to);
    if (!el) return;
    el.focus();
    // focus() alone leaves a station half outside when the map scrolls sideways
    el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }
  const press = (key: string, id: string) => {
    const shown = keyOf(open) === `station ${id}` && (wide || from === key);
    return {
      "data-at": key, tabIndex: key === stop ? 0 : -1, "aria-haspopup": "dialog" as const, "aria-expanded": shown,
      onClick: () => show(shown ? null : { station: id }, wide ? null : key), onKeyDown: (e: KeyboardEvent) => onKeyDown(e, key),
      onFocus: () => { setFocused(key); setOver(`station ${id}`); }, onBlur: () => setOver(null), onPointerEnter: () => setOver(`station ${id}`), onPointerLeave: () => setOver(null),
    };
  };
  const legend = (l: MetroLine, i: number) => {
    const state = stateOf(l);
    const shown = keyOf(open) === `line ${l.id}`;
    return (
      <button {...roving.item(i)} type="button" className="ds-metro__line" data-line={l.id} data-dim={dim([l.id])} aria-haspopup="dialog" aria-expanded={shown} aria-label={`${l.name} line, ${state.word}, ${plural(Math.max(0, now.get(l.id)! + 1), "station")} of ${l.stations.length}`} style={{ color: colors.get(l.id) }}
        onClick={() => show(shown ? null : { line: l.id })} onFocus={() => { roving.item(i).onFocus(); setOver(`line ${l.id}`); }} onBlur={() => setOver(null)} onPointerEnter={() => setOver(`line ${l.id}`)} onPointerLeave={() => setOver(null)}>
        <i data-idle={now.get(l.id)! < 0 || undefined} /><AgentMark id={l.id} color={colors.get(l.id)} size={14} /><b title={l.name}>{l.name}</b><span data-status={state.status}>{state.word}</span>
      </button>
    );
  };
  const mark = (s: MetroStation, only?: string) => (s.status ? <StatusGlyph status={s.status} size={16} /> : <i style={{ color: only ?? (through(s.id).length === 1 || bones ? colors.get(through(s.id)[0].id) : undefined) }} />);

  const current = open && "station" in open ? station(open.station) : undefined;
  const line = open && "line" in open ? lines.find((l) => l.id === open.line) : undefined;
  const anchor = { get current() { return line ? root.current?.querySelector<HTMLElement>(`[data-line="${CSS.escape(line.id)}"]`) ?? null : current ? element(from ?? (wide ? current.id : order.find((key) => { const [id, i] = key.split("\n"); return lines.find((l) => l.id === id)?.stations[Number(i)] === current.id; }) ?? "")) : null; } };

  return (
    <section className={cx("ds-metro", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-metro-map">{css}</Style>
      <DiagramHead title={title} summary={bones ? "" : summary} headingRef={heading} />
      {!stations.length || !lines.length ? <p className="ds-diagram__none">No lines yet. As soon as an agent has its steps, it gets a line here, and its train starts at the first station.</p> : wide ? (
        <>
          {!bones && <ul className="ds-metro__legend" aria-label="Lines">{lines.map((l, i) => <li key={l.id}>{legend(l, i)}</li>)}</ul>}
          <div className="ds-metro__scroll">
            <div className="ds-metro__map" ref={canvas} style={{ width: place.width, height: place.height }}>
              <WireLayer width={1} height={1}>
                {/* The way ahead is pale, the way behind in full color on top of it. Each line whole, so it stays on one level */}
                {lines.map((l) => {
                  const way = place.lines.get(l.id)!;
                  const [i, start] = [now.get(l.id)!, ride.from.get(l.id)];
                  // What the train is riding right now fills in behind it
                  const filled = start !== undefined && start < i ? start : i;
                  return (
                    <g key={l.id} className="ds-metro__way" data-dim={dim([l.id])}>
                      <g opacity={bones ? 1 : 0.32}>{way.map((p, n) => n >= filled && <Wire key={n} d={bent(p, 12)} color={colors.get(l.id)} width={LINE} dashed={i < 0 && !bones} />)}</g>
                      {way.map((p, n) => n < filled && <Wire key={n} d={bent(p, 12)} color={colors.get(l.id)} width={LINE} />)}
                      {filled < i && <path key={`ride ${ride.count}`} className="ds-metro__fill" d={bent(way.slice(filled, i).flat(), 12)} pathLength={1} fill="none" stroke={colors.get(l.id)} strokeWidth={LINE} strokeLinejoin="round" />}
                    </g>
                  );
                })}
              </WireLayer>
              <ul aria-label="Stations">
                {stations.map((s) => {
                  const p = place.stations.get(s.id)!;
                  const label = place.labels.get(s.id);
                  const status = statusOf(s);
                  return (
                    <li key={s.id} data-dim={dim(through(s.id).map((l) => l.id))}>
                      <button type="button" {...(bones ? { tabIndex: -1, disabled: true } : press(s.id, s.id))} aria-label={bones ? undefined : says(s)} className="ds-metro__station" data-status={status} data-change={(through(s.id).length > 1 && !bones) || undefined} style={{ left: p.x, top: p.y, width: p.width, height: p.height }}>
                        {mark(s)}
                        {/* A name without a place shows while its station is pointed at */}
                        <span className="ds-metro__name" data-node={s.id} data-side={label?.side} data-lost={(!label && !bones) || undefined} style={label ? { left: label.x - p.x + p.width / 2, top: label.y - p.y + p.height / 2 } : undefined}>
                          <b title={s.label}>{bones ? <Skeleton line="16px" width={56} height={8} /> : s.label}</b>{s.status && <em>{WORD[s.status]}</em>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {lines.map((l) => {
                const i = now.get(l.id)!;
                const p = place.stations.get(l.stations[i]);
                if (!p || l.status === "done") return null;
                const others = trains(l.stations[i]);
                const start = ride.from.get(l.id);
                const way = start === undefined ? [] : start < i ? place.lines.get(l.id)!.slice(start, i).flat() : place.lines.get(l.id)!.slice(i, start).flat().reverse();
                return (
                  <span key={`${l.id} ${start === undefined ? "" : ride.count}`} className="ds-metro__train" data-ride={way.length > 0 || undefined} data-dim={dim([l.id])} aria-hidden="true" style={way.length ? { offsetPath: `path("${bent([...way, p], 12)}")` } : { left: p.x, top: p.y }}>
                    <span style={{ color: colors.get(l.id), "--ds-metro-by": `${(others.indexOf(l) - (others.length - 1) / 2) * TRAIN_STEP}px` } as CSSProperties}><AgentMark id={l.id} color={colors.get(l.id)} working={stateOf(l).status === "running"} size={14} /></span>
                  </span>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <div className="ds-metro__strips" ref={canvas}>
          {shownLines.map((l, n) => (
            <div key={l.id}>
              {bones ? <Skeleton line="24px" width={120} height={10} /> : legend(l, n)}
              <ol aria-label={bones ? undefined : `Stations of ${l.name}`} style={{ color: colors.get(l.id) }}>
                {l.stations.map((id, i) => {
                  const s = station(id)!;
                  const others = through(id).filter((o) => o !== l);
                  const [key, train] = [`${l.id}\n${i}`, now.get(l.id) === i && l.status !== "done"];
                  return (
                    <li key={key} data-ahead={i >= now.get(l.id)! || undefined} data-idle={(now.get(l.id)! < 0 && !bones) || undefined}>
                      {bones ? <span className="ds-metro__stop"><span>{mark(s)}</span><Skeleton line="20px" width={96} height={8} /></span> : (
                        <button type="button" {...press(key, id)} aria-label={says(s)} className="ds-metro__stop" data-status={statusOf(s)}>
                          <span data-train={train || undefined} style={{ color: colors.get(l.id) }}>{train ? <AgentMark id={l.id} color={colors.get(l.id)} working={stateOf(l).status === "running"} size={14} /> : mark(s, colors.get(l.id))}</span>
                          <span><b>{s.label}</b>{others.length > 0 && <small>{`With ${listed(others.map((o) => o.name))}`}</small>}</span>
                          {s.status && <em>{WORD[s.status]}</em>}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
          {shownLines.length < lines.length && <NodeMore onClick={() => { setAll(true); roving.focus(limit - 1); }}>{plural(lines.length - limit, "more line")}</NodeMore>}
        </div>
      )}
      <NodeDetails title={current?.label ?? line?.name ?? ""} note={current ? current.detail : line?.model} open={!!current || !!line} onClose={() => show(null)} anchor={anchor}
        rows={current ? [
          { label: "State", value: <StatusTag status={statusOf(current)} label={WORD[statusOf(current)]} /> },
          ...(through(current.id).length ? [{ label: through(current.id).length > 1 ? "Lines" : "Line", value: listed(through(current.id).map((l) => l.name)) }] : []),
          ...(trains(current.id).length ? [{ label: "Here now", value: listed(trains(current.id).map((l) => l.name)) }] : []),
          ...(current.duration === undefined ? [] : [{ label: "Took", value: formatDuration(current.duration) }]),
        ] satisfies Fact[] : line && [{ label: "State", value: stateOf(line).word }, { label: "Stations", value: `${Math.max(0, now.get(line.id)! + 1)} of ${line.stations.length}` }]}>
        {current?.status === "waiting" && (onApprove || onReject) && <Decide key={current.id} station={current} onApprove={onApprove} onReject={onReject} onDone={() => { const back = anchor.current; show(null); back?.focus(); }} />}
        {line && (
          <ol className="ds-metro__stops" aria-label="Its stations">
            {line.stations.map((id, i) => {
              const s = station(id)!;
              const status: RunStatus = i === now.get(line.id) && s.status ? s.status : i < now.get(line.id)! || line.status === "done" ? "done" : i === now.get(line.id) ? "running" : "queued";
              return <li key={i}><button type="button" onClick={() => show({ station: id }, wide ? null : `${line.id}\n${i}`)}><StatusGlyph status={status} /><span title={s.label}>{s.label}</span>{(status === "waiting" || status === "failed") && <Badge tone={status === "failed" ? "danger" : "warning"}>{WORD[status]}</Badge>}<Hidden>{`, ${WORD[status]}`}</Hidden></button></li>;
            })}
          </ol>
        )}
      </NodeDetails>
      <Announce>{bones ? "" : summary}</Announce>
    </section>
  );
}

/** Approve and reject. The details stay open with the reason if it doesn't go through */
function Decide({ station, onApprove, onReject, onDone }: { station: MetroStation; onDone: () => void } & Pick<AgentMetroMapProps, "onApprove" | "onReject">) {
  const root = useRef<HTMLDivElement>(null);
  const { busy, error, run } = useAction(root);
  const send = (action: "approve" | "reject", call: NonNullable<AgentMetroMapProps["onApprove"]>) => void run(action, () => call(station), { fallback: "That didn't go through. It still needs you.", done: onDone });
  return (
    <div className="ds-metro__decide" ref={root}>
      <div className="ds-node__actions">
        {onApprove && <Button size="sm" loading={busy === "approve"} disabled={busy === "reject"} onClick={() => send("approve", onApprove)}>Approve</Button>}
        {onReject && <Button size="sm" variant="secondary" loading={busy === "reject"} disabled={busy === "approve"} onClick={() => send("reject", onReject)}>Reject</Button>}
      </div>
      {error && <span className="ds-node__error" role="alert">{error.text}</span>}
    </div>
  );
}

const css = `
.ds-metro { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-metro ul, .ds-metro ol { list-style: none; margin: 0; padding: 0; }
.ds-metro b { font-weight: 500; }
.ds-metro em, .ds-metro i { font-style: normal; }

.ds-metro .ds-metro__legend { display: flex; flex-wrap: wrap; gap: 4px; margin: 0 -8px 20px; }
.ds-metro__legend > li { min-width: 0; max-width: 100%; }
.ds-metro__line { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 6px; max-width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); font-size: 12px; line-height: 16px; cursor: pointer; transition: opacity var(--ds-dur-2) ease; }
.ds-metro__line:hover, .ds-metro__line[aria-expanded="true"] { background: var(--ds-subtle); }
.ds-metro__line:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-metro__line > i { flex: none; width: 16px; height: ${LINE}px; border-radius: 2px; background: currentColor; }
.ds-metro__line > i[data-idle] { height: 0; border-radius: 0; background: none; border-top: ${LINE}px dotted currentColor; }
.ds-metro__line > .ds-mark { flex: none; }
.ds-metro__line > b { color: var(--ds-ink); }
.ds-metro__line > b, .ds-metro__line > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-metro__line > b { flex: none; max-width: 60%; }
.ds-metro__line > span { color: var(--ds-muted); }
.ds-metro__line > [data-status="waiting"], .ds-metro__name em { color: var(--ds-warning); }
.ds-metro__line > [data-status="failed"], [data-status="failed"] > .ds-metro__name em { color: var(--ds-danger); }

/* The focus rings must not be cut off */
.ds-metro__scroll { margin: -4px; padding: 4px; overflow-x: auto; }
.ds-metro__map { position: relative; margin-inline: auto; }
.ds-metro__way, .ds-metro__map > ul > li { transition: opacity var(--ds-dur-2) ease; }
.ds-metro [data-dim] { opacity: 0.25; }
.ds-metro__station { all: unset; position: absolute; box-sizing: border-box; display: grid; place-items: center; border-radius: 99px; background: var(--ds-surface); translate: -50% -50%; cursor: pointer; }
.ds-metro__station:disabled { cursor: default; }
/* 24px to hit at least */
.ds-metro__station::after { content: ""; position: absolute; inset: -7px; border-radius: 99px; }
.ds-metro__station > i { position: absolute; inset: 0; box-sizing: border-box; border: 2.5px solid currentColor; border-radius: 99px; }
.ds-metro__station[data-change] > i { color: var(--ds-ink); }
.ds-metro__station > .ds-glyph { position: absolute; border-radius: 50%; background: var(--ds-surface); }
.ds-metro__station:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 6px; }
.ds-metro__name { position: absolute; z-index: 1; width: max-content; max-width: 9em; font-size: 12px; line-height: 1.34; text-align: center; }
.ds-metro__name > b { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; hyphens: auto; }
.ds-metro__name > em { display: block; font-weight: 500; }
.ds-metro__name[data-side="start"] { text-align: start; }
.ds-metro__name[data-side="end"] { text-align: end; }
.ds-metro__station:hover b { text-decoration: underline; text-decoration-color: var(--ds-placeholder); text-underline-offset: 2px; }
.ds-metro__name[data-lost] { visibility: hidden; top: calc(100% + 10px); z-index: 3; padding: 2px 6px; border-radius: var(--ds-radius); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); }
.ds-metro__station:is(:hover, :focus-visible) > .ds-metro__name[data-lost] { visibility: visible; }

.ds-metro__train { position: absolute; z-index: 2; width: ${TRAIN}px; height: ${TRAIN}px; translate: -50% -50%; pointer-events: none; transition: opacity var(--ds-dur-2) ease; }
.ds-metro__train[data-ride] { left: 0; top: 0; translate: none; offset-rotate: 0deg; offset-anchor: center; offset-distance: 100%; animation: ds-metro-ride calc(var(--ds-dur-5) * 2) var(--ds-ease); }
.ds-metro__train > span { box-sizing: border-box; display: grid; place-items: center; width: 100%; height: 100%; border: 2px solid currentColor; border-radius: 50%; background: var(--ds-surface); translate: var(--ds-metro-by); transition: translate var(--ds-dur-4) var(--ds-ease); }
.ds-metro__fill { stroke-dasharray: 1 1; animation: ds-metro-fill calc(var(--ds-dur-5) * 2) var(--ds-ease); }
@keyframes ds-metro-ride { from { offset-distance: 0%; } }
@keyframes ds-metro-fill { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }

/* Narrow: like the strip above the doors, one per line */
.ds-metro__strips { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; max-width: 480px; }
.ds-metro__strips .ds-metro__line { margin-inline: -8px; }
.ds-metro__strips li { position: relative; }
.ds-metro__strips li:not(:last-child)::before { content: ""; position: absolute; inset-block: 18px -18px; inset-inline-start: 9px; width: ${LINE}px; background: currentColor; }
.ds-metro__strips li[data-ahead]::before { opacity: 0.32; }
.ds-metro__strips li[data-idle]:not(:last-child)::before { width: 0; background: none; border-inline-start: ${LINE}px dotted currentColor; }
.ds-metro__stop { all: unset; position: relative; box-sizing: border-box; display: grid; grid-template-columns: ${TRAIN}px minmax(0, 1fr) auto; column-gap: 10px; width: 100%; min-height: 36px; padding: 8px 8px 8px 0; border-radius: var(--ds-radius); color: var(--ds-ink); }
button.ds-metro__stop { cursor: pointer; }
.ds-metro__stop:focus-visible { outline: 2px solid var(--ds-focus); }
.ds-metro__stop > span:first-child { position: relative; box-sizing: border-box; display: grid; place-items: center; width: ${TRAIN}px; height: 20px; }
.ds-metro__stop > span:first-child > i { box-sizing: border-box; width: 12px; height: 12px; border: 2.5px solid currentColor; border-radius: 50%; background: var(--ds-surface); }
.ds-metro__stop > span:first-child > .ds-glyph { border-radius: 50%; background: var(--ds-surface); }
.ds-metro__stop > [data-train] { height: ${TRAIN}px !important; margin-block: -1px; border: 2px solid; border-radius: 50%; background: var(--ds-surface); }
.ds-metro__stop b, .ds-metro__stop small { display: block; overflow-wrap: anywhere; }
.ds-metro__stop:hover b { text-decoration: underline; text-decoration-color: var(--ds-placeholder); text-underline-offset: 2px; }
.ds-metro__stop small { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-metro__stop > em { color: var(--ds-warning); font-size: 12px; font-weight: 500; }
.ds-metro__stop[data-status="failed"] > em { color: var(--ds-danger); }

.ds-metro__decide { margin-top: 12px; }
/* The kernel's rules for these two come with a card, and there is none here */
.ds-metro__decide > .ds-node__actions { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; }
.ds-metro__decide > .ds-node__error { display: block; margin: 8px 0 0; color: var(--ds-danger); font-size: 12px; line-height: 16px; }
.ds-metro .ds-metro__stops { margin: 8px -8px 0; max-height: 260px; overflow-y: auto; }
.ds-metro__stops button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); font-size: 12px; line-height: 16px; cursor: pointer; }
.ds-metro__stops button:hover { background: var(--ds-subtle); }
.ds-metro__stops button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-metro__stops svg, .ds-metro__stops .ui-bdgc { flex: none; }
.ds-metro__stops span[title] { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (prefers-reduced-motion: reduce) {
  .ds-metro__train[data-ride], .ds-metro__fill { animation: none; }
  .ds-metro__train > span { transition: none; }
}
`;
