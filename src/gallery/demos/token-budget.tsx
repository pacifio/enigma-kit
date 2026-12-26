import { useEffect, useState } from "react";
import { TokenBudget, type BudgetRun } from "@/components/ui/token-budget";
import { Button } from "@/components/ui/button-clean";
import { Stack, Text } from "../kit";

const models = [{ id: "large", name: "Large" }, { id: "small", name: "Small" }, { id: "fast", name: "Fast" }];
const took = [142, 96, 188, 121, 274, 164, 88, 203, 176, 151, 131, 312, 98, 187, 142, 209, 118, 173, 266, 154, 127, 196, 143, 288, 109];
const run = (i: number): BudgetRun => ({ id: `r${i}`, label: `Run ${462 + i}`, tokens: took[i % took.length] * 1000, model: i % 5 === 1 || i % 7 === 6 ? "small" : "large" });
const some = Array.from({ length: 20 }, (_, i) => run(i));
const many: BudgetRun[] = Array.from({ length: 300 }, (_, i) => ({ id: `m${i}`, label: `Run ${i + 1}`, tokens: i === 281 ? 2_140_000 : 60_000 + ((i * 7919) % 150) * 1000, model: ["Large", "Small", "Fast", "Vision", "Code", "Übersetzungsmodell für Kundenanfragen aus dem Rechnungswesen", "Audio", "Mini"][(i * 5) % 8] }));
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [last, setLast] = useState(20);
  const [failed, setFailed] = useState(true);
  const [said, setSaid] = useState("A new run comes in every few seconds. Arrow keys walk through them.");
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setLast((n) => n + 1), 3000);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack width={720}>
      <TokenBudget
        title="Coder, tokens per run" runs={Array.from({ length: 20 }, (_, i) => run(last - 20 + i))} limit={250_000} models={models} defaultIndex={still ? 11 : null}
        action={<Button size="sm" variant="secondary" onClick={() => setSaid("Opened the runs.")}>All runs</Button>}
      />
      <Text muted>{said}</Text>
      <div style={half}>
        <TokenBudget title="Scout, 300 runs, 8 models and one that got out of hand" runs={many} limit={200_000} />
        <TokenBudget title="Tester" runs={[{ id: "1", label: "Run 1", tokens: 84_000, model: "small" }]} limit={250_000} models={models} />
        <TokenBudget title="Archivist" runs={[]} limit={250_000} />
        <TokenBudget title="Writer" runs={[]} limit={250_000} loading />
        <TokenBudget title="Lead" runs={failed ? [] : some} limit={250_000} models={models} error={failed ? "The runs couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
