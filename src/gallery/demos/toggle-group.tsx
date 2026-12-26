import { useState } from "react";
import { ToggleGroup } from "@/components/ui/toggle-group-clean";

export default function Demo() {
  const [on, setOn] = useState(["running", "waiting"]);
  return <ToggleGroup aria-label="Show runs" value={on} onChange={setOn} items={[{ value: "running", label: "Running" }, { value: "waiting", label: "Needs you" }, { value: "done", label: "Done" }, { value: "failed", label: "Failed" }]} />;
}
