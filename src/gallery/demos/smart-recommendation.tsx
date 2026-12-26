import { SmartRecommendation } from "@/components/ui/smart-recommendation-clean";

export default function Demo() {
  return <div style={{ width: 460, maxWidth: "100%" }}><SmartRecommendation options={[{ id: "inc", label: "Incremental sync", reason: "Only 4% of rows changed since yesterday.", signal: 3 }, { id: "full", label: "Full refresh", reason: "Rebuilds every table.", signal: 1 }]} onAccept={() => {}} /></div>;
}
