import { useState } from "react";
import { FormField } from "@/components/ui/form-field-clean";
import { Stack } from "../kit";

// Form Field frames any control and leaves its look alone, so the demo brings a plain input in the kit's style
const field = { boxSizing: "border-box" as const, width: "100%", height: 32, padding: "0 10px", border: 0, borderRadius: "var(--ds-radius)", font: "inherit", color: "var(--ds-ink)", background: "var(--ds-surface)", boxShadow: "0 0 0 1px var(--ds-border-strong)" };

export default function Demo() {
  const [name, setName] = useState("Release notes writer");
  const [budget, setBudget] = useState("140");
  return (
    <Stack width={320}>
      <FormField label="Agent name" required counter={`${name.length}/40`}><input style={field} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></FormField>
      <FormField label="Budget per run" hint="In US dollars." error={Number(budget) > 100 ? "Your plan allows up to $100 per run." : undefined}><input style={field} inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} /></FormField>
    </Stack>
  );
}
