import { ChangeSummary } from "@/components/ui/change-summary-clean";

export default function Demo() {
  return (
    <div style={{ width: 420, maxWidth: "100%" }}>
      <ChangeSummary
        period="Since Monday"
        changes={[
          { label: "Runs finished", change: "Up 12% to 1,204", tone: "good", direction: "up" },
          { label: "Time to answer", change: "Down to 1.8s from 2.4s", tone: "good", direction: "down" },
          { label: "Failed runs", change: "Up to 41 from 12", tone: "bad", direction: "up" },
        ]}
      />
    </div>
  );
}
