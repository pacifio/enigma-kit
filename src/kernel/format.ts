/* Numbers the way every component in the kit writes them. Fixed en-US on purpose: digits must not change width. */

// toLocaleString makes a formatter anew on every call. With a clock ticking over a long list that took longer than React
// itself, so each one is made once and kept
const numbers = new Map<string, Intl.NumberFormat>();
const dates = new Map<string, Intl.DateTimeFormat>();

/** The same as toLocaleString("en-US"), many times faster: 12,408 · 0.125. `max` and `min` are the digits after the point */
export function formatNumber(v: number, max = 3, min = 0): string {
  // Most numbers in a list are small and whole. The first formatter of a page takes 8 ms alone, and many never need one
  if (min === 0 && v >= 0 && v < 999.5 && (max === 0 || Number.isInteger(v))) return String(Math.round(v));
  const key = `${max}/${min}`;
  let f = numbers.get(key);
  if (!f) numbers.set(key, (f = new Intl.NumberFormat("en-US", { maximumFractionDigits: max, minimumFractionDigits: min })));
  return f.format(v);
}

/** The same as new Date(at).toLocaleString("en-US", how), many times faster. In the time zone the page was opened in */
export function formatDate(at: number | Date, how: Intl.DateTimeFormatOptions): string {
  if (Number.isNaN(+at)) return "Invalid Date";
  const key = JSON.stringify(how);
  let f = dates.get(key);
  if (!f) dates.set(key, (f = new Intl.DateTimeFormat("en-US", how)));
  return f.format(at);
}

let small: Intl.NumberFormat | undefined;
const n = (v: number, max = 0, min = 0) => formatNumber(v, max, min);
const ok = (v: number) => typeof v === "number" && Number.isFinite(v);

/** How long something took: 480ms · 2.4s · 48s · 1m 04s · 1h 02m · 3d 4h. `live` drops tenths so a clock doesn't flicker */
export function formatDuration(ms: number, live = false): string {
  if (!ok(ms)) return "–";
  const v = Math.max(0, ms);
  if (v > 0 && v < 0.5 && !live) return "<1ms";
  if (v < 1000 && !live) return `${Math.round(v)}ms`;
  const s = v / 1000;
  if (s < 9.95 && !live) return `${n(s, 1, 1)}s`;
  // Round once, up front: 59.6s must read 1m 00s, never 60s
  const total = live ? Math.floor(s) : Math.round(s);
  if (total < 60) return `${total}s`;
  if (total < 3600) return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, "0")}s`;
  const min = Math.floor(total / 60);
  if (min < 1440) return `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m`;
  const h = Math.floor(min / 60);
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

/** A running clock or an axis label: 0:42 · 12:05 · 1:02:03 */
export function formatClock(ms: number): string {
  if (!ok(ms)) return "–";
  const t = Math.floor(Math.max(0, ms) / 1000);
  const s = String(t % 60).padStart(2, "0");
  const m = Math.floor(t / 60);
  return m < 60 ? `${m}:${s}` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${s}`;
}

/** 842 · 12.4K · 1.2M · 3.1B */
export function formatCount(v: number): string {
  if (!ok(v)) return "–";
  const a = Math.abs(v);
  for (const [size, unit] of [[1e9, "B"], [1e6, "M"], [1e3, "K"]] as const) {
    // 999,950 rounds to 1,000.0K – hand it to the next unit instead
    if (a >= size * 0.99995) return `${n(v / size, a / size >= 99.95 ? 0 : 1)}${unit}`;
  }
  return n(v);
}

/** Dollars: $0.0042 · $0.42 · $41.60 · $1,204. Tiny amounts keep two significant digits instead of reading $0.00 */
export function formatCost(usd: number): string {
  if (!ok(usd)) return "–";
  const a = Math.abs(usd);
  const sign = usd < 0 ? "−" : "";
  if (a === 0) return "$0.00";
  if (a < 0.0001) return `${sign}<$0.0001`;
  // From 0.0995 on it would be rounded up to "$0.1"
  if (a < 0.0995) return `${sign}$${(small ??= new Intl.NumberFormat("en-US", { maximumSignificantDigits: 2 })).format(a)}`;
  if (a < 1000) return `${sign}$${n(a, 2, 2)}`;
  return `${sign}$${n(a)}`;
}

/** now · 4m · 2h · 3d · 5w · 7mo · 2y */
export function formatAgo(then: number, now: number): string {
  const s = Math.max(0, (now - then) / 1000);
  if (!ok(s)) return "–";
  if (s < 45) return "now";
  const m = s / 60;
  if (m < 59.5) return `${Math.max(1, Math.round(m))}m`;
  const h = m / 60;
  if (h < 23.5) return `${Math.round(h)}h`;
  const d = h / 24;
  if (d < 6.5) return `${Math.round(d)}d`;
  if (d < 30) return `${Math.round(d / 7)}w`;
  if (d < 360) return `${Math.max(1, Math.round(d / 30.4))}mo`;
  return `${Math.max(1, Math.round(d / 365))}y`;
}

