import { useState } from "react";
import { Button } from "@/components/ui/button-clean";
import { ConfidenceGate, type GateDecision } from "@/components/ui/confidence-gate";
import { Stack, Text } from "../kit";

const asks = [["Charged twice for one order", "refund"], ["Where is the parcel?", "track order"], ["Wants to change the address", "edit order"], ["The code doesn't work at checkout", "coupon"], ["Asks for a copy of the invoice", "invoice"], ["Sent the wrong size", "exchange"]];
/** Most are sure and right. The less sure, the more often wrong, and every ninth wasn't checked */
const make = (n: number, low = 0.53): GateDecision[] =>
  Array.from({ length: n }, (_, i) => {
    const r = ((i * 61) % 97) / 97;
    const score = Math.round((1 - (1 - low) * r ** 2.1 - ((i * 17) % 5) * 0.004) * 100) / 100;
    const luck = ((i * 43) % 89) / 89;
    const [title, output] = asks[i % asks.length];
    return { id: `t${i}`, score, title, output, correct: i % 9 === 4 ? undefined : luck > (1 - score) * 1.3 + 0.02 };
  });
const eighty = make(80);
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo() {
  const [line, setLine] = useState(0.85);
  const [saved, setSaved] = useState(0.85);
  const [failed, setFailed] = useState(true);
  return (
    <Stack width={720}>
      <ConfidenceGate title="What does the customer want?" decisions={eighty} threshold={line} onThresholdChange={setLine} action={<Button size="sm" variant="secondary" disabled={line === saved} onClick={() => setSaved(line)}>Use {line.toFixed(2)}</Button>} />
      <Text muted>The support team works with {saved.toFixed(2)}. Drag the line to see what another one would have done.</Text>
      <div style={half}>
        <ConfidenceGate title="Is it spam?" decisions={Array.from({ length: 640 }, (_, i) => ({ id: `s${i}`, score: i % 5 === 1 ? 0.99 : make(640, 0.2)[i].score, correct: i % 31 !== 0 }))} defaultThreshold={0.9} />
        <ConfidenceGate title="Which team should look at a request that names two products and no order?" decisions={[{ id: "a", score: 0.72, title: "Bought two lamps, one flickers and the other one came without the screws that the manual talks about", output: "returns" }]} />
        <ConfidenceGate title="Language" decisions={[]} />
        <ConfidenceGate title="Mood" decisions={[]} loading />
        <ConfidenceGate title="Priority" decisions={failed ? [] : make(60)} error={failed ? "The decisions couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
