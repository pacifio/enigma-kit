import { useState } from "react";
import { AppShell } from "@/components/ui/app-shell";
import { NavPanel, type NavPanelGroup } from "@/components/ui/nav-panel";
import { Label, Stack } from "../kit";

const text: Record<string, string[]> = {
  Rounding: ["Prices are kept in cents. A total is rounded once, at the end, never item by item.", "A coupon lowers the sum and not the single prices. Three items with ten percent off are one calculation.", "Half a cent goes up. That is what the tax office expects, and what the old shop did."],
  Refunds: ["A refund up to fifty dollars is paid at once. Above that a person looks at it first.", "The money goes back the way it came. A gift card stays a gift card.", "An agent may prepare a refund and may never send one that a person has declined."],
  Shipping: ["Parcels leave until four in the afternoon, from Monday to Friday.", "Frozen goods travel overnight, and never over a weekend.", "A parcel that is five days late is sent again without asking."],
};
const names = Object.keys(text);
const groups: NavPanelGroup[] = [{ id: "rules", label: "Rules", items: names.map((label) => ({ id: label, label })) }];

function Handbook({ width, open }: { width?: number; open?: boolean }) {
  const [at, setAt] = useState("Rounding");
  return (
    <div style={{ width, maxWidth: "100%", height: 340, borderRadius: 10, overflow: "clip", boxShadow: "var(--ds-shadow-card)" }}>
      <AppShell nav={<NavPanel label="Handbook" groups={groups} current={at} onSelect={setAt} hotkey={null} />} navLabel="handbook" navWidth={200} narrowBelow={480} defaultNavOpen={open} bar={<span style={{ font: "500 13px/20px var(--ds-font)" }}>{at}</span>} pageKey={at}>
        <div style={{ display: "grid", gap: 16, padding: "8px 20px", font: "400 15px/24px var(--ds-font)" }}>
          {[...text[at], ...text[at]].map((t, i) => <p key={i} style={{ margin: 0 }}>{t}</p>)}
        </div>
      </AppShell>
    </div>
  );
}

export default function Demo() {
  return (
    <Stack width={720} gap={20}>
      <div><Label>Scroll to the end: the sheet’s corners come up with it</Label><Handbook /></div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
        <div style={{ minWidth: 0 }}><Label>Narrow: the panel waits behind a button</Label><Handbook width={340} /></div>
        <div style={{ minWidth: 0 }}><Label>And opens as a drawer</Label><Handbook width={340} open /></div>
      </div>
    </Stack>
  );
}
