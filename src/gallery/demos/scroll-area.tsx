import { ScrollArea } from "@/components/ui/scroll-area-clean";
import { Text } from "../kit";

const files = Array.from({ length: 24 }, (_, i) => `src/checkout/step-${i + 1}.tsx`);

export default function Demo() {
  return (
    <div style={{ width: 320, maxWidth: "100%", borderRadius: "var(--ds-radius-lg)", background: "var(--ds-surface)", boxShadow: "var(--ds-shadow-card)" }}>
      <ScrollArea maxHeight={220} fade aria-label="Files the agent read">
        <ul style={{ listStyle: "none", margin: 0, padding: "8px 16px", display: "grid", gap: 6 }}>{files.map((f) => <li key={f}><Text>{f}</Text></li>)}</ul>
      </ScrollArea>
    </div>
  );
}
