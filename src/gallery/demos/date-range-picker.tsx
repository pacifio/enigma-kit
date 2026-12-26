import { useState } from "react";
import { DateRangePicker, RANGE_PRESETS, type DateRangeValue } from "@/components/ui/date-range-picker";
import { Stack, Text } from "../kit";

const today = "2026-12-26";
const quarters = [
  ...RANGE_PRESETS.slice(2, 4),
  ...["Q4", "Q3", "Q2", "Q1"].flatMap((q, i) => [2026, 2025, 2024].map((y) => ({ id: `${y}-${q}`, label: `${q} ${y}`, range: () => ({ start: `${y}-${String(10 - i * 3).padStart(2, "0")}-01`, end: `${y}-${["12-31", "09-30", "06-30", "03-31"][i]}` }) }))),
  { id: "audit", label: "Abrechnungszeitraum der Rechtsschutzversicherung", range: () => ({ start: "2025-07-01", end: "2026-06-30" }) },
];

export default function Demo({ still }: { still?: boolean }) {
  const [saved, setSaved] = useState<DateRangeValue>({ preset: "last-30", compare: "previous" });
  return (
    <div style={{ width: 640, maxWidth: "100%", display: "grid", gap: 24 }}>
      {/* In a still picture the panel stands open, with room under it */}
      <Stack style={{ paddingBottom: still ? 520 : 0 }}>
        <DateRangePicker label="Report" today={today} value={saved} onChange={setSaved} defaultOpen={still} />
        {!still && <Text muted>Saved as {JSON.stringify(saved)}</Text>}
      </Stack>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", alignItems: "start", gap: 24 }}>
        <DateRangePicker label="Two fixed days" today={today} defaultValue={{ start: "2026-12-01", end: "2026-12-12", compare: "year" }} hint="Stays on these days, whatever today is" />
        <DateRangePicker label="Billing period" today={today} defaultValue={null} presets={quarters} comparable={false} min="2024-01-01" error="Choose a period, or the invoice can't be made" />
        <DateRangePicker label="Runs planned for" today={today} max={null} min={today} presets={[]} comparable={false} defaultValue={{ start: "2026-12-28", end: "2027-01-08" }} hint="Only days still to come" />
        <DateRangePicker label="Audit" today={today} presets={quarters} disabled defaultValue={{ preset: "audit" }} hint="Only an admin can change this" />
      </div>
    </div>
  );
}
