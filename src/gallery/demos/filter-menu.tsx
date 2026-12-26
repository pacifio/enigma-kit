import { useState } from "react";
import { FilterMenu } from "@/components/ui/filter-menu-clean";

const groups = [
  { id: "status", label: "Status", options: [{ id: "running", label: "Running" }, { id: "waiting", label: "Needs you" }, { id: "failed", label: "Failed" }] },
  { id: "agent", label: "Agent", chipPrefix: "Agent: ", options: [{ id: "scout", label: "Scout" }, { id: "ledger", label: "Ledger" }] },
];

export default function Demo() {
  const [value, setValue] = useState<Record<string, string[]>>({ status: ["waiting"] });
  return <div style={{ width: 320, maxWidth: "100%" }}><FilterMenu groups={groups} value={value} onChange={setValue} /></div>;
}
