/*
 * A component as plain HTML and CSS, taken from the one that runs on the page: its elements as they are right now, and
 * of all stylesheets only the rules and variables they use. It looks the same without React, but nothing in it is wired up.
 */

const VOID = new Set(["area", "br", "col", "hr", "img", "input", "link", "source", "track", "wbr"]);
const INLINE = new Set(["a", "b", "bdi", "code", "em", "i", "kbd", "mark", "s", "small", "span", "strong", "sub", "sup", "time", "path", "circle", "rect", "line", "text", "tspan", "polyline", "polygon"]);

/** The first example of a demo: past the layout helpers, which have no class, and past their captions */
export function firstExample(stage: Element): Element | null {
  let at: Element | null = [...stage.children].find((c) => c.tagName !== "STYLE") ?? null;
  while (at && !at.classList.length && !at.hasAttribute("role") && at.children.length) {
    const next: Element | undefined = [...at.children].find((c) => c.tagName !== "P" && c.tagName !== "STYLE" && c.getBoundingClientRect().height > 0);
    if (!next) break;
    // A row of buttons says more than one button
    if (next.classList.length && next.outerHTML.length < 700 && at.children.length > 1) break;
    at = next;
  }
  return at;
}

const THEME = /:where\(\.dark,\s*\[data-theme="?dark"?\]\)\s*|(?:html)?\.dark\s+|\[data-theme="?dark"?\]\s+/g;
/** A selector without what only counts while something happens, so that rules for hover and focus are kept too */
const atRest = (s: string) => s
  .replace(THEME, "")
  .replace(/::[\w-]+(\([^)]*\))?/g, "")
  .replace(/:(hover|focus-visible|focus-within|focus|active|disabled|enabled|checked|indeterminate|placeholder-shown|popover-open|open|invalid|autofill|-webkit-[\w-]+|-moz-[\w-]+)(?![\w-])/g, "")
  .replace(/:(not|is|where|has)\(\s*(,\s*)*\)/g, "")
  .replace(/\s*([>+~])\s*/g, "$1")
  // Where nothing is left of a part, any element will do: "a > :hover"
  .replace(/(^|[\s>+~(,])(?=$|[>+~),])/g, "$1*");

function used(root: Element, selector: string): boolean {
  return selector.split(/,(?![^(]*\))/).some((one) => {
    const s = atRest(one.trim()).trim() || "*";
    if (s === "*") return true;
    if (/^(html|body|:root|:host)(?![\w-])/.test(s)) return false;
    try {
      return root.matches(s) || !!root.querySelector(s);
    } catch {
      // Not understood without its states: kept if it is about a class that is here
      return [...s.matchAll(/\.([\w-]+)/g)].some(([, c]) => root.classList.contains(c) || !!root.getElementsByClassName(c).length);
    }
  });
}

/**
 * The declarations of a sheet as they were written, by selector. A browser gives back broken ones when a shorthand
 * with a variable is followed by a part of it, as in "font: var(--a); font-variant-numeric: tabular-nums".
 */
type Written = Map<string, string[]>;
const plain = (selector: string) => selector.replace(/\s+|["']/g, "");
function written(sheet: CSSStyleSheet): Written {
  const found: Written = new Map();
  const text = (sheet.ownerNode instanceof HTMLStyleElement && sheet.ownerNode.textContent) || "";
  for (const [, selector, body] of text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    const key = plain(selector);
    found.set(key, [...(found.get(key) ?? []), body.replace(/\s+/g, " ").trim()]);
  }
  return found;
}

function rulesFor(root: Element, rules: CSSRuleList, source: Written): string[] {
  const out: string[] = [];
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule) {
      // Taken in the order of the sheet, so that the same selector further down gets its own
      const own = source.get(plain(rule.selectorText))?.shift();
      if (!/^\.g(-|\b)/.test(rule.selectorText) && used(root, rule.selectorText)) out.push(own ? `${rule.selectorText} { ${own} }` : rule.cssText);
    } else if (rule instanceof CSSKeyframesRule || rule.constructor.name === "CSSPropertyRule") {
      out.push(rule.cssText);
    } else if ("cssRules" in rule && (rule as CSSGroupingRule).cssRules) {
      const inner = rulesFor(root, (rule as CSSGroupingRule).cssRules, source);
      const head = rule.cssText.slice(0, rule.cssText.indexOf("{")).trim();
      if (inner.length) out.push(`${head} {\n${inner.map((r) => `  ${r.replaceAll("\n", "\n  ")}`).join("\n")}\n}`);
    }
  }
  return out;
}

