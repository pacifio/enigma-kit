import { Fragment, type ReactNode } from "react";
import { cx, Style } from "./ui";

/*
 * Model output as React nodes: a small, safe part of Markdown (paragraphs, headings, lists, code, bold, italic,
 * links, [1] citations). Nothing goes through innerHTML, unknown syntax stays readable text, and only http, https and
 * mailto links become links. It can run on every token: while `streaming`, a marker that isn't closed yet already
 * counts, so no ** or ``` flashes up before its partner arrives.
 */

export type Inline = { kind: "text" | "strong" | "em" | "code"; text: string } | { kind: "link"; text: string; href: string } | { kind: "cite"; id: string };
export type CodeText = { kind: "code"; lang: string; text: string; open: boolean };
export type Block = { kind: "p"; inline: Inline[] } | { kind: "heading"; level: 1 | 2 | 3; inline: Inline[] } | { kind: "list"; ordered: boolean; start: number; items: Inline[][] } | CodeText;

const INLINE = /(`+)([^`]+?)\1(?!`)|\[([^\]\n]+)\]\(([^)\s]+)\)|\[([1-9]\d{0,2})\](?!\()|\*\*([^\s*](?:[^*]*[^\s*])?)\*\*|(?<![\w*])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![\w*])|(?<![\w_])_([^\s_](?:[^_\n]*[^\s_])?)_(?![\w_])/g;

export function parseInline(text: string, streaming = false): Inline[] {
  const out: Inline[] = [];
  const plain = (s: string) => {
    if (!s) return;
    const last = out[out.length - 1];
    if (last?.kind === "text") last.text += s;
    else out.push({ kind: "text", text: s });
  };
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    plain(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[2] !== undefined) out.push({ kind: "code", text: m[2] });
    else if (m[3] !== undefined) /^(https?:\/\/|mailto:)/i.test(m[4]) ? out.push({ kind: "link", text: m[3], href: m[4] }) : plain(m[3]);
    else if (m[5] !== undefined) out.push({ kind: "cite", id: m[5] });
    else if (m[6] !== undefined) out.push({ kind: "strong", text: m[6] });
    else out.push({ kind: "em", text: m[7] ?? m[8] });
  }
  let rest = text.slice(at);
  if (streaming) {
    const open = rest.match(/(`|\*\*)([^`*]*)\*?$|\[([^\]]*)(?:\](?:\([^)]*)?)?$|\*$/);
    if (open) {
      plain(rest.slice(0, open.index));
      if (open[1] && open[2]) out.push({ kind: open[1] === "`" ? "code" : "strong", text: open[2] });
      // Half a link shows its text; half a citation waits
      else if (open[3] && !/^\d+$/.test(open[3])) plain(open[3]);
      rest = "";
    }
  }
  plain(rest);
  return out;
}

export function parseRich(text: string, streaming = false): Block[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  let i = 0;
  const inline = (s: string) => parseInline(s, streaming && i >= lines.length);
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)/);
    if (fence) {
      const body: string[] = [];
      const close = new RegExp(`^\\s{0,3}${fence[1][0]}{${fence[1].length},}\\s*$`);
      i++;
      while (i < lines.length && !close.test(lines[i])) body.push(lines[i++]);
      out.push({ kind: "code", lang: fence[2], text: body.join("\n"), open: i >= lines.length });
      i++;
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (heading) {
      i++;
      out.push({ kind: "heading", level: Math.min(3, heading[1].length) as 1 | 2 | 3, inline: inline(heading[2]) });
      continue;
    }
    const item = /^\s{0,3}(?:[-*+]|(\d{1,9})[.)])\s+(.*)$/;
    const first = line.match(item);
    if (first) {
      const ordered = first[1] !== undefined;
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(item);
        if (m && (m[1] !== undefined) === ordered) items.push(m[2]);
        else if (!m && items.length && /^\s+\S/.test(lines[i])) items[items.length - 1] += ` ${lines[i].trim()}`;
        else break;
        i++;
      }
      out.push({ kind: "list", ordered, start: Number(first[1] ?? 1), items: items.map((s, k) => parseInline(s, streaming && i >= lines.length && k === items.length - 1)) });
      continue;
    }
    const body: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^\s{0,3}(`{3,}|~{3,}|#{1,6}\s)/.test(lines[i]) && !(body.length && item.test(lines[i]))) body.push(lines[i++].trim());
    out.push({ kind: "p", inline: inline(body.join(" ")) });
  }
  return out;
}

/** Pass `cite` for your citation chip and `code` for your code block; the defaults are plain but fine */
export function RichText({ text, streaming, cite, code, className }: { text: string; streaming?: boolean; cite?: (id: string) => ReactNode; code?: (block: CodeText) => ReactNode; className?: string }) {
  const line = (parts: Inline[]) =>
    parts.map((p, i) => {
      if (p.kind === "strong") return <strong key={i}>{p.text}</strong>;
      if (p.kind === "em") return <em key={i}>{p.text}</em>;
      if (p.kind === "code") return <code key={i}>{p.text}</code>;
      if (p.kind === "link") return <a key={i} href={p.href} target="_blank" rel="noreferrer">{p.text}</a>;
      if (p.kind === "cite") return <Fragment key={i}>{cite ? cite(p.id) : <sup>{p.id}</sup>}</Fragment>;
      return <Fragment key={i}>{p.text}</Fragment>;
    });
  return (
    <div className={cx("ds-rich", className)}>
      <Style name="rich">{css}</Style>
      {parseRich(text, streaming).map((b, i) => {
        if (b.kind === "p") return <p key={i}>{line(b.inline)}</p>;
        if (b.kind === "heading") {
          const H = `h${b.level + 2}` as "h3" | "h4" | "h5";
          return <H key={i}>{line(b.inline)}</H>;
        }
        if (b.kind === "list") {
          const items = b.items.map((it, k) => <li key={k}>{line(it)}</li>);
          return b.ordered ? <ol key={i} start={b.start}>{items}</ol> : <ul key={i}>{items}</ul>;
        }
        return <Fragment key={i}>{code ? code(b) : <pre><code>{b.text}</code></pre>}</Fragment>;
      })}
    </div>
  );
}
const css = `
.ds-rich { display: grid; gap: 10px; overflow-wrap: anywhere; }
.ds-rich > * { margin: 0; min-width: 0; }
.ds-rich :is(h3, h4, h5) { font-size: inherit; line-height: inherit; font-weight: 500; }
.ds-rich :is(ul, ol) { padding-inline-start: 20px; display: grid; gap: 4px; }
.ds-rich strong { font-weight: 500; }
/* Or a line with a citation would be taller than the others */
.ds-rich sup { font-size: 10px; line-height: 0; }
.ds-rich a { color: var(--ds-accent-ink); text-underline-offset: 2px; }
.ds-rich a:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; border-radius: 2px; }
.ds-rich code { font: 400 0.92em/1 var(--ds-font-mono); padding: 1px 4px; border-radius: 4px; background: var(--ds-subtle-strong); }
.ds-rich pre { overflow: auto; padding: 10px 12px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-rich pre code { padding: 0; background: none; font-size: 12px; line-height: 18px; }
`;