/** 0.982 → 98.2% · 0.5 → 50% · never "100%" for something that isn't whole */
export function formatPercent(share: number, digits = 0): string {
  if (!ok(share)) return "–";
  const top = 100 - 1 / 10 ** digits;
  const v = share * 100;
  if (v < 100 && v > top) return `${n(top, digits)}%`;
  if (v > 0 && v < 1 / 10 ** digits) return `<${n(1 / 10 ** digits, digits)}%`;
  return `${n(v, digits)}%`;
}

/** 1 file · 2 files · 0 files */
export const plural = (count: number, one: string, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;

/** A wait in words that change once a minute, so they can be read out: "less than a minute", "3 minutes", "2 hours" */
export function waitInWords(ms: number): string {
  const min = Math.floor(Math.max(0, ms || 0) / 60_000);
  if (min < 1) return "less than a minute";
  if (min < 60) return plural(min, "minute");
  return min < 2880 ? plural(Math.floor(min / 60), "hour") : plural(Math.floor(min / 1440), "day");
}

/** What a tool was called with, on one line: "suite: cart, limit: 20". Nothing for an empty input */
export function inWords(input: unknown): string | undefined {
  if (typeof input === "string") return input || undefined;
  if (!input || typeof input !== "object") return undefined;
  return Object.entries(input).map(([k, v]) => `${k}: ${v !== null && typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(", ") || undefined;
}

/** The other way round from formatAgo: "in 9 days", "in 5 hours" */
export function formatIn(then: number, now: number): string {
  const h = (then - now) / 3_600_000;
  if (h < 1) return "in less than an hour";
  return h < 23.5 ? `in ${plural(Math.round(h), "hour")}` : `in ${plural(Math.round(h / 24), "day")}`;
}

/** formatDuration without the seconds nobody needs about an absence or a wait: "12m", not "12m 00s" */
export const formatRough = (ms: number): string => (ms < 3_570_000 ? formatAgo(0, ms) : formatDuration(ms));

/** 480 KB · 8.4 MB · 1.2 GB. In thousands, as file managers on macOS and Linux count */
export function formatBytes(bytes: number): string {
  const [size, unit] = unitOf(bytes);
  return `${inUnit(bytes, size)} ${unit}`;
}
const unitOf = (bytes: number): [number, string] => (bytes >= 999.5e6 ? [1e9, "GB"] : bytes >= 999.5e3 ? [1e6, "MB"] : bytes >= 1000 ? [1e3, "KB"] : [1, "bytes"]);
const inUnit = (bytes: number, size: number) => n(bytes / size, size > 1e3 && bytes / size < 100 ? 1 : 0);
/** 3.1 of 8.4 MB */
export const formatBytesOf = (part: number, whole: number) => {
  const [size, unit] = unitOf(whole);
  const digits = size > 1e3 && whole / size < 100 ? 1 : 0;
  return `${n(part / size, digits, digits)} of ${inUnit(whole, size)} ${unit}`;
};

/** Names in a sentence: "A, B and C", and from five on "A, B, C and 4 more" */
export const listed = (names: string[]): string => (names.length > 4 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Dollars where there is little room, such as on an axis: $0 · $850 · $1.5K · $2.1M */
export const formatDollars = (usd: number) => (Number.isFinite(usd) ? `${usd < 0 ? "−" : ""}$${formatCount(Math.abs(usd))}` : "–");

/** Names come from outside. A cell that starts like a formula would run in a spreadsheet, so it gets an apostrophe. */
export const csvCell = (v: string | number | null) => {
  const s = v === null ? "" : typeof v === "number" ? String(Math.round(v * 1e4) / 1e4) : /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Exact amounts for invoices and price fields, in the smallest unit of any currency. `formatCost` leaves the cents out from $1,000 on */
export function moneyIn(currency: string) {
  const f = new Intl.NumberFormat("en-US", { style: "currency", currency });
  const digits = f.resolvedOptions().maximumFractionDigits ?? 2;
  const symbol = f.formatToParts(0).find((p) => p.type === "currency")?.value ?? currency;
  const plain = new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return {
    symbol,
    format: (cents: number) => f.format(cents / 10 ** digits),
    /** Without the symbol, for a field */
    plain: (cents: number) => plain.format(cents / 10 ** digits),
    /** What was typed, or null when it isn't an amount. Never through a float: "33.33" is 3333 */
    read(text: string): number | null {
      let t = text.replace(symbol, "").replace(currency, "").replace(/\s/g, "");
      // 33,33 can only be meant one way; 1,200 is twelve hundred
      if (/^\d+,\d{2}$/.test(t)) t = t.replace(",", ".");
      if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?$/.test(t) || !/\d/.test(t)) return null;
      const [whole, part = ""] = t.replace(/,/g, "").split(".");
      return part.length > digits || whole.length > 10 ? null : Number(whole || 0) * 10 ** digits + Number(part.padEnd(digits, "0") || 0);
    },
  };
}
