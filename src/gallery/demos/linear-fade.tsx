import type { ReactNode } from "react";
import { LinearFade } from "@/components/ui/linear-fade";
import { Label, Stack } from "../kit";

const steps = ["Read the bug report", "Reproduced the wrong total", "Rounded every item", "Ran the cart suite", "Rounded once, at the end", "Removed a helper", "Ran the cart suite again", "Wrote the release note", "Opened the pull request", "Asked for a review"];

const Card = ({ children }: { children: ReactNode }) => (
  <div style={{ position: "relative", height: 200, overflow: "clip", borderRadius: 10, background: "var(--ds-surface)", boxShadow: "var(--ds-shadow-card)" }}>
    <div style={{ display: "grid", gap: 8, padding: "12px 16px", font: "400 13px/20px var(--ds-font)", color: "var(--ds-ink)" }}>{steps.map((s) => <span key={s}>{s}</span>)}</div>
    {children}
  </div>
);

export default function Demo() {
  return (
    <Stack width={640} gap={20}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 16 }}>
        <div><Label>At the bottom</Label><Card><LinearFade edge="bottom" size={110} color="var(--ds-surface)" /></Card></div>
        <div><Label>Under a title, solid behind it</Label><Card><LinearFade edge="top" size={72} solid={50} color="var(--ds-surface)" /><b style={{ position: "absolute", zIndex: 1, insetInlineStart: 16, top: 8, font: "500 13px/20px var(--ds-font)", color: "var(--ds-ink)" }}>Steps</b></Card></div>
        <div><Label>At the side</Label><Card><LinearFade edge="end" size={120} color="var(--ds-surface)" /></Card></div>
      </div>
    </Stack>
  );
}
