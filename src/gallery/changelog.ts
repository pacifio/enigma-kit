/*
 * What changed in which version, newest first. The version at the top is the one the gallery shows next to its name, and
 * has to be the one in package.json. The first version, 1.0.0, is left out on purpose: everything in it was new, so its
 * list would be the whole gallery, running at once.
 */

export type Change = {
  /** Of the gallery's page, "component/tooltip". Its demo runs right in the list */
  id: string;
  kind: "new" | "changed";
  /** May have [links](https://…) and `code` */
  text: string;
};
export type Release = {
  version: string;
  /** Year, month, day */
  date: string;
  changes: Change[];
  /** Everything that has no component to show */
  notes?: string[];
};

export const releases: [Release, ...Release[]] = [
  {
    version: "1.0.1",
    date: "2026-12-28",
    changes: [
      { id: "component/gooey-button", kind: "new", text: "A round button that lets go of a small card like a drop. Point at it, tap it or press Enter. Inspired from [Skiper UI](https://skiper-ui.com/)." },
      { id: "component/tooltip", kind: "changed", text: "With the new arrow prop a small tip points at what the label belongs to, on all four sides. Point at the lower buttons to see it. Inspired from [Skiper UI](https://skiper-ui.com/)." },
    ],
    notes: ["Two new pages: how to install the kit, and this changelog. The panel shows the version.", "Every page has an address of its own and a twin in Markdown, and each component a “Copy prompt” button for coding agents. [llms.txt](https://enigma.pacifio.dev/llms.txt) lists them all."],
  },
];
