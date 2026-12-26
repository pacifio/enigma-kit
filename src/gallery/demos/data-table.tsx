import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button-clean";
import { DataTable, type DataColumn, type DataRow } from "@/components/ui/data-table";
import { formatCost } from "@/kernel";
import { Label, Stack } from "../kit";

const columns: DataColumn[] = [
  { id: "name", title: "Tool", width: 190 },
  { id: "status", title: "Status", kind: "tag", options: ["In use", "Trial", "To cancel"], tones: { Trial: "info", "To cancel": "warning" }, width: 104 },
  { id: "team", title: "Team", kind: "tag", options: ["Design", "Engineering", "Support", "Sales"], width: 116 },
  { id: "site", title: "Website", kind: "link", width: 150 },
  { id: "seats", title: "Seats", kind: "number", width: 72 },
  { id: "cost", title: "A month", kind: "number", format: formatCost, width: 92 },
];
const rows: DataRow[] = [
  { id: "board", name: "Whiteboard", status: "In use", team: "Design", site: "whiteboard.example.com", seats: 24, cost: 288 },
  { id: "errors", name: "Error tracker", status: "In use", team: "Engineering", site: "errors.example.com", seats: 18, cost: 414 },
  { id: "desk", name: "Help desk", status: "In use", team: "Support", site: "desk.example.com", seats: 12, cost: 948 },
  { id: "calls", name: "Call recorder", status: "Trial", team: "Sales", site: "calls.example.com", seats: 5, cost: 0 },
  { id: "type", name: "Font library", status: "To cancel", team: "Design", site: null, seats: 3, cost: 36.5 },
  { id: "load", name: "Load tester", status: "To cancel", team: "Engineering", site: "load.example.com/plans", seats: 2, cost: 129.99 },
  { id: "crm", name: "Customer records", status: "In use", team: "Sales", site: "records.example.com", seats: 31, cost: 1240 },
];

const kinds = ["Refund", "Price check", "Release note", "Bug report"];
const runs: DataRow[] = Array.from({ length: 5000 }, (_, i) => ({ id: `r${i}`, name: `${kinds[i % 4]} ${i + 1}`, result: i % 23 === 7 ? "Failed" : "Done", agent: ["Lead", "Scout", "Coder"][i % 3], minutes: ((i * 37) % 90) / 10 + 0.4, cost: ((i * 7919) % 300) / 100 }));
const runColumns: DataColumn[] = [
  { id: "name", title: "Run", width: 180 }, { id: "result", title: "Result", kind: "tag", tones: { Done: "neutral", Failed: "danger" } }, { id: "agent", title: "Agent" },
  { id: "minutes", title: "Minutes", kind: "number", format: (n) => n.toFixed(1) }, { id: "cost", title: "Cost", kind: "number", format: formatCost },
];
const long: DataRow[] = [{ id: "one", name: "Rechnungspositionszusammenfassungsberechnung for every country where we sell", status: "Trial", team: "Engineering", site: "a-very-long-address.example.com/with/a/path/that/does/not/end", seats: null, cost: 1234567.891 }];

/** Marks cells the way a person does, so a picture shows it */
const press = (cell: string, keys: string[]) => (el: HTMLDivElement | null) => {
  const at = el?.querySelector<HTMLElement>(cell);
  if (!at || el!.dataset.done) return;
  el!.dataset.done = "yes";
  at.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1, isPrimary: true }));
  for (const key of keys) setTimeout(() => el!.querySelector("[data-at]")?.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey: true, bubbles: true })));
};

export default function Demo({ still }: { still?: boolean }) {
  const [list, setList] = useState(rows);
  const [broken, setBroken] = useState(true);
  const [opened, setOpened] = useState("");
  const inUse = useCallback((r: DataRow) => r.status === "In use", []);
  return (
    <Stack width={760} gap={12}>
      <div ref={still ? press('[data-index="1"] [data-c="4"]', ["ArrowDown", "ArrowDown", "ArrowRight"]) : undefined}>
        <DataTable title="What we pay for" columns={columns} rows={list} onRowsChange={setList} />
      </div>
      <Label>Checked rows, one of them hidden by the filter</Label>
      <DataTable title="In use" columns={columns} defaultRows={rows} filter={inUse} defaultSelected={["errors", "desk", "type"]} selectionActions={(ids) => <Button size="sm" variant="secondary" onClick={() => setOpened(`Asked about ${ids.length}`)}>Ask the team</Button>} />
      <Label>For reading, 5,000 rows{opened && `. ${opened}`}</Label>
      <DataTable title="Runs of this month" columns={runColumns} rows={runs} visibleRows={6} onOpen={(r) => setOpened(`Opened ${r.name}`)} />
      <Label>One row with very long values</Label>
      <DataTable title="Tools we try" columns={columns} rows={long} />
      <Label>Loading</Label>
      <DataTable title="What we pay for" columns={columns} rows={[]} loading />
      <Label>Empty</Label>
      <DataTable title="What we pay for" columns={columns} defaultRows={[]} emptyText="No tools yet. Add one, or paste rows from a spreadsheet." />
      <Label>Not saved</Label>
      <DataTable title="What we pay for" columns={columns} rows={rows.slice(0, 2)} onRowsChange={() => {}} error={broken ? "The last change wasn't saved. You are offline." : undefined} onReload={() => setBroken(false)} />
    </Stack>
  );
}