/** The variables of the page's theme scopes that `text` needs, also through other variables */
function variables(text: string, dark: boolean): string {
  const root = getComputedStyle(document.documentElement);
  const probe = document.createElement("div");
  probe.className = dark ? "dark" : "light";
  probe.style.display = "none";
  document.body.append(probe);
  const values = getComputedStyle(probe);
  const need = new Map<string, string>();
  const visit = (css: string) => {
    for (const [, name] of css.matchAll(/var\((--[\w-]+)/g)) {
      if (need.has(name) || new RegExp(`(^|[\\s;{"])${name}\\s*:`).test(text)) continue;
      const value = (values.getPropertyValue(name) || root.getPropertyValue(name)).trim();
      if (value) need.set(name, value), visit(value);
    }
  };
  visit(text);
  probe.remove();
  return [...need].map(([k, v]) => `  ${k}: ${v};`).join("\n");
}

/** Whether white space between the children of an element could be seen: it is kept, or it is a gap in a line of text */
function gapsShow(el: Element): boolean {
  if (el instanceof SVGElement) return false;
  const style = getComputedStyle(el);
  if (/^(pre|break-spaces)/.test(style.whiteSpace)) return true;
  if (/flex|grid|table(?!-cell|-caption)/.test(style.display)) return false;
  return [...el.children].some((c) => c.tagName !== "STYLE" && /^inline/.test(getComputedStyle(c).display) && !/absolute|fixed/.test(getComputedStyle(c).position));
}

function print(node: Node, depth: number, tight: boolean, exact: Set<Element>): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  if (!(node instanceof Element) || node.tagName.toLowerCase() === "style") return "";
  const tag = node.tagName.toLowerCase();
  const attrs = [...node.attributes].map((a) => (a.value === "" && !["alt", "value"].includes(a.name) ? ` ${a.name}` : ` ${a.name}="${a.value.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`)).join("");
  if (VOID.has(tag)) return `<${tag}${attrs}>`;
  const kids = [...node.childNodes].filter((c) => c.nodeType !== Node.COMMENT_NODE && !(c instanceof Element && c.tagName === "STYLE"));
  const flat = tight || exact.has(node) || kids.some((c) => c.nodeType === Node.TEXT_NODE && c.textContent) || (kids.length < 2 && kids.every((c) => c instanceof Element && INLINE.has(c.tagName.toLowerCase())));
  if (flat) return `<${tag}${attrs}>${kids.map((c) => print(c, depth, true, exact)).join("")}</${tag}>`;
  const pad = "  ".repeat(depth + 1);
  return `<${tag}${attrs}>\n${kids.map((c) => `${pad}${print(c, depth + 1, false, exact)}\n`).join("")}${"  ".repeat(depth)}</${tag}>`;
}

/** The pixels of a picture as part of the file, since the file doesn't lie next to it */
function embedded(img: HTMLImageElement): string | null {
  if (!img.naturalWidth || img.currentSrc.startsWith("data:")) return null;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [img.naturalWidth, img.naturalHeight];
  try {
    canvas.getContext("2d")!.drawImage(img, 0, 0);
    return canvas.toDataURL("image/webp", 0.85);
  } catch {
    // From another site: its full address works from anywhere
    return img.currentSrc;
  }
}

/**
 * What a person typed or ticked lives in the element and not in its attributes; a canvas has no markup at all.
 * Gives back the copies that have to stay on one line.
 */
