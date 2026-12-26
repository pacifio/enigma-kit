import { useState } from "react";
import { NavPanel, type NavPanelGroup } from "@/components/ui/nav-panel";
import { Label } from "../kit";

const places = (names: string[]) => names.map((label) => ({ id: label.toLowerCase().replaceAll(" ", "-"), label }));

const groups: NavPanelGroup[] = [
  { id: "top", items: places(["Overview"]) },
  { id: "work", label: "Work", items: [{ id: "inbox", label: "Inbox", note: "4" }, ...places(["Runs", "Approvals", "Scheduled"])] },
  { id: "agents", label: "Agents", items: places(["Lead", "Scout", "Coder", "Tester", "Writer", "Translator for supplier contracts and invoices"]) },
  { id: "knowledge", label: "Knowledge", items: places(["Handbook", "Refund rules", "Tone of voice", "Suppliers", "Price lists"]) },
  { id: "settings", label: "Settings", items: places(["People", "Connections", "Budgets", "Audit log"]) },
];

const frame = { height: 440, borderRadius: 10, overflow: "clip", boxShadow: "var(--ds-shadow-card)" };
const brand = <strong style={{ padding: "4px 8px 0", font: "500 13px/20px var(--ds-font)" }}>Nordwind</strong>;

export default function Demo() {
  const [current, setCurrent] = useState<string | null>("coder");
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 16, width: 780, maxWidth: "100%" }}>
      <div><Label>Move the pointer, then click</Label><div style={frame}><NavPanel label="Places" groups={groups} current={current} onSelect={setCurrent} header={brand} /></div></div>
      <div><Label>Searching</Label><div style={frame}><NavPanel label="Places" groups={groups} defaultCurrent="refund-rules" defaultQuery="re" hotkey={null} header={brand} /></div></div>
      <div><Label>Folded, with the current place inside</Label><div style={frame}><NavPanel label="Places" groups={groups} defaultCurrent="scout" defaultClosed={["agents", "work"]} hotkey={null} searchable={false} header={brand} footer={<span style={{ paddingInline: 8, font: "400 12px/16px var(--ds-font)", color: "var(--ds-muted)" }}>3 agents running</span>} /></div></div>
    </div>
  );
}
