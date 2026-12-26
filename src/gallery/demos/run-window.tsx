import { useState } from "react";
import { RunWindow, type WindowTimes } from "@/components/ui/run-window";
import { Label, Stack } from "../kit";

const H = 60;
const indexer = { id: "indexer", name: "Indexer", color: "var(--ds-agent-2)" };
const night = { id: "night-export", name: "Exporter", color: "var(--ds-agent-5)" };

function Movable({ start, ...rest }: { start: WindowTimes } & Omit<React.ComponentProps<typeof RunWindow>, "value" | "onChange">) {
  const [value, setValue] = useState(start);
  return <RunWindow {...rest} value={value} onChange={setValue} />;
}

export default function Demo() {
  return (
    <Stack width={640}>
      <Movable title="Nightly export" agent={night} label="Copy the orders of the day" start={{ start: 21 * H, end: 3 * H }} now={22 * H + 40} onOpen={() => {}} />
      <Label>Later today, on a ruler of a few hours</Label>
      <Movable title="Search index" agent={indexer} label="Rebuild the search index" range={[8 * H, 14 * H]} step={5} start={{ start: 9 * H + 30, end: 11 * H }} now={8 * H + 25} />
      <Label>A ruler over midnight, and a short window</Label>
      <Movable title="Key rotation" agent={{ id: "keys", name: "Keeper" }} label="Swap the keys of the staging and the production warehouse" range={[18 * H, 30 * H]} step={5} start={{ start: 23 * H + 55, end: 10 }} now={20 * H} />
      <Label>Can't be moved</Label>
      <RunWindow title="Cheap hours" label="Large batches, at the lower price" value={{ start: 20 * H, end: 7 * H }} now={14 * H} />
      <Label>No window, and loading</Label>
      <RunWindow title="Weekly report" agent={{ id: "writer", name: "Writer" }} now={10 * H + 12} />
      <RunWindow title="Weekly report" loading />
    </Stack>
  );
}
