import { useSyncExternalStore, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../tokens/tokens.css";
import { AgentTree } from "../../src/components/ui/agent-tree";
import { ApprovalCard } from "../../src/components/ui/approval-card";
import { TraceWaterfall } from "../../src/components/ui/trace-waterfall";
import { sampleRun } from "../../src/gallery/sample-run";

/* The components that run in the film. render.mjs films each one flat and very sharp; film.tsx tilts what comes out */

// The gallery's own clock moves four times a second, which a film shows as stutter. This one is set for every frame
let now = 0;
const ask = new Set<() => void>();
const useRun = () => {
  const at = 64_000 + useSyncExternalStore((f) => { ask.add(f); return () => ask.delete(f); }, () => now) * 2;
  return { run: sampleRun(at), now: at };
};
Object.assign(window, { tick: (ms: number) => flushSync(() => { now = ms; ask.forEach((f) => f()); }) });

const Tree = () => <AgentTree {...useRun()} />;
const Trace = () => <TraceWaterfall {...useRun()} />;
function Approvals() {
  const [asked] = useState(() => (ms: number) => new Promise((done) => setTimeout(done, ms)));
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <ApprovalCard agent="Lead" title="merge #482 into main" description="Rounds the coupon once, at the end" risk="medium" allowAlways details={[{ id: "1", label: "src/cart/total.ts", meta: "+6 −9" }, { id: "2", label: "src/cart/cart.test.ts", meta: "+14 −0" }]} onDecide={() => asked(450)} />
      <ApprovalCard agent="Support agent" title="refund $84.20 to order 4821" description="The parcel arrived damaged" risk="high" expiresIn={20} onDecide={() => asked(700)} />
    </div>
  );
}
const TAKES: Record<string, { width: number; of: ReactNode }> = { tree: { width: 720, of: <Tree /> }, trace: { width: 860, of: <Trace /> }, approval: { width: 460, of: <Approvals /> } };

const take = TAKES[location.search.slice(1)];
document.body.style.cssText = "margin:0;background:transparent;color:var(--ds-ink);font:400 13px/20px var(--ds-font);-webkit-font-smoothing:antialiased";
const root = document.getElementById("take")!;
root.style.cssText = `width:${take.width}px;padding:12px`;
// Begins when render.mjs has stopped the clock: a card that expires would do so before the first picture
Object.assign(window, { begin: () => createRoot(root).render(take.of) });
