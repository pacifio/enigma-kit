import { useState } from "react";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { Stack } from "../kit";

export default function Demo() {
  const [tab, setTab] = useState("runs");
  const [range, setRange] = useState("7d");
  return (
    <Stack style={{ justifyItems: "center" }}>
      <SegmentedControl aria-label="Section" value={tab} onChange={setTab} options={[{ value: "overview", label: "Overview" }, { value: "runs", label: "Runs", count: 12 }, { value: "settings", label: "Settings" }]} />
      <SegmentedControl aria-label="Range" value={range} onChange={setRange} options={[{ value: "24h", label: "24h" }, { value: "7d", label: "7d" }, { value: "30d", label: "30d" }]} />
    </Stack>
  );
}
