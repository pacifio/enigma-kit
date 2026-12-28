import type { ReactNode } from "react";

/* Just enough Markdown for this kit's own specs: headings, tables, lists, paragraphs, code, bold, links */

/** One line: code, bold, links */
export function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/).map((part, i) => {
    if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (!link) return part;
    const spec = link[2].match(/\.\.\/(components|blocks)\/([\w-]+)\.md$/);
    return spec ? <a key={i} href={`/${spec[1].slice(0, -1)}/${spec[2]}`}>{link[1]}</a> : /^https?:/.test(link[2]) ? <a key={i} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a> : <span key={i}>{link[1]}</span>;
  });
}

export function Markdown({ text }: { text: string }) {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <div className="g-md">
      {blocks.map((b, i) => {
        const h = b.match(/^(#{1,3}) (.+)$/);
        if (h) return h[1].length === 1 ? null : <h4 key={i}>{inline(h[2])}</h4>;
        const lines = b.split("\n");
        if (lines.every((l) => l.startsWith("|"))) {
          const rows = lines.filter((l) => !/^\|[\s|-]+\|$/.test(l)).map((l) => l.slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim()));
          return <dl key={i}>{rows.filter((r) => r[0]).map((r) => <div key={r[0]}><dt>{inline(r[0])}</dt><dd>{inline(r.slice(1).join(" | "))}</dd></div>)}</dl>;
        }
        if (lines.every((l) => l.startsWith("- "))) return <ul key={i}>{lines.map((l, k) => <li key={k} data-check={/^- \[.\]/.test(l) || undefined}>{inline(l.replace(/^- (\[.\] )?/, ""))}</li>)}</ul>;
        return <p key={i}>{inline(b)}</p>;
      })}
    </div>
  );
}
