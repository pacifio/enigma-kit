import { ComputerTerminal01Icon, HelpCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { GooeyButton } from "@/components/ui/gooey-button";
import { Row } from "../kit";

const line = { display: "flex", justifyContent: "space-between", gap: 12 };
const quiet = { color: "var(--ds-muted)" };

export default function Demo() {
  return (
    // Room for what drops out: above the first, below the second
    <Row gap={64} style={{ justifyContent: "center", paddingBlock: 104 }}>
      <GooeyButton label="Run 4812" icon={<HugeiconsIcon icon={ComputerTerminal01Icon} size={18} strokeWidth={1.5} />} defaultOpen>
        <div style={{ display: "grid", gap: 6, fontVariantNumeric: "tabular-nums" }}>
          <div style={{ ...line, ...quiet }}><span>Run</span><span>#4812</span></div>
          <div style={line}><span>Failed steps</span><span style={{ color: "var(--ds-danger)" }}>3</span></div>
          <div style={line}><span>Cost</span><span>$0.42</span></div>
        </div>
      </GooeyButton>
      <GooeyButton label="What a run is" side="bottom" align="end" icon={<HugeiconsIcon icon={HelpCircleIcon} size={18} strokeWidth={1.5} />}>
        A run is everything an agent does for one request, from the first step to the answer.
      </GooeyButton>
    </Row>
  );
}