function freeze(from: Element, to: Element): Set<Element> {
  const exact = new Set<Element>();
  const [a, b] = [[from, ...from.querySelectorAll("*")], [to, ...to.querySelectorAll("*")]];
  a.forEach((el, i) => {
    const copy = b[i];
    if (gapsShow(el)) exact.add(copy);
    if (el instanceof HTMLInputElement) {
      if (/checkbox|radio/.test(el.type)) copy.toggleAttribute("checked", el.checked);
      else if (el.value) copy.setAttribute("value", el.value);
    } else if (el instanceof HTMLTextAreaElement) copy.textContent = el.value;
    else if (el instanceof HTMLOptionElement) copy.toggleAttribute("selected", el.selected);
    else if (el instanceof HTMLImageElement) {
      const src = embedded(el);
      if (src) copy.setAttribute("src", src), copy.removeAttribute("srcset");
    } else if (el instanceof HTMLCanvasElement) {
      const img = document.createElement("img");
      for (const at of copy.attributes) img.setAttribute(at.name, at.value);
      img.src = el.toDataURL();
      img.alt = "";
      copy.replaceWith(img);
    }
  });
  return exact;
}

export function toHtml(stage: Element, title: string): string {
  const root = firstExample(stage);
  if (!root) return "";
  const copy = root.cloneNode(true) as Element;
  const exact = freeze(root, copy);
  // The elements around it stay, each with only this one inside: a height or a grid it was laid out by comes from them
  let whole = copy;
  let outer = root;
  let inner = root;
  while (outer.parentElement && outer.parentElement !== stage) {
    outer = outer.parentElement;
    const box = outer.cloneNode(false) as Element;
    // Without its neighbors it would take their room as well
    if (outer.children.length > 1 && whole instanceof HTMLElement && /grid|flex/.test(getComputedStyle(outer).display)) Object.assign(whole.style, { boxSizing: "border-box", width: `${Math.ceil(inner.getBoundingClientRect().width)}px`, ...(getComputedStyle(inner).maxWidth === "none" && { maxWidth: "100%" }) });
    inner = outer;
    box.append(whole);
    whole = box;
  }
  const html = print(whole, 2, false, exact);
  const sheets = [...document.styleSheets].flatMap((s) => rulesFor(root, s.cssRules, written(s)));
  const body = sheets.filter((r) => !/^@(-webkit-)?(keyframes|property)/.test(r)).join("\n");
  const all = `${html}\n${body}`;
  // Named by a rule that is kept, or it isn't needed
  const extra = [...new Set(sheets.filter((r) => /^@(-webkit-)?(keyframes|property)/.test(r)))].filter((r) => new RegExp(`(?<![\\w-])${/^@\S+\s+([\w-]+)/.exec(r)![1]}(?![\\w-])`).test(all));
  const css = [...extra, body].join("\n");
  const page = "var(--ds-page) var(--ds-ink) var(--ds-font)";
  const width = Math.ceil(outer.getBoundingClientRect().width);
  const text = getComputedStyle(root.parentElement ?? root);
  // Beautiful UI writes its lines as a multiple of the letters, the kit in px. Only the first kind grows with them
  const line = document.querySelector("[data-beautiful]") ? parseFloat(text.lineHeight) / parseFloat(text.fontSize) : text.lineHeight;
  return `<!doctype html>
<html lang="en" class="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
/* Put class="dark" on <html> for the dark theme */
:root {
  color-scheme: light;
${variables(all + page, false)}
}
.dark {
  color-scheme: dark;
${variables(all + page, true)}
}
body { margin: 0; padding: 32px; color: var(--ds-ink); background: var(--ds-page); font: ${text.fontWeight} ${text.fontSize}/${line} var(--ds-font);${text.letterSpacing === "normal" ? "" : ` letter-spacing: ${text.letterSpacing};`}${text.fontFeatureSettings === "normal" ? "" : ` font-feature-settings: ${text.fontFeatureSettings};`} -webkit-font-smoothing: antialiased; }

${css}
</style>
</head>
<body>
  <div style="width: ${width}px; max-width: 100%">
    ${html}
  </div>
</body>
</html>
`;
}
