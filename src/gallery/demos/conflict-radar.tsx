import { useState } from "react";
import { ConflictRadar, type RadarAgent, type RadarFile } from "@/components/ui/conflict-radar";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const [lead, scout, coder, tester, writer] = agents;
const three: RadarAgent[] = [{ ...coder, branch: "fix/rounding" }, { ...tester, branch: "fix/coupon-tests" }, { ...writer, branch: "docs/refunds" }];
const files: RadarFile[] = [
  { path: "src/cart/total.ts", edits: [{ agentId: coder.id, lines: [38, 52], summary: "Rounds once, after all items are added up." }, { agentId: tester.id, lines: [41, 44], summary: "Rounds every item and adds the rest to the last one." }] },
  { path: "src/cart/coupon.ts", edits: [{ agentId: coder.id, lines: [12, 40], summary: "Splits a coupon over the items by their price." }, { agentId: tester.id, lines: [12, 19], summary: "Takes the coupon off the whole order." }, { agentId: writer.id, lines: [1, 6], summary: "Explains in a comment what a coupon is." }] },
  { path: "src/cart/total.test.ts", edits: [{ agentId: tester.id, lines: [1, 88], summary: "Tests three orders that were one cent off." }] },
  { path: "docs/refunds.md", edits: [{ agentId: writer.id, lines: [1, 34] }] },
  { path: "src/checkout/summary.tsx", edits: [{ agentId: coder.id, lines: [77, 77] }, { agentId: coder.id, lines: [90, 96] }] },
];
const six: RadarAgent[] = [lead, scout, coder, tester, writer, { id: "accounting", name: "Rechnungspositionszusammenfassungsagent", color: "var(--ds-agent-6)" }];
const many = Array.from({ length: 90 }, (_, i): RadarFile => ({
  path: i === 1 ? "src/accounting/exports/for-the-northern-warehouses/rechnungspositionszusammenfassungsberechnung.ts" : `src/${["cart", "orders", "mail", "search"][i % 4]}/part-${i + 1}.ts`,
  edits: (i < 14 ? [i % 6, (i + 2) % 6, (i + 3) % 6].slice(0, 2 + (i % 2)) : [i % 6]).map((a) => ({ agentId: six[a].id, lines: [i * 3 + a * 7 + 1, i * 3 + a * 9 + 14], summary: i === 1 ? "Adds up every line of every invoice of the month before it is sent to the accounting department, and leaves out the ones that were cancelled, so the numbers are the same as in the export of the month before." : undefined })),
}));
const working = three.map((a) => (a.id === coder.id ? { ...a, status: "running" as const } : a));

export default function Demo() {
  const [merged, setMerged] = useState(false);
  return (
    <Stack width={760} gap={12}>
      <ConflictRadar agents={three} files={files} merged={merged} onMerge={() => wait(1200).then(() => setMerged(true))} />
      <Label>All settled, and one that is still writing</Label>
      <ConflictRadar agents={three} files={files} defaultResolved={{ "src/cart/total.ts": coder.id, "src/cart/coupon.ts": tester.id }} onMerge={() => wait(1200).then(() => { throw new Error("Main has moved on. Update the branches first."); })} />
      <ConflictRadar agents={working} files={[{ ...files[2], edits: [...files[2].edits, { agentId: coder.id, lines: [90, 104], active: true }] }, files[3]]} defaultResolved={{ [files[2].path]: tester.id }} openPath={null} onMerge={() => {}} />
      <Label>Six agents, far too many files, and very long names</Label>
      <ConflictRadar agents={six} files={many} openPath={many[1].path} visibleRows={6} onMerge={() => {}} />
      <Label>No conflict, on its way, and nothing yet</Label>
      <ConflictRadar agents={three} files={files.slice(3, 4)} onMerge={() => {}} />
      <ConflictRadar agents={three} files={[]} loading />
      <ConflictRadar agents={three} files={[]} />
    </Stack>
  );
}
