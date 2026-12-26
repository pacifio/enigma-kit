import { ModelPicker, type ModelOption } from "@/components/ui/model-picker";
import { Label, Stack } from "../kit";

const models: ModelOption[] = [
  { id: "large", name: "Large", description: "Hard, long questions", speed: 2, quality: 5, cost: 5, firstWordMs: 2100, thinkingMs: { low: 5200, medium: 11_000, high: 34_000 }, pricePerM: 25, thinking: true },
  { id: "medium", name: "Medium", description: "Everyday work", speed: 4, quality: 4, cost: 3, firstWordMs: 900, thinkingMs: { low: 2400, medium: 6100, high: 15_000 }, pricePerM: 15, thinking: true },
  { id: "small", name: "Small", description: "Quick and light", speed: 5, quality: 2, cost: 1, firstWordMs: 400, pricePerM: 4, badge: "New" },
  { id: "own", name: "Your own model", speed: 3, quality: 3, cost: 2, unavailable: "It needs an endpoint first. Add one in the workspace settings." },
];
const many: ModelOption[] = ["Harbor", "Northfield", "Self-hosted"].flatMap((group, g) => [5, 4, 3, 2].map((q) => ({ id: `${g}-${q}`, group, name: g === 2 && q === 5 ? "Sprachmodell für Rechtsschutzversicherungen" : `${group} ${q * 10}B`, description: q > 3 ? "Slower, better" : "Faster, cheaper", speed: 6 - q, quality: q, cost: q })));

export default function Demo({ still }: { still?: boolean }) {
  // In a still picture every menu stands open. Below the fold they open upwards, so the room is above them there
  const narrow = still && innerWidth < 640;
  return (
    <div style={{ width: 660, maxWidth: "100%", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 304px), 1fr))", gap: "24px 32px" }}>
      <Stack gap={6} style={{ alignContent: "start", justifyItems: "start", minHeight: still ? 420 : 0 }}>
        <Label>Thinking on</Label>
        <ModelPicker models={models} defaultValue="medium" defaultSettings={{ thinking: true, effort: "medium", webSearch: true }} checkedOn="2026-12-01" defaultOpen={still} />
      </Stack>
      <Stack gap={6} style={{ alignContent: "start", justifyItems: "start", paddingTop: narrow ? 400 : 0, minHeight: still && !narrow ? 420 : 0 }}>
        <Label>Many, with no numbers known</Label>
        <ModelPicker models={many} defaultValue="0-4" checkedOn="2026-12-01" defaultOpen={still} />
      </Stack>
      <Stack gap={6} style={{ alignContent: "start", justifyItems: "start", paddingTop: still ? 110 : 0 }}>
        <Label>Loading</Label>
        <ModelPicker side="top" models={[]} loading defaultOpen={still} />
      </Stack>
      <Stack gap={6} style={{ alignContent: "start", justifyItems: "start", paddingTop: still ? 110 : 0 }}>
        <Label>None yet</Label>
        <ModelPicker side="top" models={[]} defaultOpen={still} />
      </Stack>
    </div>
  );
}
