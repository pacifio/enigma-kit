/*
 * Written for this kit: Beautiful UI's Button imports `cn` from here, but its registry doesn't bring the file. Joins
 * class names. Of two paddings, gaps, heights or font sizes for the same thing the later one stays, whatever their
 * order in the stylesheet. `npm run sync:beautiful` leaves this file alone.
 */
const group = (name: string) => name.match(/^(p[xytrblse]?|gap(?:-[xy])?|h|w|size)-/)?.[1] ?? (/^text-(\[[\d.]+(px|rem|em)\]|xs|sm|base|lg|\d?xl)$/.test(name) ? "font size" : /^leading-/.test(name) ? "leading" : null);

export function cn(...parts: (string | false | null | undefined)[]): string {
  const names = parts.filter(Boolean).join(" ").split(/\s+/).filter(Boolean);
  return names.filter((name, i) => group(name) === null || !names.slice(i + 1).some((later) => group(later) === group(name))).join(" ");
}
