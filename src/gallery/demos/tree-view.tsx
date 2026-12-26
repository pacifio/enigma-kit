import { useState } from "react";
import { Folder01Icon, File01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { TreeView, type TreeNode } from "@/components/ui/tree-view-clean";

const folder = <HugeiconsIcon icon={Folder01Icon} size={16} />;
const file = <HugeiconsIcon icon={File01Icon} size={16} />;

const items: TreeNode[] = [
  { id: "runs", label: "runs", icon: folder, children: [
    { id: "runs/418", label: "run-418", icon: folder, meta: "Today", children: [
      { id: "runs/418/report", label: "report.md", icon: file, meta: "12 KB" },
      { id: "runs/418/sources", label: "sources.csv", icon: file, meta: "48 rows" },
    ] },
    { id: "runs/417", label: "run-417", icon: folder, meta: "Yesterday", children: [{ id: "runs/417/report", label: "report.md", icon: file }] },
  ] },
  { id: "memory", label: "memory.md", icon: file, meta: "3 KB" },
];

export default function Demo() {
  const [selected, setSelected] = useState<string | null>("runs/418/report");
  return (
    <div style={{ width: 320, maxWidth: "100%" }}>
      <TreeView aria-label="Workspace files" items={items} defaultExpanded={["runs", "runs/418"]} selected={selected} onSelect={(id) => setSelected(id)} />
    </div>
  );
}
